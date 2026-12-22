// Escritório: motor dos agentes (contas demo) e recebimento do relatório do EA do MT5.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.VERCEL = '1';
process.env.SIMULATED = '1';
process.env.STORE_FILE = join(mkdtempSync(join(tmpdir(), 'npt-esc-')), 'store.json');
process.env.ESCRITORIO_TOKEN = 'token-de-teste-com-mais-de-24-caracteres';

const A = await import('../public/js/escritorio/agentes.js');
const { validarRelatorio, mesclar, _setFetchEstado } = await import('../server/escritorio/api.js');
const { tokenServico } = await import('../server/acesso/auth.js');
const { default: handler } = await import('../api/index.js');

const contrato = { valorPorPontoPorLote: 100, loteMin: 0.01, passo: 0.01, unidade: 'lotes' };
const H = 300;
const t0 = Math.floor(Date.UTC(2026, 11, 22, 13, 0) / 1000); // 10h de Brasília
const vela = (i, o, h, l, c) => ({ t: t0 + i * H, o, h, l, c, v: 1 });
const analise = (over = {}) => ({
  pronto: true,
  confluencia: { score: 60, vies: 'comprador', fatores: [] },
  cenarios: [{ favorecido: true, lado: 'compra', entrada: 4100, stop: 4095, alvo: 4110, rr: 2, titulo: 'Compra no reteste' }],
  ...over,
});
const ctx = (extra = {}) => ({ contrato, agora: '10:30', hojeInicioMs: A.inicioDiaBrasilia(t0 * 1000), mercadoAberto: true, nowMs: (t0 + 3 * H) * 1000, ...extra });

test('andar padrão: um andar por plataforma, na moeda dela', () => {
  const mt5 = A.andarPadrao('mt5', 'USD');
  const b3 = A.andarPadrao('b3', 'BRL');
  assert.equal(mt5.length, 5);
  assert.ok(mt5.every((a) => a.conta.moeda === 'USD' && a.fonte === 'demo'));
  assert.ok(b3.every((a) => a.conta.moeda === 'BRL' && a.conta.saldoInicial === 50000));
  assert.equal(new Set(mt5.map((a) => a.id)).size, 5);
  assert.equal(mt5.find((a) => a.bancada === 'scalpers').cfg.riscoPct, 0.5, 'scalper arrisca menos');
});

test('agente entra no cenário favorecido, decide uma vez por vela e fecha no alvo', () => {
  const ag = A.createAgente({ numero: 7, nome: 'Teste', bancada: 'daytraders', symbol: 'XAU/USD', tf: 'M5' }, { plataforma: 'mt5', moeda: 'USD' });
  const snap = { candles: [vela(0, 4099, 4101, 4098, 4100), vela(1, 4100, 4101, 4099, 4100), vela(2, 4100, 4100.5, 4099.5, 4100)], analysis: analise() };
  const ev = A.stepAgente(ag, snap, ctx());
  assert.ok(ev.some((e) => e.tipo === 'entrada'));
  assert.equal(ag.conta.posicoes.length, 1);
  assert.equal(ag.conta.posicoes[0].origem, 'agente');
  // mesma vela fechada: não decide de novo
  A.stepAgente(ag, snap, ctx());
  assert.equal(ag.conta.posicoes.length + ag.conta.ordens.length, 1);
  // vela seguinte bate o alvo
  const snap2 = { candles: [...snap.candles.slice(0, 2), vela(2, 4100, 4111, 4099.5, 4109), vela(3, 4109, 4110, 4108, 4109)], analysis: analise({ cenarios: [] }) };
  const ev2 = A.stepAgente(ag, snap2, ctx({ nowMs: (t0 + 4 * H) * 1000 }));
  assert.ok(ev2.some((e) => e.tipo === 'fechada' && e.desfecho === 'alvo atingido'));
  const s = A.statsAgente(ag, { hojeInicioMs: A.inicioDiaBrasilia(t0 * 1000), semanaInicioMs: A.inicioSemanaBrasilia(t0 * 1000) });
  assert.ok(s.fechadoHoje > 0);
  assert.equal(s.lancamentosHoje, 1);
  assert.equal(s.status, 'descanso');
  assert.equal(s.curva.length, 2);
  assert.ok(ag.log.some((l) => /Alvo atingido/.test(l.texto)));
});

test('agente desligado não abre nada; força fraca fica de fora e registra o motivo', () => {
  const ag = A.createAgente({ numero: 1, bancada: 'holders', symbol: 'XAU/USD', tf: 'H4', ligado: false }, { plataforma: 'mt5', moeda: 'USD' });
  const snap = { candles: [vela(0, 4100, 4101, 4099, 4100), vela(1, 4100, 4101, 4099, 4100)], analysis: analise() };
  A.stepAgente(ag, snap, ctx());
  assert.equal(ag.conta.posicoes.length, 0);
  ag.ligado = true;
  A.stepAgente(ag, { ...snap, analysis: analise({ confluencia: { score: 20, vies: 'comprador', fatores: [] } }) }, ctx());
  assert.equal(ag.conta.posicoes.length, 0);
  assert.match(ag.ultimaDecisao.motivo, /abaixo do mínimo/);
});

test('totais do andar somam os agentes e a curva do dia começa em zero', () => {
  const ags = A.andarPadrao('cripto', 'USD');
  const hoje = A.inicioDiaBrasilia(t0 * 1000);
  ags[0].conta.historico.push({ fechada: t0 + 100, resultado: 50 });
  ags[1].conta.historico.push({ fechada: t0 + 50, resultado: -20 });
  ags[0].conta.saldo += 50;
  ags[1].conta.saldo -= 20;
  const st = A.statsAndar(ags, { hojeInicioMs: hoje, semanaInicioMs: A.inicioSemanaBrasilia(t0 * 1000) });
  assert.equal(st.fechadoHoje, 30);
  assert.equal(st.lancamentosHoje, 2);
  assert.deepEqual(st.curva.map((p) => p.v), [0, -20, 30]);
  assert.equal(st.ddMax, 20);
  assert.equal(st.menor, -20);
});

test('início do dia e da semana no horário de Brasília', () => {
  const ms = Date.UTC(2026, 11, 22, 2, 0); // 21/12 23h em Brasília (segunda)
  assert.equal(new Date(A.inicioDiaBrasilia(ms)).toISOString(), '2026-12-21T03:00:00.000Z');
  assert.equal(new Date(A.inicioSemanaBrasilia(ms)).toISOString(), '2026-12-21T03:00:00.000Z');
  assert.equal(A.horaBrasilia(ms), '23:00');
});

test('andar salvo volta igual e lixo volta ao padrão', () => {
  const ags = A.andarPadrao('b3', 'BRL');
  ags[0].nome = 'Meu robô';
  const de = A.carregarAndar(A.serializarAndar(ags), 'b3', 'BRL');
  assert.equal(de[0].nome, 'Meu robô');
  assert.equal(A.carregarAndar('{lixo', 'b3', 'BRL').length, 4);
});

test('relatório do MT5: valida, limpa e junta sem duplicar', () => {
  const rel = validarRelatorio({ login: 123456789, apelido: '<b>77 Hold</b>', bancada: 'x', moeda: 'BRL', tipoConta: 'real', saldo: 4499.78, equity: 4500, deals: [{ ticket: 1, t: t0, resultado: 10.123 }, { ticket: 0, t: t0 }] });
  assert.equal(rel.apelido, 'b77 Hold/b');
  assert.equal(rel.bancada, 'holders');
  assert.equal(rel.deals.length, 1);
  assert.equal(rel.deals[0].resultado, 10.12);
  const db = mesclar({ contas: {} }, rel, (t0 + 10) * 1000);
  mesclar(db, { ...rel, deals: [{ ticket: 1, t: t0, resultado: 10.12 }, { ticket: 2, t: t0 + 60, resultado: -3 }] }, (t0 + 20) * 1000);
  assert.equal(db.contas[123456789].deals.length, 2);
  const ag = A.agenteMt5(db.contas[123456789]);
  assert.equal(ag.fonte, 'mt5');
  const s = A.statsAgente(ag, { hojeInicioMs: A.inicioDiaBrasilia(t0 * 1000), semanaInicioMs: 0 });
  assert.equal(s.fechadoHoje, 7.12);
  assert.throws(() => validarRelatorio({ login: 'abc' }), /login/);
});

let server;
let base;
before(async () => {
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

test('API: relatório exige token e o escritório devolve a conta com login encurtado', async () => {
  const corpo = JSON.stringify({ login: 987654321, apelido: '77 Hold', tipoConta: 'demo', saldo: 1000, equity: 1001, posicoesAbertas: 1, deals: [{ ticket: 9, t: Math.floor(Date.now() / 1000) - 60, resultado: 12.5 }] });
  const sem = await fetch(`${base}/api/escritorio/relatorio`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-npt': '1' }, body: corpo });
  assert.equal(sem.status, 401);
  const errado = await fetch(`${base}/api/escritorio/relatorio`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-npt': '1', authorization: 'Bearer outro-token-qualquer-com-24-caracteres' }, body: corpo });
  assert.equal(errado.status, 401);
  const ok = await fetch(`${base}/api/escritorio/relatorio`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-npt': '1', authorization: `Bearer ${process.env.ESCRITORIO_TOKEN}` }, body: corpo });
  assert.equal(ok.status, 200);
  const g = await (await fetch(`${base}/api/escritorio`)).json();
  assert.equal(g.recebeRelatorios, true);
  assert.equal(g.contas.length, 1);
  assert.equal(g.contas[0].login, 4321, 'o login inteiro da conta não sai do servidor');
  assert.equal(g.contas[0].deals.length, 1);
});

test('página /escritorio existe e carrega o Three.js do próprio site', async () => {
  const { readFileSync } = await import('node:fs');
  const html = readFileSync(new URL('../public/escritorio.html', import.meta.url), 'utf8');
  assert.match(html, /\/js\/escritorio\/inicio\.js/);
  const cena = readFileSync(new URL('../public/js/escritorio/cena/pecas.js', import.meta.url), 'utf8');
  assert.match(cena, /vendor\/three\.module\.min\.js/);
  assert.doesNotMatch(cena, /https?:\/\/[^'"]*three/, 'sem CDN: a CSP só permite scripts do próprio site');
});

test('turno 24 h: token de serviço, fila de decisões do Head e estado lido do branch', async () => {
  const tk = process.env.ESCRITORIO_TOKEN;
  assert.equal(tokenServico({ headers: { authorization: `Bearer ${tk}` } }), true);
  assert.equal(tokenServico({ headers: { authorization: 'Bearer token-errado-com-mais-de-24-caracteres' } }), false);
  assert.equal(tokenServico({ headers: {} }), false);
  const post = (body) => fetch(`${base}/api/escritorio/head`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-npt': '1' }, body: JSON.stringify(body) });
  assert.equal((await post({ plat: 'mt5', ideia: '../etc', ok: true })).status, 400);
  assert.equal((await post({ tipo: 'autonomia', plat: 'mt5', valor: 'tudo' })).status, 400);
  assert.equal((await post({ plat: 'mt5', ideia: 'iabc1237', ok: true })).status, 200);
  assert.equal((await post({ plat: 'mt5', ideia: 'iabc1237', ok: false })).status, 200, 'a última decisão sobre a mesma ideia vale');
  assert.equal((await post({ tipo: 'autonomia', plat: 'mt5', valor: 'manual' })).status, 200);
  assert.equal((await post({ tipo: 'ligar', plat: 'mt5', alvo: 'area', area: 'cozinha', valor: false })).status, 400);
  assert.equal((await post({ tipo: 'ligar', plat: 'mt5', alvo: 'tudo', valor: 'sim' })).status, 400);
  assert.equal((await post({ tipo: 'ligar', plat: 'mt5', alvo: 'tudo', valor: false })).status, 200);
  assert.equal((await fetch(`${base}/api/escritorio/head`)).status, 401, 'só o turno lê a fila');
  const fila = await (await fetch(`${base}/api/escritorio/head`, { headers: { authorization: `Bearer ${tk}` } })).json();
  assert.equal(fila.decisoes.filter((d) => d.ideia === 'iabc1237').length, 1);
  assert.equal(fila.decisoes.find((d) => d.ideia === 'iabc1237').ok, false);
  assert.ok(fila.decisoes.some((d) => d.tipo === 'autonomia' && d.valor === 'manual'));
  assert.ok(fila.decisoes.some((d) => d.tipo === 'ligar' && d.alvo === 'tudo' && d.valor === false));

  _setFetchEstado(async () => ({ status: 404, ok: false }));
  const sem = await (await fetch(`${base}/api/escritorio/estado`)).json();
  assert.equal(sem.estado, null);
  assert.match(sem.motivo, /ainda não rodou/);
  _setFetchEstado(async () => ({ status: 200, ok: true, json: async () => ({ versao: 2, atualizado: Date.now() - 3 * 60e3, andares: {} }) }));
  const com = await (await fetch(`${base}/api/escritorio/estado`)).json();
  assert.equal(com.estado.versao, 2);
  assert.equal(com.idadeMin, 3);
});
