// Rotas da API compartilhadas entre o servidor local (server/index.js) e a função da Vercel (api/index.js).
import { SYMBOLS, TIMEFRAMES, KEYS } from './config.js';
import { brapiConfigured } from './feeds/b3.js';
import { platformList, DEFAULT_PLATFORM } from './platforms.js';
import { SESSIONS } from './engine/sessions.js';
import { getNews, getAllNews, HORIZONS } from './news/providers.js';
import { positionSize } from './engine/risk.js';
import { buildSnapshot, pollSeconds } from './snapshot.js';
import { chat } from './llm.js';

export const IS_VERCEL = Boolean(process.env.VERCEL);

export function sendJSON(res, code, body, cacheSeconds = 0) {
  res.statusCode = code;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  // s-maxage faz a CDN da Vercel guardar a resposta: vários visitantes, uma chamada à API de dados
  res.setHeader('cache-control', cacheSeconds > 0 && code === 200 ? `public, s-maxage=${cacheSeconds}, stale-while-revalidate=${cacheSeconds * 2}` : 'no-store');
  res.end(JSON.stringify(body));
}

export async function readBody(req, limit = 20000) {
  // na Vercel o corpo já vem lido em req.body
  if (req.body !== undefined && req.body !== null) return typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body;
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw new Error('Corpo muito grande');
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

// Retorna true se tratou a rota.
export async function handleApi(route, req, res, url, { snapshotFor = buildSnapshot } = {}) {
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

  if (route === 'snapshot') {
    const { symbol, tf } = params(url);
    const snap = await buildSnapshot(symbol, tf);
    sendJSON(res, 200, snap, snap.status.simulado ? 0 : pollSeconds(symbol, tf));
    return true;
  }

  if (route === 'news') {
    const { symbol } = params(url);
    const h = url.searchParams.get('h');
    if (h) {
      if (!HORIZONS[h]) throw new Error('Horizonte inválido');
      const data = await getNews(symbol, h);
      // horizonte longo fica muito tempo em cache: protege a cota de 25/dia da Alpha Vantage
      sendJSON(res, 200, data, data.exemplo ? 0 : Math.round(HORIZONS[h].ttl / 1000));
    } else {
      sendJSON(res, 200, await getAllNews(symbol), 180);
    }
    return true;
  }

  if (route === 'risk' && req.method === 'POST') {
    const b = await readBody(req);
    sendJSON(res, 200, positionSize({ platform: b.platform || DEFAULT_PLATFORM, symbol: b.symbol, saldo: +b.saldo, riscoPct: +b.riscoPct, entrada: +b.entrada, stop: +b.stop, alvo: b.alvo ? +b.alvo : null }));
    return true;
  }

  if (route === 'chat' && req.method === 'POST') {
    const b = await readBody(req);
    if (!b.pergunta || typeof b.pergunta !== 'string') return sendJSON(res, 400, { erro: 'Pergunta vazia' }), true;
    if (!SYMBOLS[b.symbol] || !TIMEFRAMES[b.tf]) return sendJSON(res, 400, { erro: 'Ativo/timeframe inválido' }), true;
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
