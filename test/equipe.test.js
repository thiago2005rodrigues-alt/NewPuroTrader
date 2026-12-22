// Equipe do escritório: dopamina (recompensa o processo), comitê (ideia → risco → compliance → head) e sombras dos vetos.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const E = await import('../public/js/escritorio/equipe.js');
const A = await import('../public/js/escritorio/agentes.js');

const contrato = { valorPorPontoPorLote: 100, loteMin: 0.01, passo: 0.01, unidade: 'lotes' };
const t0 = Math.floor(Date.UTC(2026, 11, 22, 13, 0) / 1000);
const vela = (i, o, h, l, c) => ({ t: t0 + i * 300, o, h, l, c, v: 1 });
const snap = (over = {}) => ({
  candles: [vela(0, 4100, 4101, 4099, 4100), vela(1, 4100, 4101, 4099, 4100), vela(2, 4100, 4100.5, 4099.5, 4100)],
  analysis: { pronto: true, confluencia: { score: 62, vies: 'comprador', fatores: [] }, cenarios: [{ favorecido: true, lado: 'compra', entrada: 4100, stop: 4095, alvo: 4110, rr: 2, titulo: 'Compra no reteste', gatilho: 'fechar acima de 4.100' }] },
  status: { mercado: { aberto: true, eventos: [], observacao: 'Mercado aberto.' } },
  ...over,
});
const ctx = { agora: '10:30', hojeInicioMs: A.inicioDiaBrasilia(t0 * 1000), mercadoAberto: true };
const trader = () => A.createAgente({ numero: 7, nome: 'Scalper', bancada: 'daytraders', symbol: 'XAU/USD', tf: 'M5' }, { plataforma: 'mt5', moeda: 'USD' });

test('toda função tem cargo, skill, entradas, saídas, KPI e área; a equipe padrão cobre as funções', () => {
  for (const [id, f] of Object.entries(E.FUNCOES)) {
    for (const k of ['cargo', 'sigla', 'area', 'skill', 'kpi', 'inspiracao']) assert.ok(f[k], `${id}.${k}`);
    assert.ok(f.entradas.length && f.saidas.length);
    assert.ok(E.AREAS[f.area]);
  }
  const eq = E.equipePadrao('mt5');
  assert.equal(eq.length, 12);
  assert.deepEqual(new Set(eq.map((m) => m.funcao)), new Set(Object.keys(E.FUNCOES).filter((f) => f !== 'trader')));
});

test('dopamina recompensa o processo: 10 a 20 min só para acerto dentro do plano', () => {
  assert.equal(E.recompensa({ r: 1, seguiuPlano: true }).minutos, 10);
  assert.equal(E.recompensa({ r: 2, seguiuPlano: true }).minutos, 15);
  assert.equal(E.recompensa({ r: 4, seguiuPlano: true }).minutos, 20);
  const perdaNoPlano = E.recompensa({ r: -1, seguiuPlano: true });
  assert.equal(perdaNoPlano.minutos, 0);
  assert.ok(perdaNoPlano.dopamina > 0, 'respeitar o stop não é punido');
  const lucroForaDoPlano = E.recompensa({ r: 3, seguiuPlano: false, lucro: true });
  assert.equal(lucroForaDoPlano.minutos, 0, 'lucro fora do plano não ganha descanso');
  assert.ok(E.recompensa({ r: -1, seguiuPlano: false }).dopamina < 0);
});

test('o coach nunca deixa mais de 40% da equipe descansando ao mesmo tempo', () => {
  const now = Date.now();
  const eq = E.equipePadrao('mt5');
  for (const m of eq) E.aplicarRecompensa(m, { minutos: 15, dopamina: 20, xp: 10, motivo: 'teste' }, now, { podeDescansarAgora: false });
  assert.ok(eq.every((m) => m.humor.filaMin === 15 && !E.descansando(m, now)));
  E.coachRodada(eq, now);
  assert.equal(eq.filter((m) => E.descansando(m, now)).length, 4); // 40% de 12 = 4,8: nunca passa de 40%
  assert.equal(E.minutosDescanso(eq.find((m) => E.descansando(m, now)), now), 15);
  assert.ok(eq[0].humor.xp >= 10 && eq[0].humor.nivel === 1);
});

test('comitê: a ideia leva tese do técnico, do macro e das falas aprovadas a favor e contra', () => {
  const t = trader();
  const pers = [
    { symbol: 'XAU/USD', pessoa: 'warsh', nome: 'Kevin Warsh', titulo: 'Warsh sinaliza cortes', direcao: 'alta', decisao: { decisao: 'aprovado' } },
    { symbol: 'XAU/USD', pessoa: 'trump', nome: 'Donald Trump', titulo: 'Trump fala do dólar forte', direcao: 'baixa', decisao: { decisao: 'aprovado' } },
    { symbol: 'XAU/USD', pessoa: 'musk', nome: 'Elon Musk', titulo: 'não decidida', direcao: 'baixa', decisao: null },
  ];
  const { ideia } = E.montarIdeia({ trader: t, snap: snap(), ctx, personalidades: pers, now: t0 * 1000 });
  assert.equal(ideia.lado, 'compra');
  assert.deepEqual(ideia.favor, ['warsh']);
  assert.deepEqual(ideia.contra, ['trump'], 'só falas aprovadas pelo Head entram');
  assert.ok(ideia.tese.some((x) => /Técnico/.test(x)) && ideia.tese.some((x) => /CONTRA/.test(x)));
  const fraco = E.montarIdeia({ trader: t, snap: snap({ analysis: { ...snap().analysis, confluencia: { score: 10, vies: 'comprador', fatores: [] } } }), ctx, now: 1 });
  assert.equal(fraco.ideia, null);
  assert.match(fraco.motivo, /abaixo do mínimo/);
});

test('gestor de risco veta mesmo ativo em dois robôs, excesso de posições e perda do dia', () => {
  const a = trader();
  const b = A.createAgente({ numero: 8, bancada: 'scalpers', symbol: 'XAU/USD', tf: 'M5' }, { plataforma: 'mt5', moeda: 'USD' });
  const { ideia } = E.montarIdeia({ trader: a, snap: snap(), ctx, now: 1 });
  assert.equal(E.avaliarRisco(ideia, { traders: [a, b] }).ok, true);
  E.executar(b, { ...ideia, traderId: b.id }, { contrato, preco: 4100, now: t0 * 1000 });
  assert.match(E.avaliarRisco(ideia, { traders: [a, b] }).motivo, /já está posicionado/);
  assert.match(E.avaliarRisco(ideia, { traders: [a], maxPosicoesAndar: 0 }).motivo, /limite/);
  assert.match(E.avaliarRisco(ideia, { traders: [a], resultadoDia: -400, saldoAndar: 10000 }).motivo, /Mesa parada/);
});

test('rédea: manual sobe tudo, 90% sobe só o que tem conflito, compliance bloqueia mercado fechado e janela de dado', () => {
  const base = { contra: [], forca: 70, eventoMacro: null };
  assert.equal(E.rotear(base, { autonomia: 'manual' }).destino, 'head');
  assert.equal(E.rotear(base, { autonomia: '90' }).destino, 'executar');
  assert.equal(E.rotear(base, { autonomia: 'total' }).destino, 'executar');
  assert.equal(E.rotear({ ...base, contra: ['trump'] }, { autonomia: '90' }).destino, 'head');
  assert.equal(E.rotear({ ...base, forca: 40 }, { autonomia: '90' }).destino, 'head');
  assert.equal(E.rotear(base, { autonomia: 'total', mercadoAberto: false }).destino, 'bloqueada');
  assert.equal(E.rotear({ ...base, eventoMacro: 'Janela de dados dos EUA (08:30 ET): CPI, NFP' }, { autonomia: 'total' }).destino, 'bloqueada');
});

test('trader executa a ideia na demo com stop; a sombra do veto diz se o veto salvou', () => {
  const t = trader();
  const { ideia } = E.montarIdeia({ trader: t, snap: snap(), ctx, now: 1 });
  const p = E.executar(t, ideia, { contrato, preco: 4100, now: t0 * 1000 });
  assert.equal(p.stop, 4095);
  assert.equal(p.projecao.ideia, ideia.id);
  assert.equal(p.origem, 'escritorio');
  const sombra = { ...ideia };
  E.avancarSombra(sombra, [vela(3, 4100, 4101, 4094, 4096)]);
  assert.equal(sombra.desfecho, 'teria batido o stop');
  const s2 = { ...ideia };
  E.avancarSombra(s2, [vela(3, 4100, 4111, 4099, 4110)]);
  assert.equal(s2.desfecho, 'teria batido o alvo');
});
