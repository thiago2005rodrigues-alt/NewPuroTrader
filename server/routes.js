// Rotas da API compartilhadas entre o servidor local (server/index.js) e a função da Vercel (api/index.js).
import { SYMBOLS, TIMEFRAMES, KEYS, BINANCE_REST_URL } from './config.js';
import { brapiConfigured, b3Quotes, redact } from './feeds/b3.js';
import { platformList, DEFAULT_PLATFORM } from './platforms.js';
import { SESSIONS } from './engine/sessions.js';
import { getNews, getAllNews, HORIZONS } from './news/providers.js';
import { positionSize } from './engine/risk.js';
import { buildSnapshot, pollSeconds } from './snapshot.js';
import { chat, redigirParecer } from './llm.js';
import { sintetizar, ttsConfigurado, TtsError } from './tts.js';
import { avaliarParecer } from './engine/parecer.js';
import { replayDe } from './replay.js';
import { carregarCalendario, eventosDoAtivo, proximosDoCalendario } from './news/calendario.js';
import { authEnabled, csrfOk, applySecurityHeaders } from './security.js';
import { handleAuthApi, requireUser, HttpError } from './auth.js';
import { loadAdminConfig } from './adminconfig.js';
import { getStore } from './store/index.js';
import { handleEstudosApi } from './estudos/api.js';
import { handleEscritorioApi } from './escritorio.js';
import { handlePersonalidadesApi } from './personalidades/api.js';
import { marketsNow } from './engine/mercados.js';

export const IS_VERCEL = Boolean(process.env.VERCEL);

// cacheSeconds > 0: no modo aberto a CDN da Vercel guarda a resposta (vários visitantes, uma chamada à API de dados).
// Com login ativo, dados protegidos nunca vão para a CDN (quem não entrou receberia a cópia): ficam privados.
export function sendJSON(res, code, body, cacheSeconds = 0, { protegido = false } = {}) {
  res.statusCode = code;
  applySecurityHeaders(res);
  res.setHeader('content-type', 'application/json; charset=utf-8');
  let cc = 'no-store';
  if (cacheSeconds > 0 && code === 200) cc = protegido && authEnabled() ? 'private, no-store' : `public, s-maxage=${cacheSeconds}, stale-while-revalidate=${cacheSeconds * 2}`;
  res.setHeader('cache-control', cc);
  res.end(JSON.stringify(body));
}

export function sendBinary(res, buf, tipo, extra = {}) {
  res.statusCode = 200;
  applySecurityHeaders(res);
  res.setHeader('content-type', tipo);
  res.setHeader('content-length', buf.length);
  res.setHeader('cache-control', 'private, max-age=86400');
  for (const [k, v] of Object.entries(extra)) res.setHeader(k, v);
  res.end(buf);
}

export async function readBody(req, limit = 20000) {
  // na Vercel o corpo já vem lido em req.body; o limite vale do mesmo jeito
  if (req.body !== undefined && req.body !== null) {
    const raw = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
    if (raw.length > limit) throw new HttpError(413, 'Conteúdo grande demais para esta rota.');
    return typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body;
  }
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw new HttpError(413, 'Conteúdo grande demais para esta rota.');
    chunks.push(c);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

export function params(url) {
  const symbol = url.searchParams.get('symbol') || 'XAU/USD';
  const tf = url.searchParams.get('tf') || 'M5';
  if (!SYMBOLS[symbol]) throw new Error('Ativo inválido');
  if (!TIMEFRAMES[tf]) throw new Error('Timeframe inválido');
  return { symbol, tf };
}

// Retorna true se tratou a rota. `route` pode ter subcaminhos (ex.: "admin/users/ID/aprovar").
export async function handleApi(route, req, res, url, { snapshotFor = buildSnapshot } = {}) {
  try {
    return await routeApi(route, req, res, url, { snapshotFor });
  } catch (e) {
    if (e instanceof HttpError) {
      sendJSON(res, e.status, { erro: e.message });
      return true;
    }
    throw e;
  }
}

const DADOS = ['demo', 'cerebro', 'bot', 'diario', 'desenhos', 'alertas', 'favoritos', 'analise', 'metas', 'escritorio'];

async function routeApi(route, req, res, url, { snapshotFor }) {
  if (!csrfOk(req)) throw new HttpError(403, 'Requisição recusada: falta o cabeçalho de segurança X-NPT.');
  const limit = route.startsWith('dados/') || route === 'escritorio/relatorio' ? 400_000 : route.startsWith('admin/estudos') ? 600_000 : 20_000;
  const body = req.method === 'POST' ? await readBody(req, limit) : {};

  // ---------- dados do usuário (conta demo, cérebro, bot, diário, desenhos, alertas, favoritos) ----------
  const dm = route.match(/^dados\/([a-z]{3,12})$/);
  if (dm) {
    if (!DADOS.includes(dm[1])) throw new HttpError(404, 'Tipo de dado desconhecido.');
    const u = await requireUser(req);
    if (!u.id || u.modo === 'aberto') {
      // modo aberto: sem conta, os dados ficam só no navegador
      sendJSON(res, 200, { sincronizado: false, valor: null, motivo: 'Sem login, os dados ficam só neste navegador.' });
      return true;
    }
    const store = getStore();
    if (req.method === 'POST') {
      await store.setData(u.id, dm[1], body.valor ?? null);
      sendJSON(res, 200, { sincronizado: true });
    } else sendJSON(res, 200, { sincronizado: true, valor: await store.getData(u.id, dm[1]) });
    return true;
  }

  if (route === 'health') {
    const store = getStore();
    sendJSON(res, 200, { ok: true, versao: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) || 'local', authAtivo: authEnabled(), armazenamento: store.tipo, vozPremium: ttsConfigurado(), hora: new Date().toISOString() });
    return true;
  }

  // Situação de todos os ativos agora (público: só horários, sem cotação)
  if (route === 'mercados') {
    sendJSON(res, 200, marketsNow(), 60);
    return true;
  }

  if (route === 'config') {
    sendJSON(res, 200, {
      modo: IS_VERCEL ? 'polling' : 'stream',
      plataformas: platformList(),
      plataformaPadrao: DEFAULT_PLATFORM,
      sessoes: SESSIONS.map(({ id, nome, nomeLongo, tz, abre, fecha }) => ({ id, nome, nomeLongo, tz, abre, fecha })),
      symbols: SYMBOLS,
      timeframes: Object.keys(TIMEFRAMES),
      horizontes: Object.fromEntries(Object.entries(HORIZONS).map(([k, v]) => [k, v.nome])),
      chaves: { brapi: brapiConfigured(), precos: Boolean(KEYS.twelvedata), noticiasTempoReal: Boolean(KEYS.finnhub), noticiasHistorico: Boolean(KEYS.alphavantage), ia: Boolean(KEYS.anthropic) },
    }, 60);
    return true;
  }

  // Configuração pública do admin: sem segredos, cache curto
  if (route === 'public-config') {
    const cfg = await loadAdminConfig();
    sendJSON(res, 200, { dashboard: cfg.dashboard, motores: Object.fromEntries(Object.entries(cfg.motores).map(([k, v]) => [k, { ativo: v.ativo, params: v.params }])), agentes: cfg.agentes, authAtivo: authEnabled() }, 30);
    return true;
  }

  const escOut = await handleEscritorioApi(route, req, body);
  if (escOut !== undefined) {
    sendJSON(res, 200, escOut);
    return true;
  }

  const perOut = await handlePersonalidadesApi(route, req, body, url);
  if (perOut !== undefined) {
    // sem cache na CDN: a resposta traz a decisão do Head, que precisa aparecer na hora
    sendJSON(res, 200, perOut);
    return true;
  }

  const estOut = await handleEstudosApi(route, req, body);
  if (estOut !== undefined) {
    sendJSON(res, 200, estOut);
    return true;
  }

  const authOut = await handleAuthApi(route, req, res, url, body);
  if (authOut !== undefined) {
    sendJSON(res, 200, authOut);
    return true;
  }

  // ---------- dados de mercado (com login ativo, só para quem entrou) ----------
  const DATA = ['snapshot', 'news', 'risk', 'chat', 'parecer', 'tts', 'cotacoes', 'calendario', 'replay'];
  if (!DATA.includes(route)) return false;
  await requireUser(req);
  const motores = (await loadAdminConfig()).motores;

  if (route === 'snapshot') {
    if (!motores.dados.ativo) throw new HttpError(503, 'O motor de dados foi desligado pelo administrador.');
    const { symbol, tf } = params(url);
    const snap = await cachedSnapshot(symbol, tf, snapshotFor);
    if (!snap.pollMs) snap.pollMs = pollSeconds(symbol, tf) * 1000;
    sendJSON(res, 200, snap, snap.status.simulado ? 0 : pollSeconds(symbol, tf), { protegido: true });
    return true;
  }

  if (route === 'news') {
    const { symbol } = params(url);
    const h = url.searchParams.get('h');
    if (!motores.noticias.ativo) {
      const vazio = (k) => ({ symbol, horizon: k, nome: HORIZONS[k].nome, itens: [], exemplo: false, desligado: true, erros: ['Motor de notícias desligado pelo administrador.'] });
      sendJSON(res, 200, h ? vazio(h) : { horizontes: Object.fromEntries(Object.keys(HORIZONS).map((k) => [k, vazio(k)])), termometro: null });
      return true;
    }
    if (h) {
      if (!HORIZONS[h]) throw new HttpError(400, 'Horizonte inválido');
      const data = await getNews(symbol, h);
      // horizonte longo fica muito tempo em cache: protege a cota de 25/dia da Alpha Vantage
      sendJSON(res, 200, data, data.exemplo ? 0 : Math.round(HORIZONS[h].ttl / 1000), { protegido: true });
    } else {
      sendJSON(res, 200, await getAllNews(symbol), 180, { protegido: true });
    }
    return true;
  }

  if (route === 'risk' && req.method === 'POST') {
    if (!motores.risco.ativo) throw new HttpError(503, 'A calculadora foi desligada pelo administrador.');
    const b = body;
    if (+b.riscoPct > motores.risco.params.riscoMaxPct) throw new HttpError(400, `O administrador limitou o risco a ${String(motores.risco.params.riscoMaxPct).replace('.', ',')}% por operação.`);
    sendJSON(res, 200, positionSize({ platform: b.platform || DEFAULT_PLATFORM, symbol: b.symbol, saldo: +b.saldo, riscoPct: +b.riscoPct, entrada: +b.entrada, stop: +b.stop, alvo: b.alvo ? +b.alvo : null }));
    return true;
  }

  // Replay de um dia passado vela a vela (treino na Mesa)
  if (route === 'replay') {
    if (!motores.dados.ativo) throw new HttpError(503, 'O motor de dados foi desligado pelo administrador.');
    const { symbol, tf } = params(url);
    const dia = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get('dia') || '') ? url.searchParams.get('dia') : null;
    const r = await replayDe(symbol, tf, dia);
    if (r.erro) throw new HttpError(400, r.erro);
    sendJSON(res, 200, r, r.simulado ? 0 : 300, { protegido: true });
    return true;
  }

  // Calendário econômico do ativo (eventos de alto e médio impacto de ontem até 7 dias)
  if (route === 'calendario') {
    const { symbol } = params(url);
    const c = motores.noticias.ativo ? await carregarCalendario() : { eventos: [], fonte: null, erro: 'Motor de notícias desligado.' };
    sendJSON(res, 200, { eventos: eventosDoAtivo(c.eventos, symbol), fonte: c.fonte, atualizado: c.atualizado, erro: c.erro }, c.erro ? 60 : 600, { protegido: true });
    return true;
  }

  // Cotação de todos os ativos da B3 numa chamada (cache de 60 s)
  if (route === 'cotacoes') {
    if (!motores.dados.ativo || process.env.SIMULATED === '1') {
      sendJSON(res, 200, { itens: {}, fonte: null, motivo: 'Sem cotação real agora.' });
      return true;
    }
    try {
      const plat = url.searchParams.get('p') || 'b3';
      const out = plat === 'b3' ? await b3Quotes() : await binanceQuotes();
      sendJSON(res, 200, out, plat === 'b3' ? 60 : 30, { protegido: true });
    } catch (e) {
      sendJSON(res, 200, { itens: {}, fonte: null, motivo: redact(e.message) });
    }
    return true;
  }

  // Voz ElevenLabs (só os resumos importantes). Erro = o navegador usa a própria voz.
  if (route === 'tts' && req.method === 'POST') {
    if (!motores.voz.ativo) throw new HttpError(503, 'A voz foi desligada pelo administrador.');
    try {
      const { audio, cache } = await sintetizar(body.texto, { limiteDiario: motores.voz.params.limiteDiario, modelo: motores.voz.params.modelo });
      sendBinary(res, audio, 'audio/mpeg', { 'x-npt-cache': cache || 'nao' });
    } catch (e) {
      if (!(e instanceof TtsError)) throw e;
      sendJSON(res, e.status, { erro: e.message, motivo: e.motivo, fallback: true });
    }
    return true;
  }

  // Parecer sobre a análise do próprio usuário
  if (route === 'parecer' && req.method === 'POST') {
    if (!motores.analise.ativo) throw new HttpError(503, 'O motor de análise foi desligado pelo administrador.');
    const b = body;
    if (!SYMBOLS[b.symbol] || !TIMEFRAMES[b.tf]) throw new HttpError(400, 'Ativo ou tempo gráfico inválido.');
    const plano = { lado: b.lado, entrada: Number(b.entrada), stop: Number(b.stop), alvo: Number(b.alvo) };
    const snap = await cachedSnapshot(b.symbol, b.tf, snapshotFor);
    let noticias = [];
    if (motores.noticias.ativo) {
      try {
        noticias = (await getNews(b.symbol, 'aovivo')).itens || [];
      } catch {}
    }
    const spec = SYMBOLS[b.symbol];
    const cal = motores.noticias.ativo ? await carregarCalendario().catch(() => null) : null;
    const calendario = cal?.fonte ? proximosDoCalendario(cal.eventos, b.symbol) : null;
    const p = avaliarParecer({ calendario, analise: snap.analysis, plano, mercado: snap.status?.mercado, classe: spec.classe, noticias, decimals: spec.decimals, moeda: spec.classe.startsWith('b3') ? 'BRL' : 'USD', simulado: Boolean(snap.status?.simulado) });
    if (p.erro) throw new HttpError(400, p.erro);
    const texto = await redigirParecer(p, { symbol: b.symbol, tf: b.tf, plano });
    sendJSON(res, 200, { ...p, texto: texto || p.resumo, via: texto ? 'claude' : 'regras', simulado: Boolean(snap.status?.simulado), plano, symbol: b.symbol, tf: b.tf, t: Date.now() });
    return true;
  }

  if (route === 'chat' && req.method === 'POST') {
    const b = body;
    if (!b.pergunta || typeof b.pergunta !== 'string') throw new HttpError(400, 'Pergunta vazia');
    if (!SYMBOLS[b.symbol] || !TIMEFRAMES[b.tf]) throw new HttpError(400, 'Ativo/timeframe inválido');
    const snap = await snapshotFor(b.symbol, b.tf);
    let news = [];
    try {
      const [a, s] = await Promise.all([getNews(b.symbol, 'aovivo'), getNews(b.symbol, '7d')]);
      news = [...a.itens, ...s.itens];
    } catch {}
    sendJSON(res, 200, await chat(b.pergunta, { ...snap, news }, Array.isArray(b.historico) ? b.historico : []));
    return true;
  }
  return false;
}

// Preço e variação de 24 h de todos os ativos da Binance numa chamada (lista de ativos da Mesa)
let binCache = { at: 0, p: null };
async function binanceQuotes() {
  if (binCache.p && Date.now() - binCache.at < 30e3) return binCache.p;
  const ativos = Object.entries(SYMBOLS).filter(([, s]) => s.binance);
  const p = (async () => {
    const r = await fetch(`${BINANCE_REST_URL}/api/v3/ticker/24hr?symbols=${encodeURIComponent(JSON.stringify(ativos.map(([, s]) => s.binance)))}`, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`Binance respondeu HTTP ${r.status}.`);
    const lista = await r.json();
    const itens = {};
    for (const [sym, s] of ativos) {
      const q = lista.find((x) => x.symbol === s.binance);
      if (q) itens[sym] = { preco: Number(q.lastPrice), varPct: Number(q.priceChangePercent), t: null, referencia: false };
    }
    return { itens, fonte: 'Binance', motivo: null };
  })();
  binCache = { at: Date.now(), p };
  try {
    return await p;
  } catch (e) {
    binCache = { at: 0, p: null };
    throw e;
  }
}

// Cache de snapshot por instância: com login ativo a CDN não guarda, então isto protege as cotas das fontes.
const snapCache = new Map();
async function cachedSnapshot(symbol, tf, fn) {
  const key = `${symbol}|${tf}`;
  const hit = snapCache.get(key);
  if (hit && Date.now() - hit.at < pollSeconds(symbol, tf) * 1000) return hit.p;
  const p = fn(symbol, tf);
  snapCache.set(key, { at: Date.now(), p });
  try {
    const s = await p;
    if (s.status?.simulado) snapCache.delete(key); // simulado não fica guardado: a próxima tentativa busca dado real
    return s;
  } catch (e) {
    snapCache.delete(key);
    throw e;
  }
}
export const _clearSnapCache = () => snapCache.clear();
