// Fonte de dados da B3.
// 1ª: API pública de gráfico do Yahoo Finance (sem chave). Ações .SA, Ibovespa ^BVSP, dólar USDBRL=X.
// 2ª: brapi.dev, só se BRAPI_TOKEN estiver configurado.
// Dados da B3 nessas fontes têm atraso de cerca de 15 minutos. WIN e WDO usam ^BVSP e USDBRL=X como REFERÊNCIA.
import { SYMBOLS, BRAPI_TOKEN } from '../config.js';

const YAHOO = 'https://query1.finance.yahoo.com/v8/finance/chart/';
const BRAPI = 'https://brapi.dev/api/quote/';
const UA = 'Mozilla/5.0 (compatible; newpurotrader/1.0)';

// Yahoo não tem 4h: busca 60m e agrega
const TF = {
  M1: { i: '1m', r: '5d' },
  M5: { i: '5m', r: '1mo' },
  M15: { i: '15m', r: '1mo' },
  H1: { i: '60m', r: '6mo' },
  H4: { i: '60m', r: '1y', agg: 14400 },
  D1: { i: '1d', r: '2y' },
};
const BRAPI_TF = {
  M1: { i: '1m', r: '1d' },
  M5: { i: '5m', r: '5d' },
  M15: { i: '15m', r: '1mo' },
  H1: { i: '1h', r: '3mo' },
  H4: { i: '1h', r: '6mo', agg: 14400 },
  D1: { i: '1d', r: '2y' },
};

const DELAY_DEFAULT = 15;
const meta = new Map(); // símbolo -> { atrasoMin, fonte }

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

// Converte a resposta do Yahoo em velas. escala: WDO usa USDBRL × 1000 (pontos do mini dólar).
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
  const r = json?.results?.[0];
  const hist = r?.historicalDataPrice;
  if (!hist?.length) throw new Error(`brapi: ${json?.message || 'sem histórico'}`);
  const candles = hist
    .filter((k) => [k.open, k.high, k.low, k.close].every((v) => typeof v === 'number'))
    .map((k) => ({ t: k.date, o: k.open * escala, h: k.high * escala, l: k.low * escala, c: k.close * escala, v: k.volume || 0 }))
    .sort((a, b) => a.t - b.t);
  if (!candles.length) throw new Error('brapi: nenhuma vela válida');
  return { candles };
}

async function getJSON(url) {
  const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} em ${url.replace(/token=[^&]+/, 'token=***')}`);
  return res.json();
}

function delayFor(symbol, fromMeta) {
  // ações e índice da B3 vêm com atraso; o dólar à vista (USDBRL=X) do Yahoo é quase em tempo real
  if (typeof fromMeta === 'number' && fromMeta > 0) return fromMeta;
  return SYMBOLS[symbol].yahoo === 'USDBRL=X' ? 0 : DELAY_DEFAULT;
}

async function fromYahoo(symbol, tf, override) {
  const s = SYMBOLS[symbol];
  const { i, r, agg } = override || TF[tf];
  const json = await getJSON(`${YAHOO}${encodeURIComponent(s.yahoo)}?interval=${i}&range=${r}&includePrePost=false`);
  const p = parseYahooChart(json, { escala: s.escala || 1 });
  meta.set(symbol, { atrasoMin: delayFor(symbol, p.atrasoMin), fonte: 'Yahoo Finance' });
  return agg ? aggregate(p.candles, agg) : p.candles;
}

async function fromBrapi(symbol, tf, override) {
  const s = SYMBOLS[symbol];
  const { i, r, agg } = override || BRAPI_TF[tf];
  const json = await getJSON(`${BRAPI}${encodeURIComponent(s.brapi)}?range=${r}&interval=${i}&token=${encodeURIComponent(BRAPI_TOKEN)}`);
  const p = parseBrapi(json, { escala: s.escala || 1 });
  meta.set(symbol, { atrasoMin: DELAY_DEFAULT, fonte: 'brapi.dev' });
  return agg ? aggregate(p.candles, agg) : p.candles;
}

async function historyAny(symbol, tf, override) {
  const s = SYMBOLS[symbol];
  try {
    return await fromYahoo(symbol, tf, override?.yahoo);
  } catch (e) {
    if (!BRAPI_TOKEN || !s.brapi) throw e;
    try {
      return await fromBrapi(symbol, tf, override?.brapi);
    } catch (e2) {
      throw new Error(`${e.message}; ${e2.message}`);
    }
  }
}

export const b3 = {
  id: 'yahoo',
  async history(symbol, tf) {
    return historyAny(symbol, tf);
  },
  // Sem streaming gratuito: consulta a última vela de 1 minuto a cada 30 s (modo local).
  subscribe(symbol, onTick) {
    const timer = setInterval(async () => {
      try {
        const c = await historyAny(symbol, 'M1', { yahoo: { i: '1m', r: '1d' }, brapi: { i: '1m', r: '1d' } });
        const lastC = c.at(-1);
        if (lastC) onTick(lastC.c, lastC.t * 1000, 0);
      } catch (e) {
        console.log('[feed] B3:', e.message);
      }
    }, 30000);
    return () => clearInterval(timer);
  },
  meta(symbol) {
    return meta.get(symbol) || { atrasoMin: delayFor(symbol), fonte: 'Yahoo Finance' };
  },
};
