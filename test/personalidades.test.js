// Radar de personalidades: detecção nas notícias, estudo de evento com velas reais (mockadas aqui) e a rédea do Head.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.VERCEL = '1';
process.env.SIMULATED = '0';
process.env.STORE_FILE = join(mkdtempSync(join(tmpdir(), 'npt-pers-')), 'store.json');

const R = await import('../server/personalidades/registro.js');
const E = await import('../server/personalidades/estudo.js');

const DIA = 86400e3;
// BTC diário fictício: sobe 1% por dia, mas cai 3% por dia na semana depois de 12/05/2021
function velasFake(deMs, ateMs) {
  const out = [];
  let p = 40000;
  for (let t = Math.floor(deMs / DIA) * DIA; t <= ateMs; t += DIA) {
    const queda = t >= Date.UTC(2021, 4, 12) && t < Date.UTC(2021, 4, 19);
    const c = p * (queda ? 0.97 : 1.01);
    out.push([t, String(p), String(Math.max(p, c)), String(Math.min(p, c)), String(c), '1']);
    p = c;
  }
  return out;
}
E._setFetch(async (url) => {
  const u = new URL(url);
  if (!u.pathname.endsWith('/klines')) throw new Error('rota inesperada');
  return { ok: true, json: async () => velasFake(+u.searchParams.get('startTime'), +u.searchParams.get('endTime')) };
});

test('registro: acha as personalidades no texto sem confundir palavras', () => {
  const ids = (t) => R.citados(t).map((p) => p.id).sort();
  assert.deepEqual(ids('Elon Musk says bitcoin is dead'), ['musk']);
  assert.deepEqual(ids('Haddad e Galípolo falam sobre juros e o dólar'), ['galipolo', 'haddad']);
  assert.deepEqual(ids('Musket and trumpet sales rise'), []);
  assert.ok(R.PESSOAS.every((p) => p.id && p.nome && p.cargo && p.ativos.length));
});

test('falas curadas: datas válidas, direção alta ou baixa, pessoa cadastrada', () => {
  const falas = E.falasCuradas();
  assert.ok(falas.length >= 10);
  for (const f of falas) {
    assert.ok(R.pessoaPorId(f.pessoa), f.id);
    assert.ok(!Number.isNaN(Date.parse(f.data)), f.id);
    assert.ok(Object.values(f.ativos).every((d) => d === 'alta' || d === 'baixa'), f.id);
  }
});

test('estudo de evento usa as velas e mostra quando o mercado foi contra a fala', async () => {
  const e = await E.estudar('musk', 'BTC/USD');
  assert.equal(e.motivo, null);
  const maio = e.falas.find((f) => f.id === 'musk-2021-05-12');
  assert.ok(maio.reacao.d7 < 0, 'caiu na semana depois da fala negativa');
  assert.equal(maio.confirmou.d7, true);
  const fev = e.falas.find((f) => f.id === 'musk-2021-02-08');
  assert.ok(fev.reacao.d7 > 0);
  assert.equal(e.resumo.baixa.n, 2);
  assert.ok(e.resumo.alta.d7.n >= 2);
  const nada = await E.estudar('lagarde', 'BTC/USD');
  assert.match(nada.motivo, /Nenhuma fala/);
});

test('detecta a fala de hoje, mede a demanda e narra sem prometer nada', async () => {
  const itens = [
    { titulo: 'Elon Musk criticizes bitcoin energy use again', resumo: '', fonte: 'Reuters', url: 'https://ex.com/a', t: Date.now() - 3600e3 },
    { titulo: 'Gold climbs on safe haven demand', resumo: '', fonte: 'Reuters', url: 'https://ex.com/b', t: Date.now() },
  ];
  const al = E.detectarNasNoticias(itens, 'BTC/USD');
  assert.equal(al.length, 1);
  assert.equal(al[0].pessoa, 'musk');
  assert.match(al[0].id, /^[a-f0-9]{16}$/);
  const d = E.demanda([{ o: 1, c: 2, v: 30 }, { o: 2, c: 1, v: 10 }, { o: 1, c: 2, v: 0 }], 2);
  assert.equal(d.compraPct, 75);
  assert.equal(d.leitura, 'alta demanda de compra');
  const estudo = await E.estudar('musk', 'BTC/USD');
  const txt = E.narrar({ ...al[0], direcao: 'baixa' }, estudo, { vies: 'vendedor', forca: 55, demanda: d });
  assert.match(txt, /Elon Musk/);
  assert.match(txt, /histórico/);
  assert.match(txt, /não recomendação/);
});

let server;
let base;
before(async () => {
  const { default: handler } = await import('../api/index.js');
  server = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const m = u.pathname.match(/^\/api\/(.+)$/);
    if (m) req.url = `/api?__p=${encodeURIComponent(m[1])}&${u.searchParams}`;
    handler(req, res);
  });
  await new Promise((r) => server.listen(0, r));
  base = `http://localhost:${server.address().port}`;
});
after(() => server.close());

test('API: a rédea grava a decisão e a fala aprovada entra na memória do estudo', async () => {
  const post = (b) => fetch(`${base}/api/personalidades/decisao`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-npt': '1' }, body: JSON.stringify(b) });
  assert.equal((await post({ id: 'x', decisao: 'aprovado' })).status, 400);
  const id = 'abcdef0123456789';
  const r = await post({ id, decisao: 'aprovado', alerta: { pessoa: 'musk', symbol: 'BTC/USD', titulo: 'Musk volta a falar do bitcoin', direcao: 'baixa', t: Date.UTC(2021, 4, 13) } });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).decisao.decisao, 'aprovado');
  const e = await (await fetch(`${base}/api/personalidades/estudo?pessoa=musk&symbol=BTC/USD`)).json();
  assert.ok(e.falas.some((f) => f.id === `viva-${id}` && f.origem === 'aprovada pelo head'));
  await post({ id, decisao: 'rejeitado', alerta: { pessoa: 'musk', symbol: 'BTC/USD', titulo: 'x', direcao: 'baixa' } });
  const e2 = await (await fetch(`${base}/api/personalidades/estudo?pessoa=musk&symbol=BTC/USD`)).json();
  assert.ok(!e2.falas.some((f) => f.id === `viva-${id}`), 'reprovar tira a fala da memória');
  assert.equal((await fetch(`${base}/api/personalidades/estudo?pessoa=ninguem&symbol=BTC/USD`)).status, 404);
});
