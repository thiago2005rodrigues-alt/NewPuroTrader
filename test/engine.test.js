import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rsi, ema, atr } from '../server/engine/indicators.js';
import { analyze, candlePatterns, findSwings, breakouts } from '../server/engine/analysis.js';
import { positionSize } from '../server/engine/risk.js';
import { scoreNews } from '../server/news/impact.js';
import { marketStatus, forexOpen } from '../server/engine/sessions.js';
import { CandleSeries } from '../server/feeds/candles.js';

const mk = (o, h, l, c, t = 0) => ({ t, o, h, l, c, v: 0 });

function trend(n, start, step, noise = 0.3) {
  const out = [];
  let p = start;
  for (let i = 0; i < n; i++) {
    const w = Math.sin(i / 3) * noise * 4;
    const o = p;
    const c = p + step + w;
    out.push(mk(o, Math.max(o, c) + noise, Math.min(o, c) - noise, c, i * 300));
    p = c;
  }
  return out;
}

test('RSI fica alto em série só de alta e baixo em série só de baixa', () => {
  const up = Array.from({ length: 40 }, (_, i) => 100 + i);
  const down = Array.from({ length: 40 }, (_, i) => 100 - i);
  assert.equal(rsi(up).at(-1), 100);
  assert.equal(rsi(down).at(-1), 0);
});

test('EMA e ATR têm tamanho correto', () => {
  const c = trend(50, 100, 1);
  assert.equal(ema(c.map((x) => x.c), 20).length, 50);
  assert.ok(atr(c).at(-1) > 0);
});

test('Engolfo de alta é detectado', () => {
  const p = candlePatterns([mk(10, 10.5, 9.5, 10), mk(10, 10.1, 9, 9.2), mk(9.1, 10.6, 9, 10.5)], 1);
  assert.ok(p.some((x) => x.nome === 'Engolfo de alta'));
});

test('Martelo é detectado', () => {
  const p = candlePatterns([mk(10, 10.2, 9.8, 10), mk(10, 10.1, 9.7, 9.8), mk(9.8, 9.95, 8.6, 9.9)], 1);
  assert.ok(p.some((x) => x.nome.startsWith('Martelo')));
});

test('Pivôs encontram topo e fundo locais', () => {
  const c = [1, 2, 3, 5, 3, 2, 1, 0, 1, 2, 3].map((v, i) => mk(v, v + 0.1, v - 0.1, v, i));
  const s = findSwings(c, 3, 3);
  assert.equal(s.highs[0].i, 3);
  assert.equal(s.lows[0].i, 7);
});

test('Falso rompimento abaixo do suporte é reconhecido', () => {
  const zone = { lo: 99, hi: 100, mid: 99.5, papel: 'suporte' };
  const b = breakouts([mk(100, 100.5, 99.5, 100.2), mk(100.2, 100.4, 98.3, 99.6)], [zone], 1);
  assert.ok(b.some((x) => x.tipo === 'falso_rompimento_baixa'));
});

test('Análise completa de tendência de alta dá viés comprador', () => {
  const a = analyze(trend(200, 4000, 0.6, 1));
  assert.equal(a.pronto, true);
  assert.equal(a.confluencia.vies, 'comprador');
  assert.ok(a.cenarios.length >= 1);
});

test('Lote do ouro: US$1000, 1% de risco, stop de 5 dólares = 0,02 lote', () => {
  const r = positionSize({ symbol: 'XAU/USD', saldo: 1000, riscoPct: 1, entrada: 4100, stop: 4095, alvo: 4115 });
  assert.equal(r.lotes, 0.02);
  assert.equal(r.riscoReal, 10);
  assert.equal(r.rr, 3);
});

test('Risco acima de 5% é bloqueado', () => {
  assert.throws(() => positionSize({ symbol: 'XAU/USD', saldo: 1000, riscoPct: 10, entrada: 4100, stop: 4095 }));
});

test('Notícia de corte de juros é de alta para o ouro e de baixa para USD/BRL', () => {
  const n = { titulo: 'Fed signals rate cuts as inflation cools', fonte: 'Reuters', t: Date.now() };
  assert.equal(scoreNews(n, 'XAU/USD').direcao, 'alta');
  assert.equal(scoreNews(n, 'USD/BRL').direcao, 'baixa');
  assert.ok(scoreNews(n, 'XAU/USD').impacto >= 65);
});

test('Corte de juros adiado é lido como tom duro (baixa para o ouro)', () => {
  const n = { titulo: 'Fed signals rate cuts could come later than expected as inflation stays sticky', fonte: 'Reuters', t: Date.now() };
  assert.equal(scoreNews(n, 'XAU/USD').direcao, 'baixa');
});

test('Zonas SNR não passam de ~1,5 ATR de largura', () => {
  const a = analyze(trend(300, 4000, 0.6, 1));
  for (const z of a.zonas) assert.ok(z.hi - z.lo <= a.atr * 1.6, `zona larga: ${z.lo}-${z.hi}`);
});

test('Cenários não usam zonas a mais de 8 ATR do preço', () => {
  const a = analyze(trend(300, 4000, 0.6, 1));
  for (const z of a.zonas) assert.ok(Math.abs(z.mid - a.preco) <= a.atr * 8);
});

test('Forex fecha no sábado e cripto não', () => {
  const sat = new Date('2025-07-12T15:00:00Z');
  assert.equal(forexOpen(sat), false);
  assert.equal(marketStatus('crypto', sat).aberto, true);
});

test('Sessão de Londres ativa às 10h de Londres numa quarta', () => {
  const s = marketStatus('fx', new Date('2025-07-09T09:00:00Z'));
  assert.ok(s.sessions.find((x) => x.id === 'londres').ativa);
});

test('CandleSeries agrega ticks e sinaliza fechamento', () => {
  const s = new CandleSeries(60);
  assert.equal(s.tick(10, 0), false);
  s.tick(12, 30000);
  s.tick(9, 50000);
  assert.equal(s.tick(11, 61000), true);
  assert.deepEqual([s.candles[0].h, s.candles[0].l, s.candles[0].c], [12, 9, 9]);
});
