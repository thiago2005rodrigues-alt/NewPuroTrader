// Fase 6: eixo do tempo do gráfico (rótulos em ordem, data em destaque quando o dia muda)
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.ResizeObserver ||= class { observe() {} };
const { CandleChart } = await import('../public/js/grafico/velas.js');

function fakeChart(candles, per) {
  const textos = [];
  const ctx = { font: '', fillStyle: '', textAlign: 'left', measureText: (t) => ({ width: t.length * 6 }), fillText: (t, x) => textos.push({ t, x, destaque: ctx.font.startsWith('600') }) };
  const self = Object.create(CandleChart.prototype);
  Object.assign(self, { candles, font: '11px Archivo', colors: { txt: '#777' }, plotW: candles.length * per });
  self.drawTimeAxis({ ctx, start: 0, end: candles.length, per, x: (i) => i * per + per / 2, H: 300 });
  return textos;
}

// B3 H1: pregão das 10h às 17h (Brasília = UTC−3), três dias seguidos, com o buraco da noite
function b3H1() {
  const out = [];
  for (const dia of ['2026-12-16', '2026-12-17', '2026-12-18']) for (let h = 10; h <= 17; h++) out.push({ t: Date.parse(`${dia}T${String(h + 3).padStart(2, '0')}:00:00Z`) / 1000 });
  return out;
}

test('H1 da B3: a data aparece em destaque na troca de dia e os horários ficam em ordem dentro do dia', () => {
  const r = fakeChart(b3H1(), 22);
  const datas = r.filter((x) => x.destaque).map((x) => x.t);
  assert.deepEqual(datas, ['qui 17', 'sex 18']);
  const ordem = [...r].sort((a, b) => a.x - b.x);
  // entre duas datas, as horas só sobem
  let ultima = -1;
  for (const x of ordem) {
    if (x.destaque) ultima = -1;
    else {
      const h = Number(x.t.slice(0, 2));
      assert.ok(h > ultima, `fora de ordem: ${ordem.map((o) => o.t).join(' ')}`);
      ultima = h;
    }
  }
  // horários redondos
  for (const x of r.filter((y) => !y.destaque)) assert.match(x.t, /^\d{2}:00$/);
  // rótulos não se sobrepõem
  for (let i = 1; i < ordem.length; i++) assert.ok(ordem[i].x - ordem[i - 1].x >= 30);
});

test('M5: rótulos em horários redondos (múltiplos de 30 min ou 1 h) conforme o espaço', () => {
  const c = [];
  const t0 = Date.parse('2026-12-18T13:00:00Z') / 1000;
  for (let i = 0; i < 120; i++) c.push({ t: t0 + i * 300 });
  const r = fakeChart(c, 7);
  assert.ok(r.length >= 4);
  for (const x of r) assert.match(x.t, /^\d{2}:(00|30)$/);
});

test('D1: mês em destaque na virada e dias espaçados', () => {
  const c = [];
  const t0 = Date.parse('2026-10-01T03:00:00Z') / 1000;
  for (let i = 0; i < 90; i++) c.push({ t: t0 + i * 86400 });
  const r = fakeChart(c, 8);
  assert.ok(r.some((x) => x.destaque && /nov/.test(x.t)));
  assert.ok(r.some((x) => x.destaque && /dez/.test(x.t)));
});
