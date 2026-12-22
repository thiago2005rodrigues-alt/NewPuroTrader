// Fase 2: esquema da biblioteca, aplicação das regras e painel de estudos.
import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validateBiblioteca, validateRegra, validateFonte, mergeBiblioteca, CAMPOS } from '../server/estudos/schema.js';
import { applyRules, avalia, contexto } from '../server/engine/regras.js';
import { analyze } from '../server/engine/analysis.js';
import { jsonStore } from '../server/store/json.js';
import { setStore } from '../server/store/index.js';
import { _resetBiblioteca } from '../server/estudos/biblioteca.js';
import { _resetRate } from '../server/acesso/security.js';
import { _clearConfigCache } from '../server/acesso/adminconfig.js';

const fontes = JSON.parse(readFileSync(new URL('../biblioteca/fontes.json', import.meta.url))).fontes;
const regras = JSON.parse(readFileSync(new URL('../biblioteca/regras.json', import.meta.url))).regras;

const fonte = { id: 'canal-x', tipo: 'youtube', autor: 'Trader X', titulo: 'Aula de SNR', pais: 'BR', idioma: 'pt-BR', url: 'https://youtube.com/watch?v=abc', data_estudo: '2026-12-01', status: 'estudada', notas: '' };
const regra = (over = {}) => ({ id: 'snr-reteste', fonte_id: 'canal-x', minuto: '12:30', categoria: 'suporte e resistência', descricao: 'Comprar no reteste do suporte quando a estrutura é de alta.', condicao: { todos: [{ campo: 'estrutura', op: 'igual', valor: 'alta' }] }, efeito: { tipo: 'confluencia', direcao: 'alta' }, status: 'ativa', peso: 15, ...over });

// ---------- esquema ----------
test('biblioteca do repositório é válida e tem 12 regras de exemplo em teste', () => {
  assert.equal(validateBiblioteca({ fontes, regras }).ok, true);
  assert.equal(regras.length, 12);
  assert.ok(regras.every((r) => r.exemplo === true && r.status === 'em teste'), 'exemplos nunca como estudo real');
  assert.ok(fontes.every((f) => f.exemplo === true));
  const cats = new Set(regras.map((r) => r.categoria));
  for (const c of ['suporte e resistência', 'rompimento', 'falso rompimento', 'sessão e horário']) assert.ok(cats.has(c), c);
});

test('fonte e regra válidas passam; erros comuns são apontados', () => {
  assert.deepEqual(validateFonte(fonte), []);
  assert.deepEqual(validateRegra(regra(), new Set(['canal-x'])), []);
  assert.ok(validateFonte({ ...fonte, tipo: 'podcast', pais: 'PT', url: 'http://x' }).length >= 3);
  const e = validateRegra(regra({ fonte_id: 'nao-existe', descricao: 'x'.repeat(400), condicao: { todos: [{ campo: 'lua', op: 'igual', valor: 1 }] }, peso: 99, status: 'ok' }), new Set(['canal-x']));
  assert.ok(e.some((x) => /não existe nas fontes/.test(x)));
  assert.ok(e.some((x) => /280 caracteres/.test(x)), 'descrição longa recusada (palavras próprias, sem copiar)');
  assert.ok(e.some((x) => /campo "lua"/.test(x)));
  assert.ok(e.some((x) => /peso/.test(x)));
  assert.ok(validateRegra(regra({ efeito: { tipo: 'filtro', bloqueia: 'tudo' } })).some((x) => /bloqueia/.test(x)));
  assert.ok(validateRegra(regra({ condicao: { todos: [{ campo: 'rsi', op: 'maior', valor: '70' }] } })).some((x) => /numérico/.test(x)));
});

test('importação nunca entra como ativa e mesmo id substitui', () => {
  const { biblioteca, previa } = mergeBiblioteca({ fontes: [], regras: [] }, { fontes: [fonte], regras: [regra({ status: 'ativa' })] });
  assert.equal(biblioteca.regras[0].status, 'em teste');
  assert.deepEqual(previa.regras.novas, ['snr-reteste']);
  const de2 = mergeBiblioteca(biblioteca, { regras: [regra({ descricao: 'Versão nova da descrição da regra.' })] });
  assert.deepEqual(de2.previa.regras.atualizadas, ['snr-reteste']);
  assert.equal(de2.biblioteca.regras.length, 1);
});

// ---------- motor ----------
const mk = (o, h, l, c, t) => ({ t, o, h, l, c, v: 100 });
function trend(n, start, step) {
  const out = [];
  let p = start;
  for (let i = 0; i < n; i++) {
    const w = Math.sin(i / 3) * 4;
    const o = p;
    const c = p + step + w;
    out.push(mk(o, Math.max(o, c) + 1, Math.min(o, c) - 1, c, i * 300));
    p = c;
  }
  return out;
}
const base = analyze(trend(200, 4000, 0.6));

test('condições: operadores e campos do contexto', () => {
  const ctx = { estrutura: 'alta', rsi: 72, sessao: ['londres'], padrao: ['Doji'] };
  assert.equal(avalia({ todos: [{ campo: 'estrutura', op: 'igual', valor: 'alta' }, { campo: 'rsi', op: 'maior', valor: 70 }] }, ctx), true);
  assert.equal(avalia({ todos: [{ campo: 'sessao', op: 'em', valor: ['novayork'] }] }, ctx), false);
  assert.equal(avalia({ todos: [{ campo: 'padrao', op: 'contem', valor: 'Doji' }] }, ctx), true);
  const c = contexto(base, { candles: trend(200, 4000, 0.6) });
  for (const k of Object.keys(CAMPOS)) assert.ok(k in c, `contexto sem ${k}`);
});

test('regra ativa entra na pontuação com a fonte no porquê', () => {
  const a = applyRules(base, { fontes: [fonte], regras: [regra()] });
  const f = a.confluencia.fatores.find((x) => x.regra === 'snr-reteste');
  assert.equal(f.peso, 15);
  assert.match(f.texto, /fonte: Trader X, Aula de SNR \(min 12:30\)/);
  assert.equal(a.confluencia.score, Math.min(100, base.confluencia.score + 15));
  assert.deepEqual(a.regras.disparadas.map((d) => d.id), ['snr-reteste']);
});

test('regra em teste vira só observação e não muda a pontuação', () => {
  const a = applyRules(base, { fontes: [fonte], regras: [regra({ status: 'em teste' })] });
  assert.equal(a.confluencia.score, base.confluencia.score);
  assert.equal(a.regras.observacoes.length, 1);
  assert.ok(!a.confluencia.fatores.some((x) => x.regra));
});

test('filtro ativo bloqueia o cenário e explica; descartada é ignorada', () => {
  const filtro = regra({ id: 'sem-compra', efeito: { tipo: 'filtro', bloqueia: 'compra' } });
  const a = applyRules(base, { fontes: [fonte], regras: [filtro, regra({ id: 'velha', status: 'descartada', peso: 30 })] });
  const compras = a.cenarios.filter((c) => c.lado === 'compra');
  assert.ok(compras.length && compras.every((c) => c.bloqueado && !c.favorecido));
  assert.match(compras[0].bloqueado.texto, /Bloqueado pela regra/);
  assert.ok(!a.regras.disparadas.some((d) => d.id === 'velha'));
  assert.equal(base.cenarios.find((c) => c.lado === 'compra').bloqueado, undefined, 'a análise original não é alterada');
});

// ---------- API ----------
process.env.SIMULATED = '1';
const { default: handler } = await import('../api/index.js');
let dir;
let server;
let urlBase;
before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'npt-est-'));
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
  urlBase = `http://localhost:${server.address().port}`;
});
after(async () => {
  server.close();
  await rm(dir, { recursive: true, force: true });
});
let n = 0;
beforeEach(() => {
  setStore(jsonStore(join(dir, `s${++n}.json`)));
  _resetBiblioteca();
  _resetRate();
  _clearConfigCache();
  process.env.SESSION_SECRET = 'segredo-de-teste-estudos-1234567890';
  process.env.ADMIN_PASSWORD = 'Admin#Estudos1';
});

async function admin() {
  const r = await fetch(`${urlBase}/api/admin/login`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-npt': '1' }, body: JSON.stringify({ nome: 'admin', senha: 'Admin#Estudos1' }) });
  const cookie = r.headers.getSetCookie()[0].split(';')[0];
  return async (path, body) => {
    const res = await fetch(urlBase + path, body === undefined ? { headers: { cookie } } : { method: 'POST', headers: { cookie, 'content-type': 'application/json', 'x-npt': '1' }, body: JSON.stringify(body) });
    return { status: res.status, data: await res.json() };
  };
}

test('painel de estudos: lê a biblioteca do repositório com estatística zerada', async () => {
  const a = await admin();
  const r = await a('/api/admin/estudos');
  assert.equal(r.status, 200);
  assert.equal(r.data.origem, 'repositorio');
  assert.equal(r.data.regras.length, 12);
  assert.equal(r.data.regras[0].stats.amostra, 0);
  assert.equal(r.data.config.amostraMinima, 30);
});

test('importador: valida com prévia, recusa JSON ruim e salva em teste', async () => {
  const a = await admin();
  assert.match((await a('/api/admin/estudos/validar', { pacote: '{ruim' })).data.erro, /JSON inválido/);
  const ruim = await a('/api/admin/estudos/validar', { pacote: JSON.stringify({ versao: 1, regras: [regra()] }) });
  assert.equal(ruim.data.ok, false, 'regra sem fonte');
  const pac = JSON.stringify({ versao: 1, fontes: [fonte], regras: [regra()] });
  const v = await a('/api/admin/estudos/validar', { pacote: pac });
  assert.equal(v.data.ok, true);
  assert.deepEqual(v.data.previa.regras.novas, ['snr-reteste']);
  assert.equal(v.data.totais.regras, 13);
  assert.equal((await a('/api/admin/estudos/importar', { pacote: pac })).status, 200);
  const d = (await a('/api/admin/estudos')).data;
  assert.equal(d.origem, 'armazenamento');
  assert.equal(d.regras.find((r) => r.id === 'snr-reteste').status, 'em teste');
});

test('promover exige amostra mínima; eventos repetidos não contam duas vezes', async () => {
  const a = await admin();
  await a('/api/admin/estudos/importar', { pacote: JSON.stringify({ fontes: [fonte], regras: [regra()] }) });
  await a('/api/admin/estudos/config', { amostraMinima: 5 });
  const neg = await a('/api/admin/estudos/regra/snr-reteste/status', { status: 'ativa' });
  assert.equal(neg.status, 400);
  assert.match(neg.data.erro, /Amostra pequena: 0 de 5/);
  const ev = (i, resultado) => ({ tipo: 'desfecho', regras: ['snr-reteste'], simbolo: 'XAU/USD', tf: 'M5', t: 1767000000 + i * 300, resultado, origem: i % 2 ? 'demo' : 'rastreado' });
  const eventos = [ev(1, 'acerto'), ev(2, 'erro'), ev(3, 'acerto'), ev(4, 'erro'), ev(5, 'erro'), ev(5, 'erro'), { tipo: 'disparo', regras: ['snr-reteste'], simbolo: 'XAU/USD', tf: 'M5', t: 1 }];
  const rec = await a('/api/estudos/eventos', { eventos });
  assert.equal(rec.data.novos, 6, 'o evento repetido foi ignorado');
  const r = (await a('/api/admin/estudos')).data.regras.find((x) => x.id === 'snr-reteste');
  assert.deepEqual([r.stats.disparos, r.stats.acertos, r.stats.erros, r.stats.amostra], [1, 2, 3, 5]);
  assert.equal(r.stats.taxa, 0.4, 'resultado negativo aparece como é');
  assert.equal((await a('/api/admin/estudos/regra/snr-reteste/status', { status: 'ativa' })).status, 200);
  assert.equal((await a('/api/admin/estudos')).data.regras.find((x) => x.id === 'snr-reteste').status, 'ativa');
  const audit = (await a('/api/admin/audit')).data.auditoria.map((x) => x.acao);
  assert.ok(audit.includes('estudos_status') && audit.includes('estudos_importar'));
});

test('eventos exigem login quando o acesso está ativo; estudos do admin exigem admin', async () => {
  const r = await fetch(`${urlBase}/api/estudos/eventos`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-npt': '1' }, body: '{"eventos":[]}' });
  assert.equal(r.status, 401);
  assert.equal((await fetch(`${urlBase}/api/admin/estudos`)).status, 401);
});

test('snapshot já vem com as regras aplicadas (exemplos em teste viram observação)', async () => {
  const a = await admin();
  const s = (await a('/api/snapshot?symbol=XAU/USD&tf=M5')).data;
  assert.ok(s.analysis.regras, 'análise traz o bloco de regras');
  assert.ok(Array.isArray(s.analysis.regras.observacoes));
  assert.ok(!s.analysis.confluencia.fatores.some((f) => f.regra), 'regras em teste não entram na pontuação');
});

test('backtest: simula stop e alvo, conta stop na mesma vela, resume acerto, expectativa e rebaixamento', async () => {
  const { simularTrade, rebaixamento, resumo, backtestRegras } = await import('../server/estudos/backtest.js');
  const c = (o, h, l, cl) => ({ t: 0, o, h, l, c: cl, v: 1 });
  const velas = [c(100, 100, 100, 100), c(100, 101, 99.5, 100.5), c(100.5, 102.5, 100, 102)];
  assert.deepEqual(simularTrade(velas, 0, 'compra', 1), { r: 2, saida: 2, motivo: 'alvo' });
  assert.deepEqual(simularTrade([c(100, 100, 100, 100), c(100, 102.5, 98.9, 101)], 0, 'compra', 1), { r: -1, saida: 1, motivo: 'stop' }, 'stop e alvo na mesma vela contam como stop');
  assert.deepEqual(simularTrade([c(100, 100, 100, 100), c(100, 100.6, 99.8, 100.5)], 0, 'compra', 1, { horizonte: 1 }), { r: 0.5, saida: 1, motivo: 'tempo' });
  assert.deepEqual(simularTrade(velas, 0, 'venda', 1).motivo, 'stop');
  assert.equal(rebaixamento([2, -1, -1, -1, 2, -1]), 3);
  assert.deepEqual(resumo([2, -1, 2, -1]), { sinais: 4, acertos: 2, taxa: 0.5, expectativa: 0.5, totalR: 2, rebaixamento: 1 });
  assert.equal(resumo([-1, -1, 2], { filtro: true }).acertos, 2, 'no filtro o acerto é a operação bloqueada perder');
  assert.equal(resumo([]).taxa, null);
  // ponta a ponta com uma regra que sempre dispara e outra que nunca dispara
  const serieBt = [];
  let p = 100;
  for (let i = 0; i < 260; i++) {
    const o = p;
    p = 100 + Math.sin(i / 6) * 3 + i * 0.02;
    serieBt.push({ t: 1_700_000_000 + i * 3600, o, h: Math.max(o, p) + 0.3, l: Math.min(o, p) - 0.3, c: p, v: 1 });
  }
  const bib = { fontes: [], regras: [
    { id: 'sempre', descricao: 'sempre', status: 'em teste', efeito: { tipo: 'confluencia', direcao: 'alta' }, condicao: { todos: [{ campo: 'rsi', op: 'maior_igual', valor: 0 }] } },
    { id: 'nunca', descricao: 'nunca', status: 'ativa', efeito: { tipo: 'filtro', bloqueia: 'compra' }, condicao: { todos: [{ campo: 'rsi', op: 'maior', valor: 1000 }] } },
    { id: 'fora', descricao: 'descartada', status: 'descartada', efeito: { tipo: 'confluencia', direcao: 'alta' }, condicao: { todos: [] } },
  ] };
  const r = backtestRegras(serieBt, bib, { assetClass: 'fx' });
  const sempre = r.regras.find((x) => x.id === 'sempre');
  assert.ok(sempre.sinais > 3);
  assert.ok(sempre.acertos <= sempre.sinais);
  assert.ok(sempre.rebaixamento >= 0 && Number.isFinite(sempre.expectativa));
  assert.equal(r.regras.find((x) => x.id === 'nunca').sinais, 0);
  assert.equal(r.regras.some((x) => x.id === 'fora'), false, 'descartada não entra');
  assert.match(r.aviso, /passado não garante resultado futuro/);
  // sinais não se sobrepõem: cada novo sinal só depois de o anterior resolver
  const ts = sempre.operacoes.map((o) => o.t);
  assert.deepEqual(ts, [...new Set(ts)].sort((a, b) => a - b));
});
