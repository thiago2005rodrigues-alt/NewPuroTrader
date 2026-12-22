// Fase 3: conta demo, bot e cérebro (lógica pura) e sincronização dos dados do usuário.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAccount, sizeByRisk, openPosition, placeOrder, cancelOrder, closePosition, partialClose, breakeven, processCandles, processLive, openResult, metrics, resultadoDoDia, toCSV, pickNewer, equity } from '../public/js/conta/demo.js';
import { decide, normalizeBot } from '../public/js/conta/bot.js';
import { createBrain, contextOf, record, trackScenario, advanceVirtual, stats, suggestions } from '../public/js/conta/cerebro.js';
import { PLATFORMS } from '../server/platforms.js';
import { jsonStore } from '../server/store/json.js';
import { setStore } from '../server/store/index.js';
import { _resetRate } from '../server/acesso/security.js';
import { _clearConfigCache } from '../server/acesso/adminconfig.js';
import { _clearUserCache } from '../server/acesso/auth.js';

const XAU = PLATFORMS.mt5.contratos['XAU/USD'];
const WIN = PLATFORMS.b3.contratos.WIN;
const PETR = PLATFORMS.b3.contratos.PETR4;
const c = (t, o, h, l, cl) => ({ t, o, h, l, c: cl, v: 1 });

// ---------- tamanho e abertura ----------
test('saldo inicial padrão: US$ 10.000 e R$ 50.000 na B3', () => {
  assert.equal(createAccount({ moeda: 'USD' }).saldo, 10000);
  assert.equal(createAccount({ moeda: 'BRL' }).saldo, 50000);
});

test('lote pelo risco usa o contrato da plataforma', () => {
  assert.equal(sizeByRisk({ saldo: 10000, riscoPct: 1, entrada: 4100, stop: 4095, contrato: XAU }), 0.2); // 100 / (5 × 100)
  assert.equal(sizeByRisk({ saldo: 50000, riscoPct: 1, entrada: 130000, stop: 129800, contrato: WIN }), 12); // 500 / (200 × 0,2)
  assert.equal(sizeByRisk({ saldo: 50000, riscoPct: 1, entrada: 38, stop: 37, contrato: PETR }), 500);
  assert.throws(() => sizeByRisk({ saldo: 100, riscoPct: 1, entrada: 4100, stop: 4000, contrato: XAU }), /largo demais/);
  assert.throws(() => sizeByRisk({ saldo: 100, riscoPct: 1, entrada: 1, stop: 0.5, contrato: null }), /não é negociável/);
});

test('níveis inválidos e operação sem stop são recusados', () => {
  const a = createAccount();
  assert.throws(() => openPosition(a, { symbol: 'XAU/USD', lado: 'compra', lotes: 0.1, preco: 4100, stop: 4110, t: 1, contrato: XAU }), /abaixo/);
  assert.throws(() => openPosition(a, { symbol: 'XAU/USD', lado: 'venda', lotes: 0.1, preco: 4100, stop: 4110, alvo: 4120, t: 1, contrato: XAU }), /alvo fica abaixo/);
  assert.throws(() => openPosition(a, { symbol: 'XAU/USD', lado: 'compra', lotes: 0.1, preco: 4100, stop: null, t: 1, contrato: XAU }), /precisa de stop/);
});

// ---------- fechamento por stop, alvo e velas perdidas ----------
test('alvo atingido fecha com lucro, em R, e entra na curva', () => {
  const a = createAccount();
  openPosition(a, { symbol: 'XAU/USD', lado: 'compra', lotes: 0.2, preco: 4100, stop: 4095, alvo: 4110, t: 100, contrato: XAU });
  const ev = processCandles(a, 'XAU/USD', [c(200, 4100, 4104, 4098, 4103), c(300, 4103, 4111, 4102, 4109)]);
  assert.equal(ev.length, 1);
  assert.equal(a.saldo, 10200);
  assert.equal(a.historico[0].desfecho, 'alvo atingido');
  assert.equal(a.historico[0].r, 2);
  assert.equal(a.curva.at(-1).saldo, 10200);
});

test('stop e alvo na mesma vela contam como stop (conservador); gap passa do stop e executa na abertura', () => {
  const a = createAccount();
  openPosition(a, { symbol: 'XAU/USD', lado: 'compra', lotes: 0.1, preco: 4100, stop: 4095, alvo: 4110, t: 100, contrato: XAU });
  processCandles(a, 'XAU/USD', [c(200, 4100, 4112, 4094, 4105)]);
  assert.equal(a.historico[0].motivo, 'stop');
  assert.equal(a.saldo, 9950);
  const b = createAccount();
  openPosition(b, { symbol: 'XAU/USD', lado: 'venda', lotes: 0.1, preco: 4100, stop: 4105, alvo: 4090, t: 100, contrato: XAU });
  processCandles(b, 'XAU/USD', [c(200, 4112, 4115, 4108, 4110)]); // abriu acima do stop
  assert.equal(b.historico[0].resultado, -120);
});

test('velas perdidas com a aba fechada são processadas na volta, e cada vela só uma vez', () => {
  const a = createAccount();
  openPosition(a, { symbol: 'XAU/USD', lado: 'compra', lotes: 0.1, preco: 4100, stop: 4090, alvo: 4120, t: 1000, contrato: XAU });
  const velas = [c(900, 4100, 4130, 4080, 4100), c(1300, 4100, 4105, 4098, 4101), c(1600, 4101, 4121, 4100, 4120)];
  processCandles(a, 'XAU/USD', velas);
  assert.equal(a.historico[0].motivo, 'alvo', 'a vela anterior à entrada foi ignorada');
  assert.equal(processCandles(a, 'XAU/USD', velas).length, 0);
});

test('ordens limite e stop executam, expiram e podem ser canceladas', () => {
  const a = createAccount();
  placeOrder(a, { symbol: 'XAU/USD', lado: 'compra', tipo: 'limite', preco: 4095, lotes: 0.1, stop: 4090, alvo: 4110, t: 100, contrato: XAU, validadeVelas: 2 });
  placeOrder(a, { symbol: 'XAU/USD', lado: 'venda', tipo: 'stop', preco: 4080, lotes: 0.1, stop: 4090, t: 100, contrato: XAU });
  processCandles(a, 'XAU/USD', [c(200, 4100, 4102, 4094, 4096)]);
  assert.equal(a.posicoes.length, 1);
  assert.equal(a.posicoes[0].entrada, 4095);
  assert.equal(a.ordens.length, 1);
  cancelOrder(a, a.ordens[0].id);
  assert.equal(a.ordens.length, 0);
  const b = createAccount();
  placeOrder(b, { symbol: 'XAU/USD', lado: 'compra', tipo: 'limite', preco: 4000, lotes: 0.1, stop: 3990, t: 100, contrato: XAU, validadeVelas: 2 });
  const ev = processCandles(b, 'XAU/USD', [c(200, 4100, 4102, 4094, 4096), c(300, 4096, 4099, 4090, 4091)]);
  assert.equal(ev.at(-1).tipo, 'expirada');
});

test('zero a zero, parcial e fechamento manual', () => {
  const a = createAccount();
  const p = openPosition(a, { symbol: 'XAU/USD', lado: 'compra', lotes: 0.2, preco: 4100, stop: 4095, alvo: 4120, t: 100, contrato: XAU });
  partialClose(a, p.id, 0.5, 4110, 150);
  assert.equal(p.lotes, 0.1);
  assert.equal(a.saldo, 10100);
  breakeven(a, p.id);
  processCandles(a, 'XAU/USD', [c(200, 4110, 4111, 4099, 4100)]);
  assert.equal(a.historico[0].desfecho, 'zero a zero');
  assert.equal(a.historico[0].resultado, 100);
  const q = openPosition(a, { symbol: 'XAU/USD', lado: 'venda', lotes: 0.1, preco: 4100, stop: 4110, t: 300, contrato: XAU });
  assert.equal(openResult(q, 4095).aberto, 50);
  assert.equal(equity(a, { 'XAU/USD': 4095 }), a.saldo + 50);
  closePosition(a, q.id, 4095, 400);
  assert.equal(a.historico.at(-1).desfecho, 'fechada manualmente');
});

test('custos simulados: comissão por lado e escorregamento', () => {
  const a = createAccount({ custos: { comissaoPorLote: 3, slippagePontos: 0.2 } });
  const p = openPosition(a, { symbol: 'XAU/USD', lado: 'compra', lotes: 1, preco: 4100, stop: 4095, alvo: 4110, t: 100, contrato: XAU });
  assert.equal(p.entrada, 4100.2);
  processCandles(a, 'XAU/USD', [c(200, 4105, 4111, 4104, 4110)]);
  // saída 4110 − 0,2 = 4109,8 → (4109,8 − 4100,2) × 100 = 960 − 3 − 3 = 954
  assert.equal(a.historico[0].resultado, 954);
});

test('preço ao vivo fecha no stop sem marcar a vela', () => {
  const a = createAccount();
  openPosition(a, { symbol: 'XAU/USD', lado: 'compra', lotes: 0.1, preco: 4100, stop: 4095, t: 100, contrato: XAU });
  processLive(a, 'XAU/USD', c(200, 4100, 4101, 4094.5, 4095));
  assert.equal(a.historico[0].motivo, 'stop');
});

test('métricas: acerto, expectativa, fator de lucro, rebaixamento e sequências', () => {
  const a = createAccount();
  const run = (alvo, t) => {
    openPosition(a, { symbol: 'XAU/USD', lado: 'compra', lotes: 0.1, preco: 4100, stop: 4090, alvo: 4120, t, contrato: XAU });
    processCandles(a, 'XAU/USD', [alvo ? c(t + 1, 4100, 4121, 4099, 4120) : c(t + 1, 4100, 4101, 4089, 4090)]);
  };
  run(true, 10);
  run(false, 20);
  run(false, 30);
  run(true, 40);
  const m = metrics(a);
  assert.equal(m.operacoes, 4);
  assert.equal(m.acerto, 0.5);
  assert.equal(m.expectativa, 50); // (200 + 200 − 100 − 100) / 4
  assert.equal(m.fatorLucro, 2);
  assert.equal(m.maiorSequenciaPerdas, 2);
  assert.ok(m.maiorRebaixamento > 0);
  assert.equal(resultadoDoDia(a, 0), 200);
  const csv = toCSV(a).split('\n');
  assert.equal(csv.length, 5);
  assert.match(csv[0], /^id,ativo,lado/);
});

test('sincronização: vale a cópia mais recente', () => {
  assert.equal(pickNewer({ atualizado: 2 }, { atualizado: 1 }).atualizado, 2);
  assert.equal(pickNewer({ atualizado: 1 }, { atualizado: 3 }).atualizado, 3);
  assert.equal(pickNewer(null, { atualizado: 3 }).atualizado, 3);
});

// ---------- bot ----------
const analise = (over = {}) => ({
  pronto: true,
  confluencia: { score: 50, vies: 'comprador', fatores: [] },
  cenarios: [{ lado: 'compra', titulo: 'Compra no reteste', entrada: 4100, stop: 4095, alvo: 4110, rr: 2, favorecido: true }, { lado: 'aguardar', favorecido: false }],
  ...over,
});
const base = { cfg: {}, symbol: 'XAU/USD', agora: '10:00', hojeInicioMs: 0 };

test('bot entra só no cenário favorecido e explica quando não entra', () => {
  assert.equal(decide({ ...base, analysis: analise(), conta: createAccount() }).entrar, true);
  const casos = [
    [{ analysis: analise({ confluencia: { score: 20, vies: 'comprador', fatores: [] } }) }, /Força do sinal 20/],
    [{ analysis: analise({ cenarios: [{ lado: 'compra', favorecido: true, bloqueado: { texto: 'x' }, rr: 2 }, { lado: 'aguardar', favorecido: false }] }) }, /bloqueado/],
    [{ analysis: analise(), agora: '20:00' }, /Fora do horário/],
    [{ analysis: analise(), mercadoAberto: false }, /Mercado fechado/],
    [{ analysis: analise({ cenarios: [{ lado: 'compra', favorecido: true, rr: 1.2, entrada: 1, stop: 0.5 }] }) }, /Alvo de 1,2 vez o risco/],
    [{ analysis: analise(), cfg: { soRegrasAtivas: true } }, /regra de estudo ativa/],
  ];
  for (const [over, re] of casos) {
    const r = decide({ ...base, conta: createAccount(), ...over });
    assert.equal(r.entrar, false);
    assert.match(r.motivo, re);
  }
});

test('bot pausa após perdas seguidas, perda diária e limite de posições', () => {
  const a = createAccount();
  for (let i = 0; i < 3; i++) {
    openPosition(a, { symbol: 'EUR/USD', lado: 'compra', lotes: 0.01, preco: 1.1, stop: 1.09, t: i * 10, contrato: PLATFORMS.mt5.contratos['EUR/USD'] });
    processCandles(a, 'EUR/USD', [c(i * 10 + 1, 1.1, 1.1, 1.08, 1.09)]);
  }
  assert.match(decide({ ...base, analysis: analise(), conta: a }).motivo, /3 perdas seguidas/);
  assert.match(decide({ ...base, analysis: analise(), conta: a, cfg: { pausaAposPerdas: 10, perdaDiariaMaxPct: 0.2 } }).motivo, /perda do dia/);
  const b = createAccount();
  openPosition(b, { symbol: 'XAU/USD', lado: 'compra', lotes: 0.1, preco: 4100, stop: 4090, t: 1, contrato: XAU });
  assert.match(decide({ ...base, analysis: analise(), conta: b, cfg: { maxPosicoes: 1 } }).motivo, /máximo 1/);
  assert.match(decide({ ...base, analysis: analise(), conta: b }).motivo, /Já existe posição/);
  assert.equal(normalizeBot({ riscoPct: 50 }).riscoPct, 5);
});

// ---------- cérebro ----------
test('cérebro rastreia o cenário favorecido como projeção virtual e registra o desfecho', () => {
  const brain = createBrain();
  const ctx = contextOf(analise({ padroes: [{ nome: 'Martelo' }], regras: { disparadas: [{ id: 'r1' }] }, estrutura: { tendencia: 'alta' } }), { symbol: 'XAU/USD', tf: 'M5', sessoes: ['londres'] });
  assert.deepEqual([ctx.sessao, ctx.vies, ctx.padroes, ctx.regras], ['londres', 'comprador', ['Martelo'], ['r1']]);
  const cen = analise().cenarios[0];
  assert.ok(trackScenario(brain, { cenario: cen, contexto: ctx, t: 100 }));
  assert.equal(trackScenario(brain, { cenario: cen, contexto: ctx, t: 200 }), null, 'um por ativo e tempo gráfico');
  advanceVirtual(brain, 'XAU/USD', 'M5', [c(200, 4103, 4104, 4099, 4101), c(300, 4101, 4111, 4100, 4110)]);
  assert.equal(brain.registros.length, 1);
  assert.equal(brain.registros[0].resultado, 'acerto');
  assert.equal(brain.registros[0].r, 2);
  assert.equal(brain.virtuais.length, 0);
  // não entrou em 12 velas: expira sem registrar
  trackScenario(brain, { cenario: { ...cen, entrada: 4000, stop: 3990, alvo: 4020 }, contexto: ctx, t: 400 });
  advanceVirtual(brain, 'XAU/USD', 'M5', Array.from({ length: 12 }, (_, i) => c(500 + i * 100, 4100, 4101, 4099, 4100)));
  assert.equal(brain.registros.length, 1);
  assert.equal(brain.virtuais.length, 0);
});

test('cérebro calcula por contexto e só sugere com amostra mínima, sem aplicar nada', () => {
  const brain = createBrain();
  const ctx = { symbol: 'XAU/USD', tf: 'M5', sessao: 'asia', vies: 'comprador', estrutura: 'alta', padroes: [], regras: [] };
  for (let i = 0; i < 9; i++) record(brain, { contexto: ctx, resultado: i < 2 ? 'acerto' : 'erro', r: i < 2 ? 2 : -1, origem: 'rastreado', t: i });
  assert.equal(suggestions(brain, { amostraMinima: 10 }).length, 0, 'amostra pequena: sem sugestão');
  record(brain, { contexto: ctx, resultado: 'erro', r: -1, origem: 'demo', t: 10 });
  const s = stats(brain, { amostraMinima: 10 });
  const asia = s.porContexto.find((g) => g.dim === 'sessao' && g.valor === 'asia');
  assert.deepEqual([asia.amostra, asia.acertos, asia.taxa, asia.mediaR], [10, 2, 0.2, -0.4]);
  const sug = suggestions(brain, { amostraMinima: 10 });
  assert.ok(sug.some((x) => x.tipo === 'filtrar' && /Sessão: asia/.test(x.texto)));
  record(brain, { contexto: ctx, resultado: 'talvez', t: 11 });
  assert.equal(brain.registros.length, 10, 'resultado inválido é ignorado');
});

// ---------- sincronização com o servidor ----------
process.env.SIMULATED = '1';
const { default: handler } = await import('../api/index.js');
let dir;
let server;
let base2;
before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'npt-demo-'));
  server = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const m = u.pathname.match(/^\/api\/(.+)$/);
    if (m) {
      u.searchParams.set('__p', m[1]);
      req.url = `/api?${u.searchParams}`;
    }
    handler(req, res);
  });
  await new Promise((r) => server.listen(0, r));
  base2 = `http://localhost:${server.address().port}`;
});
after(async () => {
  server.close();
  await rm(dir, { recursive: true, force: true });
});
beforeEach(() => {
  setStore(jsonStore(join(dir, `d${Math.random()}.json`)));
  _resetRate();
  _clearConfigCache();
  _clearUserCache();
});

test('dados do usuário: sincroniza com login, fica só no navegador sem login, e respeita limite e tipo', async () => {
  delete process.env.SESSION_SECRET;
  delete process.env.ADMIN_PASSWORD;
  const aberto = await (await fetch(`${base2}/api/dados/demo`)).json();
  assert.equal(aberto.sincronizado, false);

  process.env.SESSION_SECRET = 'segredo-teste-dados-123456789012345';
  process.env.ADMIN_PASSWORD = 'Admin#Dados1';
  const post = (path, body, cookie = '') => fetch(base2 + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-npt': '1', cookie }, body: JSON.stringify(body) });
  await post('/api/auth/signup', { nome: 'bia', senha: 'senha-da-bia', confirmacao: 'senha-da-bia', aceite: true });
  const adm = (await post('/api/admin/login', { nome: 'admin', senha: 'Admin#Dados1' })).headers.getSetCookie()[0].split(';')[0];
  const users = await (await fetch(`${base2}/api/admin/users`, { headers: { cookie: adm } })).json();
  await post(`/api/admin/users/${users.usuarios[0].id}/aprovar`, {}, adm);
  const ck = (await post('/api/auth/login', { nome: 'bia', senha: 'senha-da-bia' })).headers.getSetCookie()[0].split(';')[0];
  assert.equal((await fetch(`${base2}/api/dados/demo`)).status, 401);
  assert.equal((await post('/api/dados/demo', { valor: { contas: { mt5: { saldo: 123 } }, atualizado: 5 } }, ck)).status, 200);
  const r = await (await fetch(`${base2}/api/dados/demo`, { headers: { cookie: ck } })).json();
  assert.equal(r.valor.contas.mt5.saldo, 123);
  assert.equal((await post('/api/dados/senhas', { valor: 1 }, ck)).status, 404);
  assert.equal((await post('/api/dados/demo', { valor: 'x'.repeat(500000) }, ck)).status, 413);
});
