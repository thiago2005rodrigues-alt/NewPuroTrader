import { test } from 'node:test';
import assert from 'node:assert/strict';
import { montarRelatorio, semanasDisponiveis } from '../public/js/conta/relatorio.js';

const T0 = Date.parse('2026-12-14T13:00:00Z') / 1000; // semana 2026-W51
const tr = (i, extra = {}) => ({ id: `h${i}`, symbol: i % 2 ? 'XAU/USD' : 'EUR/USD', lado: 'compra', moeda: 'USD', aberta: T0 + i * 3600, fechada: T0 + i * 3600 + 900, entrada: 100, entradaPlano: 100, stopInicial: 99, lotesIniciais: 1, valorPonto: 100, resultado: i % 3 ? 100 : -50, r: i % 3 ? 1 : -0.5, projecao: { riscoPct: 1, bot: { seguiu: i % 2 ? 'seguiu' : 'contrariou' } }, ...extra });

test('relatório da semana: totais, você e o bot, por ativo, disciplina, curva e notas', () => {
  const trades = [tr(0), tr(1), tr(2), tr(3, { projecao: { riscoPct: 3, bot: { seguiu: 'seguiu' } } }), tr(4, { origem: 'replay' }), tr(200)];
  const r = montarRelatorio({ trades, notas: { h1: { nota: 'esperei o gatilho', etiquetas: ['plano seguido'] } }, semana: '2026-W51', metas: { riscoMaxPct: 1 } });
  assert.equal(r.operacoes, 4, 'replay e outras semanas ficam fora');
  assert.equal(r.base.ganhos, 2);
  assert.deepEqual([r.bot.seguiu.n, r.bot.contrariou.n], [2, 2]);
  assert.equal(r.disciplina.seguiram, 3);
  assert.match(r.disciplina.falhas[0].violacoes[0], /risco de 3%/);
  assert.deepEqual(r.curva, [-50, 50, 150, 100]);
  assert.equal(r.porAtivo.length, 2);
  assert.equal(r.lista.find((t) => t.id === 'h1').nota, 'esperei o gatilho');
  assert.ok(r.base.etiquetas.some((e) => e.nome === 'plano seguido'));
  const vazio = montarRelatorio({ trades: [], semana: '2026-W51' });
  assert.equal(vazio.operacoes, 0);
  assert.equal(vazio.base, null);
});

test('semanas disponíveis incluem a atual e vêm da mais nova para a mais antiga', () => {
  const s = semanasDisponiveis([tr(0), tr(200)], (T0 + 400 * 3600) * 1000);
  assert.deepEqual(s, ['2026-W53', '2026-W52', '2026-W51']);
});
