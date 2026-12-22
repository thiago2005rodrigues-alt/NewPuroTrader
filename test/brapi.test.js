// Provedor brapi com fetch simulado: histórico, H4, erros, fallback, ajuste de futuros, notícias e vazamento de chave.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { b3, brapiHistory, brapiGet, futuresSettlement, futureCandidates, redact, _resetB3State, _brapiActive, brapiErrorMessage, isConcurrencyLimit, minIntervalSec } from '../server/feeds/b3.js';
import { buildSnapshot } from '../server/snapshot.js';
import { mapBrapiNews, getNews, _resetBrapiNews } from '../server/news/providers.js';
import { handleApi } from '../server/rotas/index.js';
import { fetchOgImage, pinnedLookup, _clearOgCache } from '../server/news/ogimage.js';
import { marketStatus, B3_HOLIDAYS, b3Holiday } from '../server/engine/sessions.js';

const TOKEN = 'tok_SECRETO_brapi_123';
const realFetch = globalThis.fetch;
let calls;
let logs;
const realLog = console.log;
const realWarn = console.warn;

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const bars = (n, step, t0 = 1767610800) => Array.from({ length: n }, (_, i) => ({ date: t0 + i * step, open: 38 + i * 0.01, high: 38.2 + i * 0.01, low: 37.9 + i * 0.01, close: 38.1 + i * 0.01, volume: 100 }));
const yahoo = (n = 300) => ({
  chart: { result: [{ meta: { exchangeDataDelayedBy: 15 }, timestamp: bars(n, 300).map((b) => b.date), indicators: { quote: [{ open: bars(n, 300).map((b) => b.open), high: bars(n, 300).map((b) => b.high), low: bars(n, 300).map((b) => b.low), close: bars(n, 300).map((b) => b.close), volume: bars(n, 300).map(() => 1) }] } }] },
});

// rotas simuladas: função (url, init) -> Response
function mockFetch(routes) {
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    calls.push({ url, headers: init.headers || {} });
    for (const [match, handler] of routes) if (url.includes(match)) return handler(url, init);
    throw new TypeError('fetch failed');
  };
}

beforeEach(() => {
  calls = [];
  logs = [];
  console.log = (...a) => logs.push(a.join(' '));
  console.warn = (...a) => logs.push(a.join(' '));
  _resetB3State({ fastRetry: true });
  _resetBrapiNews();
  _clearOgCache();
  process.env.BRAPI_TOKEN = TOKEN;
  delete process.env.BRAPI_PLANO;
  delete process.env.SIMULATED;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  console.log = realLog;
  console.warn = realWarn;
  delete process.env.BRAPI_TOKEN;
});

const noLeak = (...texts) => {
  for (const t of texts) assert.ok(!JSON.stringify(t).includes(TOKEN), `vazou a chave em: ${JSON.stringify(t).slice(0, 200)}`);
};

// ---------- histórico ----------
test('lê historicalDataPrice da brapi com Bearer no header e sem chave na URL', async () => {
  mockFetch([['brapi.dev/api/quote/PETR4', () => json({ results: [{ symbol: 'PETR4', historicalDataPrice: bars(200, 300) }] })]]);
  const c = await b3.history('PETR4', 'M5');
  assert.equal(c.length, 200);
  assert.equal(c[0].o, 38);
  const call = calls[0];
  assert.match(call.url, /\/api\/quote\/PETR4\?range=5d&interval=5m$/);
  assert.equal(call.headers.authorization, `Bearer ${TOKEN}`);
  assert.ok(!call.url.includes(TOKEN));
  assert.equal(b3.meta('PETR4').fonte, 'brapi.dev');
  assert.equal(b3.meta('PETR4').atrasoMin, 15);
});

test('H4 é montado agregando velas de 1h (brapi não tem 4h)', async () => {
  const t0 = 14400 * 400000; // início exato de um bloco de 4h
  mockFetch([['brapi.dev/api/quote/VALE3', () => json({ results: [{ historicalDataPrice: bars(8, 3600, t0) }] })]]);
  const c = await brapiHistory('VALE3', 'H4');
  assert.match(calls[0].url, /range=6mo&interval=1h/);
  assert.equal(c.length, 2);
  assert.equal(c[0].v, 400);
  assert.equal(c[1].t - c[0].t, 14400);
});

test('chamadas simultâneas e repetidas usam uma só requisição (cache e intervalo mínimo do plano)', async () => {
  mockFetch([['brapi.dev/api/quote/ITUB4', () => json({ results: [{ historicalDataPrice: bars(50, 60) }] })]]);
  await Promise.all([b3.history('ITUB4', 'M1'), b3.history('ITUB4', 'M1'), b3.history('ITUB4', 'M1')]);
  await b3.history('ITUB4', 'M1');
  assert.equal(calls.length, 1);
  assert.equal(minIntervalSec(), 60); // plano gratuito
  process.env.BRAPI_PLANO = 'pro';
  assert.equal(minIntervalSec(), 15);
});

// ---------- erros e fallback ----------
test('401 cai para o Yahoo e explica em português', async () => {
  mockFetch([
    ['brapi.dev', () => json({ error: true, message: 'Token inválido', code: 'UNAUTHORIZED' }, 401)],
    ['finance.yahoo.com', () => json(yahoo())],
  ]);
  const c = await b3.history('PETR4', 'M5');
  assert.ok(c.length > 100);
  const m = b3.meta('PETR4');
  assert.equal(m.provedor, 'yahoo');
  assert.match(m.aviso, /autenticação \(401\).*BRAPI_TOKEN/);
  assert.match(m.aviso, /Usando Yahoo Finance/);
});

test('429 de frequência pausa a brapi por 1 minuto: a chamada seguinte nem vai à brapi', async () => {
  mockFetch([
    ['brapi.dev', () => json({ error: true, message: 'Too many requests' }, 429)],
    ['finance.yahoo.com', () => json(yahoo())],
  ]);
  await b3.history('PETR4', 'M5');
  assert.match(b3.meta('PETR4').aviso, /limitou a frequência de consultas \(429\)\. Nova tentativa em 1 minuto/);
  assert.equal(b3.meta('PETR4').fonte, 'Yahoo Finance (reserva)');
  const antes = calls.filter((c) => c.url.includes('brapi.dev')).length;
  await b3.history('VALE3', 'M15');
  assert.equal(calls.filter((c) => c.url.includes('brapi.dev')).length, antes);
});

test('5xx na brapi e falha no Yahoo: snapshot cai no simulado com o motivo, sem vazar a chave', async () => {
  mockFetch([
    ['brapi.dev', () => json({ error: true, message: `erro interno com Bearer ${TOKEN}` }, 503)],
    ['finance.yahoo.com', () => new Response('x', { status: 500 })],
  ]);
  const s = await buildSnapshot('PETR4', 'M5');
  assert.equal(s.status.simulado, true);
  assert.equal(s.status.fonte, 'simulado');
  assert.match(s.status.motivoFallback, /fora do ar ou instável \(HTTP 503\)/);
  assert.match(s.status.motivoFallback, /Yahoo Finance respondeu HTTP 500/);
  noLeak(s, logs);
});

test('429 de cota do plano pausa por 5 minutos e tem mensagem própria', async () => {
  mockFetch([
    ['brapi.dev', () => json({ error: true, message: 'Você atingiu o limite mensal do seu plano' }, 429)],
    ['finance.yahoo.com', () => json(yahoo())],
  ]);
  await b3.history('PETR4', 'M5');
  assert.match(b3.meta('PETR4').aviso, /cota do plano esgotada \(429\)\. Pausada por 5 minutos/);
  await b3.history('VALE3', 'M15');
  assert.match(b3.meta('VALE3').aviso, /pausada por 5 minutos: a cota do plano acabou/);
});

test('mensagens de erro de 401, 403, 429 e 5xx', () => {
  assert.match(brapiErrorMessage(401, {}), /401/);
  assert.match(brapiErrorMessage(403, {}), /plano da chave/);
  assert.match(brapiErrorMessage(429, {}), /frequência/);
  assert.match(brapiErrorMessage(429, { message: "Quota exceeded for your plan" }), /cota do plano/);
  assert.match(brapiErrorMessage(502, {}), /HTTP 502/);
  assert.ok(!brapiErrorMessage(401, { message: `chave ${TOKEN} recusada` }).includes(TOKEN));
});

test('sem BRAPI_TOKEN: brapi só para os 4 tickers liberados (sem header), o resto vai direto ao Yahoo', async () => {
  delete process.env.BRAPI_TOKEN;
  mockFetch([
    ['brapi.dev/api/quote/PETR4', () => json({ results: [{ historicalDataPrice: bars(80, 300) }] })],
    ['finance.yahoo.com', () => json(yahoo())],
  ]);
  await b3.history('PETR4', 'M5');
  assert.equal(calls[0].headers.authorization, undefined);
  assert.equal(b3.meta('PETR4').provedor, 'brapi');
  calls = [];
  await b3.history('IBOV', 'M5');
  assert.ok(calls.every((c) => !c.url.includes('brapi.dev')));
  assert.equal(b3.meta('IBOV').provedor, 'yahoo');
  assert.equal(b3.meta('IBOV').aviso, null);
});

test('WDO não existe na cotação da brapi e vai ao Yahoo como referência (USDBRL=X × 1000)', async () => {
  mockFetch([['finance.yahoo.com', (url) => (assert.match(url, /USDBRL%3DX/), json({ chart: { result: [{ meta: {}, timestamp: [1, 2], indicators: { quote: [{ open: [5.4, 5.41], high: [5.42, 5.43], low: [5.39, 5.4], close: [5.41, 5.42], volume: [0, 0] }] } }] } }))]]);
  const c = await b3.history('WDO', 'M5');
  assert.ok(calls.every((x) => !x.url.includes('brapi.dev/api/quote')));
  assert.equal(Math.round(c[1].c), 5420);
  assert.equal(b3.meta('WDO').atrasoMin, 0);
});

// ---------- ajuste dos futuros ----------
test('candidatos ao contrato vigente de WIN (meses pares) e WDO (todo mês)', () => {
  assert.deepEqual(futureCandidates('WIN', new Date('2026-01-10T12:00:00Z')), ['WING26', 'WINJ26', 'WINM26']);
  assert.deepEqual(futureCandidates('WIN', new Date('2026-12-20T12:00:00Z')), ['WINZ26', 'WING27', 'WINJ27']);
  assert.deepEqual(futureCandidates('WDO', new Date('2026-12-20T12:00:00Z')), ['WDOZ26', 'WDOF27', 'WDOG27']);
});

test('ajuste do último pregão: escolhe o contrato não vencido de maior volume', async () => {
  mockFetch([['/api/v2/futures/quote', (url) => {
    assert.match(url, /symbols=WINZ26%2CWING27%2CWINJ27/);
    return json({ quotes: [
      { symbol: 'WINZ26', settlement: 130000, volume: 999999, expirationDate: '2026-12-16', date: 1 },
      { symbol: 'WING27', settlement: 131250, volume: 500000, expirationDate: '2027-02-17', date: 2 },
      { symbol: 'WINJ27', settlement: 132600, volume: 10, expirationDate: '2027-04-14', date: 2 },
    ] });
  }]]);
  const a = await futuresSettlement('WIN', new Date('2026-12-20T12:00:00Z'));
  assert.deepEqual([a.contrato, a.ajuste], ['WING27', 131250]);
  assert.equal(await futuresSettlement('PETR4'), null);
});

// ---------- notícias da brapi ----------
const story = (over = {}) => ({
  id: '1', title: 'Petrobras aprova dividendos extraordinários', summary: 'Conselho aprovou pagamento acima do esperado.', description: null,
  publishedAt: new Date(Date.now() - 3600e3).toISOString(), url: 'https://brapi.dev/noticias/petrobras-dividendos',
  image: { smallUrl: 'https://cdn.brapi.dev/img/petro-800.webp', url: 'https://cdn.brapi.dev/img/petro-1600.webp', alt: '', width: 800, height: 450 },
  importance: 4, sentiment: { label: 'positive', score: 0.7 }, sources: [{ name: 'Valor', url: 'https://valor.globo.com/x', title: 't', publishedAt: '' }],
  assets: [{ ticker: 'PETR4', tickers: ['PETR3', 'PETR4'], sentiment: 'positive', reason: 'Dividendo maior aumenta o retorno ao acionista.', relevance: 'primary', type: 'stock', name: 'Petrobras' }],
  ...over,
});

test('mapeia NewsStory: imagem smallUrl, fonte, sentimento do ativo e importância', () => {
  const [n] = mapBrapiNews({ results: [story()] }, { ativos: ['PETR4'] });
  assert.equal(n.imagem, 'https://cdn.brapi.dev/img/petro-800.webp');
  assert.equal(n.fonte, 'Valor');
  assert.equal(n.url, 'https://valor.globo.com/x');
  assert.equal(n.sentimento, 0.8);
  assert.equal(n.importancia, 4);
  assert.equal(n.relevanteFonte, true);
  const [semImg] = mapBrapiNews({ results: [story({ image: null, sources: [] })] }, { ativos: ['VALE3'] });
  assert.equal(semImg.imagem, null);
  assert.equal(semImg.url, 'https://brapi.dev/noticias/petrobras-dividendos');
  assert.equal(semImg.sentimento, undefined);
});

test('notícias da B3 vêm primeiro da brapi, com imagem para o carrossel', async () => {
  mockFetch([['brapi.dev/api/v2/news', (url) => (assert.match(url, /tickers=PETR4/), json({ results: [story(), story({ id: '2', title: 'Petrobras eleva produção no pré-sal', image: null }), ...[3, 4, 5].map((i) => story({ id: String(i), title: `Petrobras notícia ${i}` }))], nextCursor: null }))]]);
  const d = await getNews('PETR4', '7d');
  assert.equal(d.exemplo, false);
  assert.equal(d.itens[0].via, 'brapi');
  assert.equal(d.itens.find((i) => i.titulo.startsWith('Petrobras aprova')).imagem, 'https://cdn.brapi.dev/img/petro-800.webp');
  assert.equal(d.itens.find((i) => i.titulo.startsWith('Petrobras aprova')).direcao, 'alta');
  assert.ok(calls.every((c) => !c.url.includes('news.google.com')), 'com 5+ itens não precisa do Google');
});

// ---------- a chave não vaza ----------
test('/api/config só diz se a brapi está configurada', async () => {
  let body = '';
  const res = { statusCode: 0, setHeader() {}, end(b) { body = b; } };
  await handleApi('config', { method: 'GET' }, res, new URL('http://x/api/config'));
  noLeak(body);
  assert.equal(JSON.parse(body).chaves.brapi, true);
  delete process.env.BRAPI_TOKEN;
  await handleApi('config', { method: 'GET' }, res, new URL('http://x/api/config'));
  assert.equal(JSON.parse(body).chaves.brapi, false);
});

test('redact tira a chave de qualquer texto', () => {
  assert.equal(redact(`falhou Bearer ${TOKEN} em https://brapi.dev/api/quote/X?token=${TOKEN}`).includes(TOKEN), false);
  assert.equal(redact('https://api.twelvedata.com/price?apikey=abc123'), 'https://api.twelvedata.com/price?apikey=***');
});

test('nenhum arquivo do projeto contém chave da brapi', async () => {
  const { readdir, readFile } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const walk = async (d) => (await readdir(d, { withFileTypes: true })).flatMap((e) => (e.name === 'node_modules' || e.name === '.git' || e.name === '.env' ? [] : [e]))
    .reduce(async (acc, e) => [...(await acc), ...(e.isDirectory() ? await walk(join(d, e.name)) : [join(d, e.name)])], Promise.resolve([]));
  const files = (await walk(new URL('..', import.meta.url).pathname)).filter((f) => /\.(js|json|md|html|css|example)$/.test(f));
  for (const f of files) {
    const s = await readFile(f, 'utf8');
    assert.ok(!/BRAPI_TOKEN\s*=\s*['"]?[A-Za-z0-9_-]{12,}/.test(s), `possível chave em ${f}`);
  }
});

// ---------- og:image sem DNS rebinding ----------
test('og:image: resolve o DNS uma vez por salto e conecta no IP validado', async () => {
  let resolves = 0;
  const resolve = async (host) => (resolves++, host === 'noticia.com.br' ? [{ address: '200.10.20.30' }] : [{ address: '10.0.0.9' }]);
  let usedLookup;
  const request = (u, opts, onRes) => {
    usedLookup = opts.lookup;
    const { PassThrough } = require_stream();
    const res = new PassThrough();
    res.statusCode = 200;
    res.headers = { 'content-type': 'text/html' };
    setImmediate(() => {
      onRes(res);
      res.end('<head><meta property="og:image" content="https://img.noticia.com.br/a.jpg"></head>');
    });
    return { on() {}, end() {}, destroy() {} };
  };
  const img = await fetchOgImage('https://noticia.com.br/x', { resolve, request });
  assert.equal(img, 'https://img.noticia.com.br/a.jpg');
  assert.equal(resolves, 1);
  // o lookup usado na conexão ignora o DNS e devolve o IP já validado, mesmo que o DNS "mude"
  await new Promise((ok) => usedLookup('noticia.com.br', {}, (err, addr) => (assert.equal(addr, '200.10.20.30'), ok())));
  await new Promise((ok) => usedLookup('noticia.com.br', { all: true }, (err, list) => (assert.equal(list[0].address, '200.10.20.30'), ok())));
});

test('og:image: redirecionamento para host interno é bloqueado', async () => {
  const resolve = async (host) => (host === 'publico.com' ? [{ address: '200.1.1.1' }] : [{ address: '169.254.169.254' }]);
  let n = 0;
  const request = (u, opts, onRes) => {
    n++;
    const { PassThrough } = require_stream();
    const res = new PassThrough();
    res.statusCode = 302;
    res.headers = { location: 'http://metadados.interno/latest' };
    setImmediate(() => (onRes(res), res.end()));
    return { on() {}, end() {}, destroy() {} };
  };
  assert.equal(await fetchOgImage('https://publico.com/a', { resolve, request }), null);
  assert.equal(n, 1, 'não chega a conectar no host interno');
});

test('pinnedLookup aceita as duas formas de chamada do Node', async () => {
  const l = pinnedLookup('8.8.8.8', 4);
  await new Promise((ok) => l('x', (e, a, f) => (assert.deepEqual([a, f], ['8.8.8.8', 4]), ok())));
});

// ---------- feriados da B3 ----------
test('feriados de 2026 e 2027 fecham o pregão', () => {
  assert.equal(marketStatus('b3acao', new Date('2026-02-16T15:00:00Z')).aberto, false); // Carnaval
  assert.equal(marketStatus('b3futuro', new Date('2026-04-03T15:00:00Z')).aberto, false); // Sexta-feira Santa
  assert.equal(marketStatus('b3acao', new Date('2027-05-27T15:00:00Z')).aberto, false); // Corpus Christi
  assert.equal(marketStatus('b3acao', new Date('2026-11-20T15:00:00Z')).feriado, 'Dia Nacional de Zumbi e da Consciência Negra');
  assert.equal(marketStatus('b3acao', new Date('2026-02-18T15:00:00Z')).aberto, true); // Cinzas abre (à tarde)
  assert.equal(marketStatus('fx', new Date('2026-04-21T15:00:00Z')).aberto, true); // feriado da B3 não fecha o câmbio global
  assert.equal(b3Holiday(new Date('2026-12-31T23:30:00Z')), 'Último dia do ano (sem pregão)'); // 20h30 em Brasília
  assert.ok(Object.keys(B3_HOLIDAYS).every((d) => /^202[67]-/.test(d)));
});

import * as stream from 'node:stream';
function require_stream() {
  return stream;
}

// ---------- limite de requisições simultâneas (plano gratuito: uma por vez) ----------
const busy = () => json({ error: true, message: 'Limite de requisições simultâneas atingido. Aguarde uma requisição terminar.' }, 429);

test('429 de "requisições simultâneas" é reconhecido e não é tratado como cota estourada', () => {
  assert.equal(isConcurrencyLimit(429, { message: 'Limite de requisições simultâneas atingido. Aguarde uma requisição terminar.' }), true);
  assert.equal(isConcurrencyLimit(429, { message: 'Too many requests' }), false);
  assert.equal(isConcurrencyLimit(503, { message: 'simultâneas' }), false);
});

test('nunca há mais de uma requisição à brapi em andamento no mesmo servidor', async () => {
  let max = 0;
  globalThis.fetch = async (url) => {
    calls.push({ url: String(url), headers: {} });
    max = Math.max(max, _brapiActive());
    await new Promise((r) => setTimeout(r, 15));
    return json({ results: [{ historicalDataPrice: bars(60, 300) }] });
  };
  await Promise.all([brapiGet('/api/quote/PETR4', { range: '5d' }), brapiGet('/api/quote/VALE3', { range: '5d' }), brapiGet('/api/v2/news', { tickers: 'ITUB4' })]);
  assert.equal(calls.length, 3);
  assert.equal(max, 1);
});

test('ocupada uma vez: espera, tenta de novo e usa a brapi, sem pausar', async () => {
  let n = 0;
  mockFetch([['brapi.dev/api/quote/PETR4', () => (++n === 1 ? busy() : json({ results: [{ historicalDataPrice: bars(80, 300) }] }))]]);
  await b3.history('PETR4', 'M5');
  assert.equal(n, 2);
  assert.equal(b3.meta('PETR4').provedor, 'brapi');
  // a brapi não ficou pausada: outro ativo ainda consulta a brapi
  mockFetch([['brapi.dev/api/quote/VALE3', () => json({ results: [{ historicalDataPrice: bars(80, 300) }] })]]);
  await b3.history('VALE3', 'M5');
  assert.equal(b3.meta('VALE3').provedor, 'brapi');
});

test('ocupada em todas as tentativas: cai no Yahoo com mensagem clara e sem pausa de 5 minutos', async () => {
  mockFetch([['brapi.dev', busy], ['finance.yahoo.com', () => json(yahoo())]]);
  await b3.history('PETR4', 'M5');
  const m = b3.meta('PETR4');
  assert.equal(m.provedor, 'yahoo');
  assert.match(m.aviso, /ocupada com outra consulta/);
  assert.doesNotMatch(m.aviso, /5 minutos/);
  assert.equal(calls.filter((c) => c.url.includes('brapi.dev')).length, 3); // 1 + 2 novas tentativas
});

test('os 5 horizontes de notícia usam uma única consulta à brapi', async () => {
  mockFetch([['brapi.dev/api/v2/news', () => json({ results: [story(), ...[2, 3, 4, 5, 6].map((i) => story({ id: String(i), title: `Petrobras notícia ${i}` }))] })]]);
  for (const h of ['aovivo', '7d', '1m', '6m', '1a']) await getNews('PETR4', h);
  assert.equal(calls.filter((c) => c.url.includes('brapi.dev/api/v2/news')).length, 1);
});

test('cotação dos chips da B3: uma chamada só com vários tickers e cache de 60 s', async () => {
  const { b3Quotes } = await import('../server/feeds/b3.js');
  mockFetch([
    ['brapi.dev/api/quote/', () => json({ results: [
      { symbol: 'PETR4', regularMarketPrice: 38.5, regularMarketChangePercent: 1.2 },
      { symbol: '^BVSP', regularMarketPrice: 130000, regularMarketChangePercent: -0.4 },
      { symbol: 'VALE3', regularMarketPrice: 60, regularMarketChangePercent: 0 },
    ] })],
  ]);
  const q = await b3Quotes();
  const chamadas = calls.filter((c) => c.url.includes('brapi.dev/api/quote/'));
  assert.equal(chamadas.length, 1);
  assert.match(chamadas[0].url, /quote\/[^?]*PETR4,[^?]*VALE3/);
  assert.equal(q.itens.PETR4.preco, 38.5);
  assert.equal(q.itens.IBOV.preco, 130000);
  assert.equal(q.itens.WIN.preco, 130000);
  assert.equal(q.itens.WIN.referencia, true);
  await b3Quotes();
  assert.equal(calls.filter((c) => c.url.includes('brapi.dev/api/quote/')).length, 1, 'segunda chamada vem do cache');
});
