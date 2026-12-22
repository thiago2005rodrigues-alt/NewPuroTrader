// Coleta de notícias por horizonte: aovivo (6h), 7d, 1m, 6m, 1a.
// Ordem de fontes: brapi.dev /api/v2/news (B3) -> Google Notícias RSS em português (B3) -> Finnhub (tempo real) -> Alpha Vantage NEWS_SENTIMENT
// (histórico + sentimento) -> GDELT (grátis, até ~3 meses). Cada item sai com o campo `imagem` (ou null).
import { KEYS, SYMBOLS } from '../config.js';
import { scoreNews, consolidate } from './impact.js';
import { fetchOgImage, safeImageUrl } from './ogimage.js';
import { brapiGet, brapiCached, redact } from '../feeds/b3.js';
import { record } from '../metrics.js';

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
  'USD/BRL': {
    finnhub: 'forex',
    av: { tickers: 'FOREX:BRL' },
    gdelt: '(brazil real OR copom OR selic)',
    google: 'dólar real câmbio OR Copom OR Selic',
  },
  'ETH/USD': { finnhub: 'crypto', av: { tickers: 'CRYPTO:ETH' }, gdelt: '(ethereum OR ether)' },
  'SOL/USD': { finnhub: 'crypto', av: { tickers: 'CRYPTO:SOL' }, gdelt: '(solana)' },
  'BNB/USD': { finnhub: 'crypto', av: { tickers: 'CRYPTO:BNB' }, gdelt: '(binance OR bnb)' },
  'XRP/USD': { finnhub: 'crypto', av: { tickers: 'CRYPTO:XRP' }, gdelt: '(xrp OR ripple)' },
  // Ações e ETFs dos EUA
  QQQ: { finnhub: 'general', av: { tickers: 'QQQ' }, gdelt: '(nasdaq OR "big tech")' },
  NVDA: { finnhub: 'general', av: { tickers: 'NVDA' }, gdelt: '(nvidia)' },
  AAPL: { finnhub: 'general', av: { tickers: 'AAPL' }, gdelt: '("apple inc" OR iphone)' },
  MSFT: { finnhub: 'general', av: { tickers: 'MSFT' }, gdelt: '(microsoft)' },
  TSLA: { finnhub: 'general', av: { tickers: 'TSLA' }, gdelt: '(tesla)' },
  // B3: Google Notícias em português primeiro
  WIN: {
    brapi: { market: true, ativos: ['IBOV', '^BVSP'] },
    google: 'Ibovespa OR "mini índice" OR Copom OR Selic',
    av: { tickers: 'EWZ' },
    gdelt: '(ibovespa OR "brazil stocks")',
  },
  IBOV: {
    brapi: { market: true, ativos: ['IBOV', '^BVSP'] },
    google: 'Ibovespa OR Copom OR Selic OR "bolsa brasileira"',
    av: { tickers: 'EWZ' },
    gdelt: '(ibovespa OR "brazil stocks")',
  },
  BOVA11: {
    brapi: { tickers: 'BOVA11', market: true, ativos: ['BOVA11', 'IBOV'] },
    google: 'Ibovespa OR BOVA11 OR "bolsa brasileira"',
    av: { tickers: 'EWZ' },
    gdelt: '(ibovespa OR "brazil stocks")',
  },
  WDO: {
    brapi: { market: true, ativos: ['USD-BRL', 'USDBRL', 'USD'] },
    google: 'dólar OR câmbio OR Copom OR "risco fiscal"',
    finnhub: 'forex',
    av: { tickers: 'FOREX:BRL' },
    gdelt: '(brazil real OR copom OR selic)',
  },
  PETR4: {
    brapi: { tickers: 'PETR4', ativos: ['PETR4', 'PETR3'] },
    google: 'Petrobras OR PETR4 OR "preço do petróleo"',
    av: { tickers: 'PBR' },
    gdelt: '(petrobras)',
  },
  VALE3: {
    brapi: { tickers: 'VALE3', ativos: ['VALE3'] },
    google: 'Vale VALE3 OR "minério de ferro"',
    av: { tickers: 'VALE' },
    gdelt: '("vale sa" OR "iron ore")',
  },
  ITUB4: {
    brapi: { tickers: 'ITUB4', ativos: ['ITUB4', 'ITUB3'] },
    google: 'Itaú OR ITUB4 OR bancos Selic',
    av: { tickers: 'ITUB' },
    gdelt: '(itau unibanco)',
  },
};

const decodeXml = (s = '') =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
    .trim();
const tag = (xml, name) => (xml.match(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, 'i')) || [])[1];

// RSS do Google Notícias: <item><title>Manchete - Fonte</title><link/><pubDate/><source url>Fonte</source></item>
export function parseGoogleNewsRss(xml) {
  const items = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];
  return items
    .map((it) => {
      const fonte = decodeXml(tag(it, 'source') || '');
      let titulo = decodeXml(tag(it, 'title') || '');
      if (fonte && titulo.endsWith(` - ${fonte}`)) titulo = titulo.slice(0, -(fonte.length + 3));
      const t = Date.parse(decodeXml(tag(it, 'pubDate') || ''));
      const resumo = decodeXml(tag(it, 'description') || '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      return {
        titulo,
        resumo: resumo && !resumo.startsWith(titulo) ? resumo : '',
        fonte: fonte || 'Google Notícias',
        url: decodeXml(tag(it, 'link') || ''),
        t,
        via: 'Google Notícias',
      };
    })
    .filter((n) => n.titulo && Number.isFinite(n.t));
}

const cache = new Map();

async function getJSON(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const avDate = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').slice(0, 13);
const gdeltDate = (ms) => new Date(ms).toISOString().replace(/[-:T]/g, '').slice(0, 14);

// brapi /api/v2/news (empresas) e /api/v2/news/market (economia e mercado).
// Campos do NewsStory (SDK oficial brapi-typescript): title, summary, description, publishedAt, url,
// image { smallUrl, url } | null, sentiment { label, score }, importance 1..5, sources [{ name, url }],
// assets [{ ticker, tickers, sentiment }].
const SENT = { positive: 0.8, negative: -0.8, neutral: 0, mixed: 0 };
export function mapBrapiNews(json, cfg = {}) {
  const ativos = new Set((cfg.ativos || []).map((x) => x.toUpperCase()));
  return (json?.results || [])
    .map((n) => {
      const asset = (n.assets || []).find(
        (a) => ativos.has(String(a.ticker).toUpperCase()) || (a.tickers || []).some((t) => ativos.has(String(t).toUpperCase())),
      );
      const fonte = n.sources?.[0];
      return {
        titulo: n.title,
        resumo: n.summary || n.description || '',
        fonte: fonte?.name || 'brapi.dev',
        url: fonte?.url || n.url,
        t: Date.parse(n.publishedAt),
        imagem: n.image?.smallUrl || n.image?.url || null,
        // sentimento do efeito no ativo, quando a própria brapi liga a notícia a ele
        sentimento: asset && asset.sentiment in SENT ? SENT[asset.sentiment] : undefined,
        importancia: typeof n.importance === 'number' ? n.importance : undefined,
        relevanteFonte: Boolean(asset),
        motivo: asset?.reason || null,
        via: 'brapi',
      };
    })
    .filter((n) => n.titulo && Number.isFinite(n.t));
}

let brapiNewsOffUntil = 0; // após 401/403 não insiste por 30 min (economiza cota e evita erro repetido)
async function fromBrapiNews(symbol, sinceMs) {
  const cfg = QUERY[symbol].brapi;
  if (!cfg || Date.now() < brapiNewsOffUntil) return [];
  // Uma consulta de 1 ano por fonte, guardada por 10 min e filtrada por horizonte:
  // os 5 quadros usam a mesma resposta em vez de 5 chamadas à brapi.
  const from = new Date(Date.now() - 365 * 86400e3).toISOString().slice(0, 10);
  const out = [];
  try {
    if (cfg.tickers)
      out.push(
        ...mapBrapiNews(
          await brapiCached(`news:${cfg.tickers}`, 600, () => brapiGet('/api/v2/news', { tickers: cfg.tickers, from, limit: 50 })),
          cfg,
        ),
      );
    if (cfg.market)
      out.push(...mapBrapiNews(await brapiCached('news:market', 600, () => brapiGet('/api/v2/news/market', { from, limit: 50 })), cfg));
  } catch (e) {
    if (e.status === 401 || e.status === 403) brapiNewsOffUntil = Date.now() + 30 * 60e3;
    if (!out.length) throw new Error(redact(e.message));
  }
  return out.filter((n) => n.t >= sinceMs);
}
export function _resetBrapiNews() {
  brapiNewsOffUntil = 0;
}

async function fromGoogleNews(symbol, sinceMs) {
  const q = QUERY[symbol].google;
  if (!q) return [];
  const dias = Math.ceil((Date.now() - sinceMs) / 86400e3);
  const janela = dias <= 7 ? ` when:${Math.max(1, dias)}d` : ` after:${new Date(sinceMs).toISOString().slice(0, 10)}`;
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(q + janela)}&hl=pt-BR&gl=BR&ceid=BR:pt-419`;
  const res = await fetch(url, {
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; newpurotrader/1.0)' },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return parseGoogleNewsRss(await res.text()).filter((n) => n.t >= sinceMs);
}

async function fromFinnhub(symbol, sinceMs) {
  if (!KEYS.finnhub || !QUERY[symbol].finnhub) return [];
  const data = await getJSON(`https://finnhub.io/api/v1/news?category=${QUERY[symbol].finnhub}&token=${KEYS.finnhub}`);
  return data
    .map((n) => ({
      titulo: n.headline,
      resumo: n.summary,
      fonte: n.source,
      url: n.url,
      t: n.datetime * 1000,
      imagem: n.image || null,
      via: 'Finnhub',
    }))
    .filter((n) => n.t >= sinceMs);
}

async function fromAlphaVantage(symbol, sinceMs) {
  if (!KEYS.alphavantage || !QUERY[symbol].av) return [];
  const q = QUERY[symbol].av;
  const params = new URLSearchParams({
    function: 'NEWS_SENTIMENT',
    time_from: avDate(sinceMs),
    sort: 'RELEVANCE',
    limit: '50',
    apikey: KEYS.alphavantage,
    ...q,
  });
  const data = await getJSON(`https://www.alphavantage.co/query?${params}`);
  if (!data.feed) throw new Error(data.Information || data.Note || 'Alpha Vantage sem feed');
  return data.feed.map((n) => {
    const p = n.time_published; // 20250110T143000
    const t = Date.UTC(+p.slice(0, 4), +p.slice(4, 6) - 1, +p.slice(6, 8), +p.slice(9, 11), +p.slice(11, 13));
    return {
      titulo: n.title,
      resumo: n.summary,
      fonte: n.source,
      url: n.url,
      t,
      sentimento: n.overall_sentiment_score,
      imagem: n.banner_image || null,
      via: 'Alpha Vantage',
    };
  });
}

async function fromGdelt(symbol, sinceMs) {
  // GDELT DOC API cobre aproximadamente os últimos 3 meses
  const params = new URLSearchParams({
    query: `${QUERY[symbol].gdelt} sourcelang:english`,
    mode: 'artlist',
    format: 'json',
    maxrecords: '75',
    sort: 'hybridrel',
    startdatetime: gdeltDate(sinceMs),
    enddatetime: gdeltDate(Date.now()),
  });
  const data = await getJSON(`https://api.gdeltproject.org/api/v2/doc/doc?${params}`);
  return (data.articles || []).map((a) => {
    const s = a.seendate; // 20250110T143000Z
    const t = Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), +s.slice(9, 11), +s.slice(11, 13));
    return { titulo: a.title, resumo: '', fonte: a.domain, url: a.url, t, imagem: a.socialimage || null, via: 'GDELT' };
  });
}

function demoItems(symbol) {
  const now = Date.now();
  const H = 3600e3;
  const b3 = SYMBOLS[symbol]?.classe?.startsWith('b3');
  const lista = b3
    ? [
        { titulo: 'EXEMPLO: Ibovespa sobe com alívio nos juros futuros e fluxo estrangeiro', fonte: 'exemplo', t: now - 2 * H },
        { titulo: 'EXEMPLO: Dólar recua ante o real após dado fiscal melhor que o esperado', fonte: 'exemplo', t: now - 28 * H },
        { titulo: 'EXEMPLO: Copom mantém Selic e sinaliza cautela com a inflação', fonte: 'exemplo', t: now - 4 * 24 * H },
        { titulo: 'EXEMPLO: Petrobras anuncia dividendos acima do esperado', fonte: 'exemplo', t: now - 18 * 24 * H },
        { titulo: 'EXEMPLO: Minério de ferro sobe com estímulo na China e Vale avança', fonte: 'exemplo', t: now - 80 * 24 * H },
        { titulo: 'EXEMPLO: Itaú tem lucro recorde no trimestre', fonte: 'exemplo', t: now - 210 * 24 * H },
      ]
    : [
        {
          titulo: 'EXEMPLO: Fed signals rate cuts could come later than expected as inflation stays sticky',
          fonte: 'exemplo',
          t: now - 2 * H,
        },
        { titulo: 'EXEMPLO: Gold climbs as geopolitical tension lifts safe-haven demand', fonte: 'exemplo', t: now - 30 * H },
        { titulo: 'EXEMPLO: Dollar weakens after cooler-than-expected CPI print', fonte: 'exemplo', t: now - 5 * 24 * H },
        { titulo: 'EXEMPLO: Bitcoin spot ETF inflows hit weekly record', fonte: 'exemplo', t: now - 20 * 24 * H },
        { titulo: 'EXEMPLO: Nvidia beats estimates with record revenue from AI chips', fonte: 'exemplo', t: now - 90 * 24 * H },
        { titulo: 'EXEMPLO: ECB cuts rates as eurozone growth slows', fonte: 'exemplo', t: now - 200 * 24 * H },
      ];
  return lista.map((n) => ({
    ...n,
    resumo:
      'Item ilustrativo: a fonte de notícias não respondeu. Configure as chaves de notícia ou verifique o acesso à internet do servidor.',
    url: null,
    imagem: null,
    via: 'exemplo',
    exemplo: true,
    symbol,
  }));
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
      record(`noticias:${name}`, true);
    } catch (e) {
      erros.push(`${name}: ${redact(e.message)}`);
      record(`noticias:${name}`, false, redact(e.message));
    }
  };
  if (QUERY[symbol].brapi) await tryP('brapi', fromBrapiNews);
  if (QUERY[symbol].google && items.length < 5) await tryP('Google Notícias', fromGoogleNews);
  if ((horizon === 'aovivo' || horizon === '7d') && items.length < 5) await tryP('Finnhub', fromFinnhub);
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
  const scored = items
    .map((n) => scoreNews(n, symbol))
    .sort((a, b) => b.impacto - a.impacto || b.t - a.t)
    .slice(0, 12);
  if (!exemplo) await attachImages(scored);
  for (const n of scored) n.imagem = safeImageUrl(n.imagem) || null;
  const data = { symbol, horizon, nome: h.nome, itens: scored, exemplo, erros, atualizado: Date.now() };
  if (!exemplo) cache.set(key, { at: Date.now(), data });
  return data;
}

// Completa a imagem dos primeiros itens sem imagem buscando a og:image da página (timeout curto, com cache).
// Links do Google Notícias são redirecionamentos do próprio Google: não adianta buscar a capa deles.
async function attachImages(items, max = 6) {
  const faltando = items.filter((n) => !n.imagem && n.url && !/^https?:\/\/news\.google\.com\//.test(n.url)).slice(0, max);
  await Promise.all(
    faltando.map(async (n) => {
      n.imagem = await fetchOgImage(n.url);
    }),
  );
}

export async function getAllNews(symbol) {
  const entries = await Promise.all(Object.keys(HORIZONS).map(async (k) => [k, await getNews(symbol, k)]));
  const byH = Object.fromEntries(entries);
  const termometro = consolidate(Object.fromEntries(entries.map(([k, v]) => [k, v.itens])));
  return { horizontes: byH, termometro };
}
