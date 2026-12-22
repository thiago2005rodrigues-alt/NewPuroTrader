// Fontes de dados da B3, em ordem: brapi.dev → Yahoo Finance → (o hub cai no simulado).
// brapi: https://brapi.dev, autenticação pelo header Authorization: Bearer <BRAPI_TOKEN>.
//   Sem token, só PETR4, MGLU3, VALE3 e ITUB4 respondem; os outros tickers vão direto para o Yahoo.
// Yahoo: API pública de gráfico, sem chave (.SA, ^BVSP, USDBRL=X).
// Cotações da B3 nessas fontes têm atraso de cerca de 15 minutos. WIN e WDO usam ^BVSP e USDBRL=X como
// REFERÊNCIA; o ajuste do último pregão do contrato futuro vem de /api/v2/futures/quote (dados de fim de dia).
// A chave nunca vai em URL, log, mensagem de erro ou resposta da API.
import { SYMBOLS } from '../config.js';
import { record } from '../metrics.js';

const BRAPI = 'https://brapi.dev';
const YAHOO = 'https://query1.finance.yahoo.com/v8/finance/chart/';
const UA = 'Mozilla/5.0 (compatible; newpurotrader/1.0)';
export const BRAPI_FREE = new Set(['PETR4', 'MGLU3', 'VALE3', 'ITUB4']);
const DELAY_DEFAULT = 15;

// Intervalo mínimo entre chamadas iguais à brapi, por plano (segundos). Conservador para não estourar a cota.
export const PLAN_MIN_INTERVAL = { 'sem-chave': 60, gratuito: 60, startup: 30, pro: 15 };
// Validade do cache por tempo gráfico (segundos)
const TTL = { M1: 20, M5: 30, M15: 60, H1: 120, H4: 300, D1: 900 };

// Yahoo não tem 4h: busca 60m e agrega
const YAHOO_TF = {
  M1: { i: '1m', r: '5d' },
  M5: { i: '5m', r: '1mo' },
  M15: { i: '15m', r: '1mo' },
  H1: { i: '60m', r: '6mo' },
  H4: { i: '60m', r: '1y', agg: 14400 },
  D1: { i: '1d', r: '2y' },
};
// brapi também não tem 4h: busca 1h e agrega (ranges e intervals válidos no schema 3.0.0)
export const BRAPI_TF = {
  M1: { i: '1m', r: '1d' },
  M5: { i: '5m', r: '5d' },
  M15: { i: '15m', r: '1mo' },
  H1: { i: '1h', r: '3mo' },
  H4: { i: '1h', r: '6mo', agg: 14400 },
  D1: { i: '1d', r: '2y' },
};

const token = () => process.env.BRAPI_TOKEN || '';
export const brapiConfigured = () => Boolean(token());
export function brapiPlan() {
  if (!token()) return 'sem-chave';
  const p = (process.env.BRAPI_PLANO || 'gratuito').toLowerCase();
  return PLAN_MIN_INTERVAL[p] ? p : 'gratuito';
}
export const minIntervalSec = () => PLAN_MIN_INTERVAL[brapiPlan()];

// Remove a chave de qualquer texto (mensagens de erro de terceiros podem ecoar a requisição)
export function redact(text) {
  const t = token();
  let s = String(text ?? '');
  if (t) s = s.split(t).join('***');
  return s.replace(/(Bearer\s+)[^\s"']+/gi, '$1***').replace(/([?&](?:token|apikey|api_key)=)[^&\s]+/gi, '$1***');
}

// ---------- estado (cache, chamadas em andamento, bloqueio após 429) ----------
const cache = new Map(); // chave -> { at, data }
const inflight = new Map(); // chave -> Promise
let blockedUntil = 0;
let blockedMsg = '';
const meta = new Map(); // símbolo -> { provedor, fonte, atrasoMin, aviso }

// O plano gratuito da brapi aceita UMA requisição por vez. Todas as chamadas passam por esta fila.
const MAX_CONCURRENT = 1;
let active = 0;
const waiters = [];
async function withSlot(fn) {
  if (active >= MAX_CONCURRENT) await new Promise((r) => waiters.push(r));
  active++;
  try {
    return await fn();
  } finally {
    active--;
    waiters.shift()?.();
  }
}
// Espera entre novas tentativas quando a brapi diz que há outra requisição em andamento (ms)
export const CONCURRENCY_RETRY_MS = [700, 1500];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let sleepFn = sleep;

export function _resetB3State({ fastRetry = false } = {}) {
  cache.clear();
  inflight.clear();
  meta.clear();
  blockedUntil = 0;
  blockedMsg = '';
  active = 0;
  waiters.length = 0;
  sleepFn = fastRetry ? () => Promise.resolve() : sleep;
}
export const _brapiActive = () => active;

// Uma única chamada por chave: abas, canais e polls simultâneos compartilham a mesma promessa e o mesmo cache.
async function cached(key, ttlSec, fn) {
  const hit = cache.get(key);
  const age = hit ? (Date.now() - hit.at) / 1000 : Infinity;
  if (hit && age < Math.max(ttlSec, key.startsWith('brapi:') ? minIntervalSec() : 0)) return hit.data;
  if (inflight.has(key)) return inflight.get(key);
  const p = (async () => {
    try {
      const data = await fn();
      cache.set(key, { at: Date.now(), data });
      return data;
    } finally {
      inflight.delete(key);
    }
  })();
  inflight.set(key, p);
  return p;
}

// ---------- parsers ----------
export function aggregate(candles, sec) {
  const out = [];
  for (const c of candles) {
    const t = Math.floor(c.t / sec) * sec;
    const last = out.at(-1);
    if (last && last.t === t) {
      last.h = Math.max(last.h, c.h);
      last.l = Math.min(last.l, c.l);
      last.c = c.c;
      last.v += c.v;
    } else out.push({ ...c, t });
  }
  return out;
}

export function parseYahooChart(json, { escala = 1 } = {}) {
  const r = json?.chart?.result?.[0];
  if (!r) throw new Error(`Yahoo: ${json?.chart?.error?.description || 'resposta sem dados'}`);
  const ts = r.timestamp || [];
  const q = r.indicators?.quote?.[0] || {};
  const candles = [];
  for (let i = 0; i < ts.length; i++) {
    const o = q.open?.[i];
    const h = q.high?.[i];
    const l = q.low?.[i];
    const c = q.close?.[i];
    if ([o, h, l, c].some((v) => v == null || Number.isNaN(v))) continue;
    candles.push({ t: ts[i], o: o * escala, h: h * escala, l: l * escala, c: c * escala, v: q.volume?.[i] || 0 });
  }
  if (!candles.length) throw new Error('Yahoo: nenhuma vela válida');
  const m = r.meta || {};
  return { candles, atrasoMin: typeof m.exchangeDataDelayedBy === 'number' ? m.exchangeDataDelayedBy : null, moeda: m.currency || null };
}

export function parseBrapi(json, { escala = 1 } = {}) {
  if (json?.error) throw new Error(`brapi: ${json.message || 'erro'}`);
  const hist = json?.results?.[0]?.historicalDataPrice;
  if (!hist?.length) throw new Error('brapi: o ativo veio sem histórico para este período');
  const candles = hist
    .filter((k) => [k.open, k.high, k.low, k.close].every((v) => typeof v === 'number' && !Number.isNaN(v)))
    .map((k) => ({ t: k.date, o: k.open * escala, h: k.high * escala, l: k.low * escala, c: k.close * escala, v: k.volume || 0 }))
    .sort((a, b) => a.t - b.t);
  if (!candles.length) throw new Error('brapi: nenhuma vela válida');
  return { candles };
}

// ---------- HTTP da brapi (com mensagens claras) ----------
export class BrapiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

// 429 por requisições simultâneas é diferente de cota estourada: basta esperar a outra terminar.
export function isConcurrencyLimit(status, body) {
  return status === 429 && /simult[âa]ne|concurren|another request|aguarde uma requisi/i.test(`${body?.message || ''} ${body?.code || ''}`);
}

// 429 de cota do plano (diária/mensal) é diferente de 429 de frequência (muitas consultas por minuto).
export function isQuotaLimit(status, body) {
  return (
    status === 429 &&
    !isConcurrencyLimit(status, body) &&
    /mensal|month|cota|quota|upgrade|plano|plan\b|daily|di[áa]ri/i.test(`${body?.message || ''} ${body?.code || ''}`)
  );
}
export const PAUSA_COTA_MS = 5 * 60e3;
export const PAUSA_FREQUENCIA_MS = 60e3;

export function brapiErrorMessage(status, body) {
  const detalhe = body?.message ? ` Detalhe: ${redact(body.message)}` : '';
  if (isConcurrencyLimit(status, body))
    return 'brapi ocupada com outra consulta (o plano aceita uma por vez). Tentei de novo e ela seguiu ocupada.';
  if (status === 401) return `brapi recusou a autenticação (401): BRAPI_TOKEN ausente, inválido ou expirado.${detalhe}`;
  if (status === 403) return `brapi negou o acesso (403): o plano da chave não inclui este ativo, intervalo ou rota.${detalhe}`;
  if (status === 404) return `brapi não encontrou o ativo (404).${detalhe}`;
  if (isQuotaLimit(status, body)) return `brapi: cota do plano esgotada (429). Pausada por 5 minutos.${detalhe}`;
  if (status === 429) return `brapi limitou a frequência de consultas (429). Nova tentativa em 1 minuto.${detalhe}`;
  if (status >= 500) return `brapi está fora do ar ou instável (HTTP ${status}).`;
  return `brapi respondeu HTTP ${status}.${detalhe}`;
}

async function brapiOnce(url) {
  const headers = { accept: 'application/json', 'user-agent': UA };
  if (token()) headers.authorization = `Bearer ${token()}`;
  return withSlot(async () => {
    let res;
    try {
      res = await fetch(url, { headers, signal: AbortSignal.timeout(10000) });
    } catch (e) {
      record('brapi', false, `sem conexão (${e.cause?.code || e.name})`);
      throw new BrapiError(`brapi sem conexão (${redact(e.cause?.code || e.message)}).`, 0);
    }
    let body = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    const status = res.ok ? (body?.error ? Number(body?.code) || 400 : 200) : res.status;
    return { status, body };
  });
}

export async function brapiGet(path, params = {}) {
  if (Date.now() < blockedUntil) throw new BrapiError(blockedMsg, 429);
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== '')).toString();
  const url = `${BRAPI}${path}${qs ? `?${qs}` : ''}`;
  for (let attempt = 0; ; attempt++) {
    const { status, body } = await brapiOnce(url);
    if (status === 200) {
      record('brapi', true);
      return body;
    }
    record('brapi', false, brapiErrorMessage(status, body));
    // outra requisição em andamento (de outra instância do servidor): espera e tenta de novo, sem pausar a brapi
    if (isConcurrencyLimit(status, body) && attempt < CONCURRENCY_RETRY_MS.length) {
      await sleepFn(CONCURRENCY_RETRY_MS[attempt]);
      continue;
    }
    if (status === 429 && !isConcurrencyLimit(status, body)) {
      const cota = isQuotaLimit(status, body);
      blockedUntil = Date.now() + (cota ? PAUSA_COTA_MS : PAUSA_FREQUENCIA_MS);
      blockedMsg = cota
        ? 'brapi pausada por 5 minutos: a cota do plano acabou (429).'
        : 'brapi em pausa de 1 minuto: muitas consultas seguidas (429).';
    }
    throw new BrapiError(brapiErrorMessage(status, body), status);
  }
}

// Cache compartilhado para outros módulos (notícias)
export function brapiCached(key, ttlSec, fn) {
  return cached(`brapi:${key}`, ttlSec, fn);
}

// ---------- provedores individuais ----------
export function brapiAllowed(symbol) {
  const s = SYMBOLS[symbol];
  if (!s?.brapi) return false;
  return brapiConfigured() || BRAPI_FREE.has(s.brapi);
}

export async function brapiHistory(symbol, tf, override) {
  const s = SYMBOLS[symbol];
  const { i, r, agg } = override || BRAPI_TF[tf];
  const json = await cached(`brapi:${s.brapi}:${i}:${r}`, TTL[tf] ?? 30, () =>
    brapiGet(`/api/quote/${encodeURIComponent(s.brapi)}`, { range: r, interval: i }),
  );
  const { candles } = parseBrapi(json, { escala: s.escala || 1 });
  return agg ? aggregate(candles, agg) : candles;
}

// ---------- cotação de todos os ativos da B3 numa chamada só (chips da faixa de ativos) ----------
// /api/quote/PETR4,VALE3,... com cache de pelo menos 60 s: uma consulta por minuto, não importa quantos ativos.
// Sem BRAPI_TOKEN não junta tickers (a brapi exige token para juntar) e devolve vazio.
export async function b3Quotes() {
  if (!brapiConfigured()) return { itens: {}, fonte: null, motivo: 'Cotação dos chips só com BRAPI_TOKEN.' };
  const ativos = Object.entries(SYMBOLS).filter(([, s]) => s.brapi && String(s.classe).startsWith('b3'));
  const tickers = [...new Set(ativos.map(([, s]) => s.brapi))];
  const json = await cached(`brapi:quotes:${tickers.join(',')}`, Math.max(60, minIntervalSec()), () =>
    brapiGet(`/api/quote/${tickers.map(encodeURIComponent).join(',')}`),
  );
  const porTicker = new Map((json?.results || []).map((r) => [r.symbol, r]));
  const itens = {};
  for (const [sym, s] of ativos) {
    const r = porTicker.get(s.brapi);
    if (!r || typeof r.regularMarketPrice !== 'number') continue;
    itens[sym] = {
      preco: r.regularMarketPrice * (s.escala || 1),
      varPct: typeof r.regularMarketChangePercent === 'number' ? r.regularMarketChangePercent : null,
      t: r.regularMarketTime || null,
      referencia: Boolean(s.referencia),
    };
  }
  return { itens, fonte: 'brapi.dev', motivo: null };
}

function yahooDelay(symbol, fromMeta) {
  if (typeof fromMeta === 'number' && fromMeta > 0) return fromMeta;
  return SYMBOLS[symbol].yahoo === 'USDBRL=X' ? 0 : DELAY_DEFAULT; // dólar à vista do Yahoo é quase em tempo real
}

export async function yahooHistory(symbol, tf, override) {
  const s = SYMBOLS[symbol];
  const { i, r, agg } = override || YAHOO_TF[tf];
  const p = await cached(`yahoo:${s.yahoo}:${i}:${r}`, TTL[tf] ?? 30, async () => {
    let res;
    try {
      res = await fetch(`${YAHOO}${encodeURIComponent(s.yahoo)}?interval=${i}&range=${r}&includePrePost=false`, {
        headers: { 'user-agent': UA, accept: 'application/json' },
        signal: AbortSignal.timeout(10000),
      });
    } catch (e) {
      record('yahoo', false, `sem conexão (${e.cause?.code || e.name})`);
      throw new Error(`Yahoo Finance sem conexão (${e.cause?.code || e.name}).`);
    }
    record('yahoo', res.ok, res.ok ? '' : `HTTP ${res.status}`);
    if (res.status === 429) throw new Error('Yahoo Finance limitou as requisições (429).');
    if (!res.ok) throw new Error(`Yahoo Finance respondeu HTTP ${res.status}.`);
    return parseYahooChart(await res.json(), { escala: s.escala || 1 });
  });
  return { candles: agg ? aggregate(p.candles, agg) : p.candles, atrasoMin: yahooDelay(symbol, p.atrasoMin) };
}

// ---------- cadeia: brapi → Yahoo ----------
async function chainHistory(symbol, tf, override) {
  const falhas = [];
  if (brapiAllowed(symbol)) {
    try {
      const candles = await brapiHistory(symbol, tf, override?.brapi);
      meta.set(symbol, { provedor: 'brapi', fonte: 'brapi.dev', atrasoMin: DELAY_DEFAULT, aviso: null });
      return candles;
    } catch (e) {
      falhas.push(redact(e.message));
    }
  } else if (SYMBOLS[symbol].brapi && !brapiConfigured()) {
    falhas.push(`brapi sem BRAPI_TOKEN só libera ${[...BRAPI_FREE].join(', ')}.`);
  }
  if (SYMBOLS[symbol].yahoo) {
    try {
      const { candles, atrasoMin } = await yahooHistory(symbol, tf, override?.yahoo);
      // aviso só quando a brapi deveria ter respondido e falhou
      const aviso = brapiAllowed(symbol) && falhas.length ? `${falhas[0]} Usando Yahoo Finance.` : null;
      meta.set(symbol, { provedor: 'yahoo', fonte: aviso ? 'Yahoo Finance (reserva)' : 'Yahoo Finance', atrasoMin, aviso });
      return candles;
    } catch (e) {
      falhas.push(redact(e.message));
    }
  }
  throw new Error(falhas.join(' ') || 'Nenhuma fonte da B3 disponível.');
}

export const b3 = {
  id: 'b3',
  history(symbol, tf) {
    return chainHistory(symbol, tf);
  },
  // Sem streaming gratuito: consulta a última vela de 1 minuto respeitando o intervalo mínimo do plano.
  subscribe(symbol, onTick) {
    const every = Math.max(30, minIntervalSec()) * 1000;
    const timer = setInterval(async () => {
      try {
        const c = await chainHistory(symbol, 'M1', { brapi: BRAPI_TF.M1, yahoo: { i: '1m', r: '1d' } });
        const lastC = c.at(-1);
        if (lastC) onTick(lastC.c, lastC.t * 1000, 0);
      } catch (e) {
        console.log('[feed] B3:', redact(e.message));
      }
    }, every);
    return () => clearInterval(timer);
  },
  meta(symbol) {
    return meta.get(symbol) || { provedor: 'b3', fonte: 'B3', atrasoMin: DELAY_DEFAULT, aviso: null };
  },
};

// ---------- ajuste do último pregão de WIN e WDO (fim de dia) ----------
const MONTH = 'FGHJKMNQUVXZ';
// Candidatos ao contrato vigente: WIN vence em meses pares, WDO todo mês. Devolve o atual e os 2 seguintes.
export function futureCandidates(root, date = new Date()) {
  const out = [];
  let y = date.getUTCFullYear();
  let m = date.getUTCMonth(); // 0..11
  const step = root === 'WIN' ? 2 : 1;
  if (root === 'WIN' && m % 2 === 0) m += 1; // próximo mês par (fev=1, abr=3…)
  for (let k = 0; out.length < 3 && k < 24; k++) {
    if (m > 11) {
      m -= 12;
      y += 1;
    }
    out.push(`${root}${MONTH[m]}${String(y).slice(2)}`);
    m += step;
  }
  return out;
}

export async function futuresSettlement(symbol, date = new Date()) {
  if (symbol !== 'WIN' && symbol !== 'WDO') return null;
  const json = await cached(`brapi:futures:${symbol}:${date.toISOString().slice(0, 10)}`, 1800, () =>
    brapiGet('/api/v2/futures/quote', { symbols: futureCandidates(symbol, date).join(',') }),
  );
  const quotes = (json?.quotes || []).filter(
    (q) => typeof q.settlement === 'number' && q.expirationDate >= date.toISOString().slice(0, 10),
  );
  if (!quotes.length) return null;
  // contrato vigente = o de maior volume; empate fica com o vencimento mais próximo
  quotes.sort((a, b) => (b.volume || 0) - (a.volume || 0) || a.expirationDate.localeCompare(b.expirationDate));
  const q = quotes[0];
  return { contrato: q.symbol, ajuste: q.settlement, data: q.date, vencimento: q.expirationDate, fonte: 'brapi.dev' };
}

// Versão que nunca lança: o ajuste é informação extra
export async function safeSettlement(symbol) {
  try {
    return await futuresSettlement(symbol);
  } catch {
    return null;
  }
}
