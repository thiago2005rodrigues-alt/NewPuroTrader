// Metas e disciplina: mede seguir o plano, nunca o lucro.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizarMetas, avaliarOperacao, resumoDisciplina, avisoBoleta, riscoPctDe, METAS_PADRAO } from '../public/js/conta/disciplina.js';
import { createAccount, openPosition, moverNiveis } from '../public/js/conta/demo.js';

const T0 = Date.parse('2026-12-14T13:00:00Z') / 1000; // segunda, 10h em Brasília
const trade = (i, extra = {}) => ({ id: `h${i}`, aberta: T0 + i * 3600, fechada: T0 + i * 3600 + 600, entrada: 100, entradaPlano: 100, stop: 99, stopInicial: 99, lotes: 1, lotesIniciais: 1, valorPonto: 100, resultado: 50, projecao: { riscoPct: 1 }, ...extra });

test('metas normalizadas com limites', () => {
  assert.deepEqual(normalizarMetas({}), METAS_PADRAO);
  assert.deepEqual(normalizarMetas({ riscoMaxPct: 99, opsMaxDia: 0, perdaDiaMaxPct: 'x' }), { riscoMaxPct: 5, opsMaxDia: 1, perdaDiaMaxPct: 3 });
});

test('operação segue o plano: risco dentro da meta e stop nunca afastado', () => {
  assert.equal(avaliarOperacao(trade(0), METAS_PADRAO).ok, true);
  const alto = avaliarOperacao(trade(0, { projecao: { riscoPct: 2.5 } }), METAS_PADRAO);
  assert.equal(alto.ok, false);
  assert.match(alto.violacoes[0], /risco de 2,5% acima da meta de 1%/);
  assert.match(avaliarOperacao(trade(0, { stopAfastado: true }), METAS_PADRAO).violacoes[0], /stop afastado/);
  // operação antiga sem riscoPct: conta pelo saldo de referência
  assert.equal(riscoPctDe({ entrada: 100, stopInicial: 99, lotesIniciais: 1, valorPonto: 100 }, 10000), 1);
});

test('afastar o stop depois de abrir fica registrado; aproximar (proteger) não', () => {
  const acc = createAccount({ moeda: 'USD' });
  const contrato = { unidade: 'lote', loteMin: 0.01, passo: 0.01, valorPorPontoPorLote: 100 };
  const p = openPosition(acc, { symbol: 'X', lado: 'compra', lotes: 1, preco: 100, stop: 99, alvo: 103, t: 1, contrato });
  moverNiveis(acc, p.id, { stop: 99.5 });
  assert.equal(acc.posicoes[0].stopAfastado, undefined);
  moverNiveis(acc, p.id, { stop: 98 });
  assert.equal(acc.posicoes[0].stopAfastado, true);
});

test('resumo: hoje, semanas e ranking por disciplina, sem olhar o lucro', () => {
  const trades = [
    ...Array.from({ length: 4 }, (_, i) => trade(i)), // semana 1: 4 de 4 no plano, todas com lucro pequeno
    ...Array.from({ length: 4 }, (_, i) => trade(7 * 24 + i, { projecao: { riscoPct: i < 2 ? 3 : 1 }, resultado: 900 })), // semana 2: muito lucro, mas 2 acima do risco
  ];
  const r = resumoDisciplina(trades, METAS_PADRAO, { agora: (T0 + 7 * 24 * 3600 + 5 * 3600) * 1000, saldoRef: 10000 });
  assert.equal(r.semanas.length, 2);
  assert.equal(r.ranking[0].pct, 1, 'a semana mais disciplinada fica em primeiro mesmo com menos lucro');
  assert.equal(r.ranking[1].pct, 0.5);
  assert.equal(r.hoje.ops, 4);
  assert.equal(r.hoje.opsRestantes, 1);
  assert.equal(r.hoje.parar, false);
  // operar demais no dia marca o dia
  const muitas = Array.from({ length: 7 }, (_, i) => trade(i * 0.1));
  const r2 = resumoDisciplina(muitas, METAS_PADRAO, { agora: (T0 + 3600) * 1000 });
  assert.equal(r2.semanas[0].diasAcimaDoLimite, 1);
  assert.equal(r2.hoje.parar, true);
});

test('aviso da boleta: risco acima da meta, limite de operações e perda do dia', () => {
  assert.deepEqual(avisoBoleta({ riscoPct: 1, metas: METAS_PADRAO, hoje: { ops: 0, perdaPct: 0 } }), []);
  const a = avisoBoleta({ riscoPct: 2, metas: METAS_PADRAO, hoje: { ops: 5, perdaPct: 3.5 } });
  assert.equal(a.length, 3);
  assert.match(a[0], /acima da sua meta de 1%/);
  assert.match(a[1], /5 operações hoje/);
  assert.match(a[2], /parar hoje/);
});
