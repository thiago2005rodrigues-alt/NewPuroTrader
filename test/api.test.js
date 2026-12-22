// Testa a função da Vercel (api/index.js) como a Vercel chamaria: um servidor HTTP repassando para o handler.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

process.env.VERCEL = '1';
process.env.SIMULATED = '1';
const { default: handler } = await import('../api/index.js');

let server;
let base;
before(async () => {
  // simula o rewrite do vercel.json: /api/:route -> /api?route=:route
  server = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const m = u.pathname.match(/^\/api\/([^/]+)$/);
    if (m) {
      u.searchParams.set('route', m[1]);
      req.url = `/api?${u.searchParams}`;
    }
    handler(req, res);
  });
  await new Promise((r) => server.listen(0, r));
  base = `http://localhost:${server.address().port}`;
});
after(() => server.close());

test('config informa modo polling na Vercel', async () => {
  const c = await (await fetch(`${base}/api/config`)).json();
  assert.equal(c.modo, 'polling');
  assert.equal(c.timeframes.length, 6);
});

test('snapshot traz velas, análise, narração e intervalo', async () => {
  const r = await fetch(`${base}/api/snapshot?symbol=XAU/USD&tf=M5`);
  const s = await r.json();
  assert.ok(s.candles.length > 400);
  assert.equal(s.analysis.pronto, true);
  assert.equal(s.status.simulado, true);
  assert.equal(r.headers.get('cache-control'), 'no-store', 'dado simulado não pode ficar em cache');
  assert.ok(s.narration[0].id && s.narration[0].tipo === 'resumo');
  assert.equal(s.pollMs, 30000);
});

test('notícias por horizonte e todas juntas', async () => {
  const one = await (await fetch(`${base}/api/news?symbol=BTC/USD&h=1a`)).json();
  assert.equal(one.horizon, '1a');
  const all = await (await fetch(`${base}/api/news?symbol=BTC/USD`)).json();
  assert.equal(Object.keys(all.horizontes).length, 5);
});

test('risco e chat via POST', async () => {
  const post = (p, b) => fetch(`${base}/api/${p}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-npt': '1' }, body: JSON.stringify(b) }).then((r) => r.json());
  const r = await post('risk', { symbol: 'XAU/USD', saldo: 1000, riscoPct: 1, entrada: 4100, stop: 4095 });
  assert.equal(r.lotes, 0.02);
  const c = await post('chat', { pergunta: 'onde está o suporte?', symbol: 'EUR/USD', tf: 'H1' });
  assert.equal(c.via, 'regras');
});

test('ativo inválido e rota inexistente', async () => {
  assert.equal((await fetch(`${base}/api/snapshot?symbol=XXX`)).status, 400);
  assert.equal((await fetch(`${base}/api/naoexiste`)).status, 404);
});

test('config traz as 4 plataformas e as sessões (incluindo B3)', async () => {
  const c = await (await fetch(`${base}/api/config`)).json();
  assert.deepEqual(c.plataformas.map((p) => p.id), ['mt5', 'b3', 'cripto', 'nasdaq']);
  assert.deepEqual(c.plataformas.map((p) => p.ativos.length), [5, 7, 5, 6]);
  assert.ok(c.sessoes.some((s) => s.id === 'b3acoes' && s.tz === 'America/Sao_Paulo'));
});

test('snapshot da B3 em modo simulado: selo de simulado, sem atraso falso e com aviso de referência no WIN', async () => {
  const r = await fetch(`${base}/api/snapshot?symbol=WIN&tf=M5`);
  const s = await r.json();
  assert.equal(s.status.simulado, true);
  assert.equal(s.status.atrasoMin, 0);
  assert.match(s.status.referencia, /Não é a cotação do contrato futuro WIN/);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  const p = await (await fetch(`${base}/api/snapshot?symbol=PETR4&tf=H1`)).json();
  assert.equal(p.status.referencia, null);
  assert.ok(p.candles.length > 400);
});

test('calculadora por plataforma via API', async () => {
  const post = (b) => fetch(`${base}/api/risk`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-npt': '1' }, body: JSON.stringify(b) }).then((r) => r.json());
  const win = await post({ platform: 'b3', symbol: 'WIN', saldo: 5000, riscoPct: 1, entrada: 130000, stop: 129800 });
  assert.equal(win.lotes, 1);
  assert.equal(win.moeda, 'BRL');
  const ibov = await post({ platform: 'b3', symbol: 'IBOV', saldo: 5000, riscoPct: 1, entrada: 130000, stop: 129800 });
  assert.match(ibov.erro, /WIN|BOVA11/);
});

test('notícias trazem o campo imagem em todos os itens', async () => {
  const d = await (await fetch(`${base}/api/news?symbol=PETR4&h=7d`)).json();
  assert.ok(d.itens.length > 0);
  for (const it of d.itens) {
    assert.ok('imagem' in it);
    assert.ok(it.imagem === null || /^https:\/\//.test(it.imagem));
  }
});

test('parecer avalia o plano do usuário e valida os níveis', async () => {
  const post = (b) => fetch(`${base}/api/parecer`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-npt': '1' }, body: JSON.stringify(b) });
  const snap = await (await fetch(`${base}/api/snapshot?symbol=XAU/USD&tf=M5`)).json();
  const p = snap.analysis.preco;
  const atr = snap.analysis.atr;
  const r = await post({ symbol: 'XAU/USD', tf: 'M5', lado: 'compra', entrada: p, stop: p - atr, alvo: p + atr * 2 });
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.ok(['Boa', 'Arriscada', 'Ruim'].includes(d.veredito));
  assert.ok(d.motivos.length >= 6);
  assert.equal(d.simulado, true);
  assert.equal(d.via, 'regras');
  assert.ok(d.motivos.some((m) => /simulados/.test(m.texto)));
  const ruim = await post({ symbol: 'XAU/USD', tf: 'M5', lado: 'compra', entrada: p, stop: p + 1, alvo: p + 2 });
  assert.equal(ruim.status, 400);
  assert.match((await ruim.json()).erro, /stop fica abaixo/);
  assert.equal((await post({ symbol: 'XXX', tf: 'M5', lado: 'compra' })).status, 400);
});

test('tts sem ElevenLabs configurada responde 503 com fallback para a voz do navegador', async () => {
  const salvo = process.env.ELEVENLABS_API_KEY;
  delete process.env.ELEVENLABS_API_KEY;
  const r = await fetch(`${base}/api/tts`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-npt': '1' }, body: JSON.stringify({ texto: 'Londres abriu.' }) });
  assert.equal(r.status, 503);
  const d = await r.json();
  assert.equal(d.fallback, true);
  assert.equal(d.motivo, 'sem-chave');
  if (salvo !== undefined) process.env.ELEVENLABS_API_KEY = salvo;
  const h = await (await fetch(`${base}/api/health`)).json();
  assert.equal(typeof h.vozPremium, 'boolean');
});

test('notícias e calendário respondem para todo ativo de todo mercado (ativo novo não fica sem notícia)', async () => {
  const c = await (await fetch(`${base}/api/config`)).json();
  for (const p of c.plataformas) for (const a of p.ativos) {
    const r = await fetch(`${base}/api/news?symbol=${encodeURIComponent(a.symbol)}&h=aovivo`);
    assert.equal(r.status, 200, `notícias de ${p.id}/${a.symbol}`);
    const k = await fetch(`${base}/api/calendario?symbol=${encodeURIComponent(a.symbol)}`);
    assert.equal(k.status, 200, `calendário de ${p.id}/${a.symbol}`);
  }
});
