// Coleta de notícias por horizonte: aovivo (6h), 7d, 1m, 6m, 1a.
// Ordem de fontes: Finnhub (tempo real) -> Alpha Vantage NEWS_SENTIMENT (histórico + sentimento) -> GDELT (grátis, até ~3 meses).
import { KEYS } from '../config.js';
import { scoreNews, consolidate } from './impact.js';

export const HORIZONS = {
  aovivo: { nome: 'Ao vivo (últimas 6h)', horas: 6, ttl: 3 * 60e3 },
  '7d': { nome: '7 dias', horas: 24 * 7, ttl: 30 * 60e3 },
  '1m': { nome: '1 mês', horas: 24 * 30, ttl: 3 * 3600e3 },
  '6m': { nome: '6 meses', horas: 24 * 182, ttl: 12 * 3600e3 },
  '1a': { nome: '1 ano', horas: 24 * 365, ttl: 24 * 3600e3 },
};

const QUERY = {
  'XAU/USD': { finnhub: 'forex', av: { topics: 'economy_monetary,economy_macro' }, gdelt: '(gold OR bullion OR "federal reserve")' },
  'EUR/USD': { finnhub: 'forex', av: { tickers: 'FOREX:EUR' }, gdelt: '(euro OR ECB OR "federal reserve")' },
  NDX: { finnhub: 'general', av: { tickers: 'QQQ' }, gdelt: '(nasdaq OR nvidia OR "big tech")' },
  'BTC/USD': { finnhub: 'crypto', av: { tickers: 'CRYPTO:BTC' }, gdelt: '(bitcoin OR crypto)' },
  'USD/BRL': { finnhub: 'forex', av: { tickers: 'FOREX:BRL' }, gdelt: '(brazil real OR copom OR selic)' },
};

const cache = new Map();

async function getJSON(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const avDate = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').slice(0, 13);
const gdeltDate = (ms) => new Date(ms).toISOString().replace(/[-:T]/g, '').slice(0, 14);

async function fromFinnhub(symbol, sinceMs) {
  if (!KEYS.finnhub) return [];
  const data = await getJSON(`https://finnhub.io/api/v1/news?category=${QUERY[symbol].finnhub}&token=${KEYS.finnhub}`);
  return data
    .map((n) => ({ titulo: n.headline, resumo: n.summary, fonte: n.source, url: n.url, t: n.datetime * 1000, via: 'Finnhub' }))
    .filter((n) => n.t >= sinceMs);
}

async function fromAlphaVantage(symbol, sinceMs) {
  if (!KEYS.alphavantage) return [];
  const q = QUERY[symbol].av;
  const params = new URLSearchParams({ function: 'NEWS_SENTIMENT', time_from: avDate(sinceMs), sort: 'RELEVANCE', limit: '50', apikey: KEYS.alphavantage, ...q });
  const data = await getJSON(`https://www.alphavantage.co/query?${params}`);
  if (!data.feed) throw new Error(data.Information || data.Note || 'Alpha Vantage sem feed');
  return data.feed.map((n) => {
    const p = n.time_published; // 20250110T143000
    const t = Date.UTC(+p.slice(0, 4), +p.slice(4, 6) - 1, +p.slice(6, 8), +p.slice(9, 11), +p.slice(11, 13));
    return { titulo: n.title, resumo: n.summary, fonte: n.source, url: n.url, t, sentimento: n.overall_sentiment_score, via: 'Alpha Vantage' };
  });
}

async function fromGdelt(symbol, sinceMs) {
  // GDELT DOC API cobre aproximadamente os últimos 3 meses
  const params = new URLSearchParams({ query: `${QUERY[symbol].gdelt} sourcelang:english`, mode: 'artlist', format: 'json', maxrecords: '75', sort: 'hybridrel', startdatetime: gdeltDate(sinceMs), enddatetime: gdeltDate(Date.now()) });
  const data = await getJSON(`https://api.gdeltproject.org/api/v2/doc/doc?${params}`);
  return (data.articles || []).map((a) => {
    const s = a.seendate; // 20250110T143000Z
    const t = Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), +s.slice(9, 11), +s.slice(11, 13));
    return { titulo: a.title, resumo: '', fonte: a.domain, url: a.url, t, via: 'GDELT' };
  });
}

function demoItems(symbol) {
  const now = Date.now();
  const H = 3600e3;
  return [
    { titulo: 'EXEMPLO: Fed signals rate cuts could come later than expected as inflation stays sticky', fonte: 'exemplo', t: now - 2 * H },
    { titulo: 'EXEMPLO: Gold climbs as geopolitical tension lifts safe-haven demand', fonte: 'exemplo', t: now - 30 * H },
    { titulo: 'EXEMPLO: Dollar weakens after cooler-than-expected CPI print', fonte: 'exemplo', t: now - 5 * 24 * H },
    { titulo: 'EXEMPLO: Bitcoin spot ETF inflows hit weekly record', fonte: 'exemplo', t: now - 20 * 24 * H },
    { titulo: 'EXEMPLO: Nvidia beats estimates with record revenue from AI chips', fonte: 'exemplo', t: now - 90 * 24 * H },
    { titulo: 'EXEMPLO: ECB cuts rates as eurozone growth slows', fonte: 'exemplo', t: now - 200 * 24 * H },
  ].map((n) => ({ ...n, resumo: 'Item ilustrativo. Configure FINNHUB_API_KEY / ALPHAVANTAGE_API_KEY ou libere acesso à internet para notícias reais.', url: null, via: 'exemplo', exemplo: true, symbol }));
}

export async function getNews(symbol, horizon) {
  const h = HORIZONS[horizon];
  if (!h || !QUERY[symbol]) throw new Error('Ativo ou horizonte inválido');
  const key = `${symbol}|${horizon}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < h.ttl) return hit.data;

  const since = Date.now() - h.horas * 3600e3;
  const erros = [];
  let items = [];
  const tryP = async (name, fn) => {
    try {
      const r = await fn(symbol, since);
      items.push(...r);
    } catch (e) {
      erros.push(`${name}: ${e.message}`);
    }
  };
  if (horizon === 'aovivo' || horizon === '7d') await tryP('Finnhub', fromFinnhub);
  if (items.length < 5) await tryP('Alpha Vantage', fromAlphaVantage);
  if (items.length < 5 && h.horas <= 24 * 90) await tryP('GDELT', fromGdelt);

  let exemplo = false;
  if (!items.length) {
    items = demoItems(symbol).filter((n) => n.t >= since);
    exemplo = true;
  }
  // remove duplicadas por título
  const seen = new Set();
  items = items.filter((n) => n.titulo && !seen.has(n.titulo.toLowerCase()) && seen.add(n.titulo.toLowerCase()));
  const scored = items.map((n) => scoreNews(n, symbol)).sort((a, b) => b.impacto - a.impacto || b.t - a.t).slice(0, 12);
  const data = { symbol, horizon, nome: h.nome, itens: scored, exemplo, erros, atualizado: Date.now() };
  if (!exemplo) cache.set(key, { at: Date.now(), data });
  return data;
}

export async function getAllNews(symbol) {
  const entries = await Promise.all(Object.keys(HORIZONS).map(async (k) => [k, await getNews(symbol, k)]));
  const byH = Object.fromEntries(entries);
  const termometro = consolidate(Object.fromEntries(entries.map(([k, v]) => [k, v.itens])));
  return { horizontes: byH, termometro };
}
