// Replay de mercado: dias disponíveis, uma leitura por vela do dia e nenhuma informação do futuro.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { montarReplay, diasDisponiveis, MAX_PASSOS } from '../server/replay.js';

function serie(n, passo = 3600, t0 = Date.parse('2026-12-14T03:00:00Z') / 1000) {
  const out = [];
  let p = 100;
  for (let i = 0; i < n; i++) {
    const o = p;
    p = 100 + Math.sin(i / 5) * 2 + i * 0.03;
    out.push({ t: t0 + i * passo, o, h: Math.max(o, p) + 0.3, l: Math.min(o, p) - 0.3, c: p, v: 1 });
  }
  return out;
}

test('dias disponíveis começam depois de 60 velas e seguem em ordem', () => {
  const c = serie(24 * 6);
  const dias = diasDisponiveis(c);
  assert.deepEqual(dias, ['2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19']);
});

test('replay de um dia: uma leitura por vela, só com velas até ela (sem olhar o futuro)', () => {
  const c = serie(24 * 6);
  const r = montarReplay(c, '2026-12-17');
  assert.equal(r.dia, '2026-12-17');
  assert.equal(r.leituras.length, r.fim - r.inicio + 1);
  assert.equal(r.leituras.length, 24);
  assert.equal(r.candles.length, r.fim + 1, 'nenhuma vela depois do fim do dia é enviada');
  assert.ok(r.leituras.every((l) => l.pronto && !l.series), 'leitura compacta, sem as séries');
  // mudar as velas do futuro não muda a leitura de nenhuma vela do dia
  const futuro = c.map((x, i) => (i > r.fim ? { ...x, c: x.c * 3, h: x.h * 3 } : x));
  const r2 = montarReplay(futuro, '2026-12-17');
  assert.deepEqual(r2.leituras.map((l) => l.confluencia.score), r.leituras.map((l) => l.confluencia.score));
  // médias são causais: a série do replay bate com a de cada momento
  assert.equal(r.series.ema20.length, r.candles.length);
});

test('dia inexistente cai no penúltimo dia; dia longo é limitado', () => {
  const c = serie(24 * 6);
  assert.equal(montarReplay(c, '2020-01-01').dia, '2026-12-18');
  const m1 = serie(1500, 60, Date.parse('2026-12-17T03:00:00Z') / 1000);
  const r = montarReplay(m1, '2026-12-17');
  assert.equal(r.leituras.length, MAX_PASSOS);
  assert.ok(montarReplay(serie(30), null).erro);
});
