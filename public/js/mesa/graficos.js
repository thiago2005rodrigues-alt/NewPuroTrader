// Vários gráficos na Mesa (1, 2 ou 4).
import { esc, $ } from '../comum/util.js';
import { CandleChart } from '../grafico/velas.js';
import { bindAcoesNoGrafico } from './acoes-no-grafico.js';
import { app, store, mesa } from './estado.js';
import { saveMesaCfg } from './index.js';

// ---------- vários gráficos (1, 2 ou 4) ----------
class MiniChart {
  constructor(i, cfg) {
    this.i = i;
    this.cfg = cfg;
    this.el = document.createElement('section');
    this.el.className = 'mc';
    this.el.setAttribute('aria-label', `Gráfico ${i + 2}`);
    const ativos = app.plat().ativos;
    this.el.innerHTML = `<div class="mc-head"><label class="sr-only" for="mcS${i}">Ativo do gráfico ${i + 2}</label><select id="mcS${i}">${ativos.map((a) => `<option value="${esc(a.symbol)}">${esc(a.symbol)}</option>`).join('')}</select><label class="sr-only" for="mcT${i}">Tempo gráfico do gráfico ${i + 2}</label><select id="mcT${i}">${app.state.cfg.timeframes.map((t) => `<option>${t}</option>`).join('')}</select><span class="mc-px num"></span><span class="mc-feed small muted"></span></div><div class="mc-body"><canvas role="img" aria-label="Gráfico adicional"></canvas></div>`;
    const [sel, tf] = this.el.querySelectorAll('select');
    sel.value = ativos.some((a) => a.symbol === cfg.s) ? cfg.s : ativos[(i + 1) % ativos.length].symbol;
    tf.value = cfg.tf || 'H1';
    const mudar = () => {
      this.cfg = { s: sel.value, tf: tf.value };
      salvarExtras();
      this.snap = null;
      this.stop();
      this.start();
    };
    sel.onchange = mudar;
    tf.onchange = mudar;
    this.cfg = { s: sel.value, tf: tf.value };
    this.chart = new CandleChart(this.el.querySelector('canvas'));
    this.chart.layers = { medias: true, zonas: true, rsi: false };
    this.el.querySelector('canvas').addEventListener('dblclick', () => app.switchTo(this.cfg.s, this.cfg.tf));
  }
  async poll() {
    const { s, tf } = this.cfg;
    try {
      const r = await fetch(`/api/snapshot?symbol=${encodeURIComponent(s)}&tf=${tf}`);
      const d = await r.json();
      if (d.erro || s !== this.cfg.s || tf !== this.cfg.tf) return;
      this.snap = d;
      this.chart.setData(d.candles, d.analysis, d.spec.decimals);
      const last = d.candles.at(-1)?.c;
      this.el.querySelector('.mc-px').textContent = last != null ? app.fmtPrice(s, last) : '';
      this.el.querySelector('.mc-feed').textContent = d.status?.simulado ? 'simulado' : '';
      this.wait = Math.max(15000, d.pollMs || 30000);
    } catch {
      this.wait = 30000;
    }
  }
  start() {
    if (this.timer || !this.el.isConnected) return;
    const loop = async () => {
      await this.poll();
      if (this.running) this.timer = setTimeout(loop, this.wait || 30000);
    };
    this.running = true;
    this.timer = setTimeout(loop, 0);
  }
  stop() {
    this.running = false;
    clearTimeout(this.timer);
    this.timer = null;
  }
}

function salvarExtras() {
  store.setItem('npt-mesa-extras', JSON.stringify(mesa.extras.map((x) => x.cfg)));
}

export function setupGraficos() {
  $('chartCount').addEventListener('click', (e) => {
    const b = e.target.closest('[data-n]');
    if (b) setGraficos(Number(b.dataset.n));
  });
  bindAcoesNoGrafico();
}

export function setGraficos(n, salvar = true) {
  if (![1, 2, 4].includes(n)) n = 1;
  if (salvar) saveMesaCfg({ ...mesa.cfg, graficos: n });
  $('mesaCharts').dataset.n = String(n);
  document.querySelectorAll('#chartCount [data-n]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.n) === n)));
  const cfgs = JSON.parse(store.getItem('npt-mesa-extras') || '[]');
  while (mesa.extras.length > n - 1) {
    const x = mesa.extras.pop();
    x.stop();
    x.el.remove();
  }
  while (mesa.extras.length < n - 1) {
    const x = new MiniChart(mesa.extras.length, cfgs[mesa.extras.length] || { tf: ['H1', 'M15', 'H4'][mesa.extras.length] });
    mesa.extras.push(x);
    $('mesaCharts').append(x.el);
    if (app.state.view === 'mesa') x.start();
  }
  requestAnimationFrame(() => {
    app.chart.resize();
    mesa.extras.forEach((x) => x.chart.resize());
  });
}
