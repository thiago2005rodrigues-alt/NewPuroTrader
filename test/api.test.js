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
  const post = (p, b) => fetch(`${base}/api/${p}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then((r) => r.json());
  const r = await post('risk', { symbol: 'XAU/USD', saldo: 1000, riscoPct: 1, entrada: 4100, stop: 4095 });
  assert.equal(r.lotes, 0.02);
  const c = await post('chat', { pergunta: 'onde está o suporte?', symbol: 'EUR/USD', tf: 'H1' });
  assert.equal(c.via, 'regras');
});

test('ativo inválido e rota inexistente', async () => {
  assert.equal((await fetch(`${base}/api/snapshot?symbol=XXX`)).status, 400);
  assert.equal((await fetch(`${base}/api/naoexiste`)).status, 404);
});
