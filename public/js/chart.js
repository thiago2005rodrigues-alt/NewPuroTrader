// Gráfico de velas em canvas, sem bibliotecas: velas, EMA20/50, zonas SNR, pivôs, linha de preço e RSI.
export class CandleChart {
  constructor(canvas) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.candles = [];
    this.analysis = null;
    this.decimals = 2;
    this.visible = 120;
    this.offset = 0; // velas deslocadas a partir da direita
    this.mouse = null;
    this.colors = { up: '#26a69a', down: '#ef5350', grid: '#1a2130', txt: '#7d8799', ema20: '#f5a524', ema50: '#3b82f6' };
    new ResizeObserver(() => this.resize()).observe(canvas);
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.visible = Math.max(30, Math.min(500, Math.round(this.visible * (e.deltaY > 0 ? 1.1 : 0.9))));
      this.draw();
    }, { passive: false });
    let drag = null;
    canvas.addEventListener('mousedown', (e) => (drag = { x: e.clientX, off: this.offset }));
    window.addEventListener('mouseup', () => (drag = null));
    canvas.addEventListener('mousemove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse = { x: e.clientX - r.left, y: e.clientY - r.top };
      if (drag) {
        const per = this.plotW / this.visible;
        this.offset = Math.max(0, Math.min(this.candles.length - 30, drag.off + Math.round((e.clientX - drag.x) / per)));
      }
      this.draw();
    });
    canvas.addEventListener('mouseleave', () => { this.mouse = null; this.draw(); });
    canvas.addEventListener('dblclick', () => { this.offset = 0; this.visible = 120; this.draw(); });
  }

  resize() {
    const dpr = window.devicePixelRatio || 1;
    const { width, height } = this.cv.getBoundingClientRect();
    this.cv.width = width * dpr;
    this.cv.height = height * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.W = width;
    this.H = height;
    this.draw();
  }

  setData(candles, analysis, decimals) {
    this.candles = candles;
    if (analysis) this.analysis = analysis;
    if (decimals != null) this.decimals = decimals;
    this.draw();
  }

  draw() {
    const { ctx, W, H } = this;
    if (!W || !this.candles.length) return;
    const axisW = 70;
    const rsiH = Math.max(70, H * 0.18);
    const mainH = H - rsiH - 22;
    this.plotW = W - axisW;
    ctx.clearRect(0, 0, W, H);

    const end = this.candles.length - this.offset;
    const start = Math.max(0, end - this.visible);
    const view = this.candles.slice(start, end);
    const a = this.analysis;
    let hi = Math.max(...view.map((c) => c.h));
    let lo = Math.min(...view.map((c) => c.l));
    const pad = (hi - lo) * 0.08 || 1;
    hi += pad;
    lo -= pad;
    const y = (p) => 8 + ((hi - p) / (hi - lo)) * (mainH - 16);
    const per = this.plotW / this.visible;
    const x = (i) => (i - start) * per + per / 2;
    const f = (n) => n.toFixed(this.decimals);

    // grade + eixo de preço
    ctx.font = '11px system-ui';
    ctx.textBaseline = 'middle';
    for (let k = 0; k <= 6; k++) {
      const p = lo + ((hi - lo) * k) / 6;
      ctx.strokeStyle = this.colors.grid;
      ctx.beginPath(); ctx.moveTo(0, y(p)); ctx.lineTo(this.plotW, y(p)); ctx.stroke();
      ctx.fillStyle = this.colors.txt;
      ctx.fillText(f(p), this.plotW + 6, y(p));
    }

    // zonas SNR
    if (a?.zonas) {
      for (const z of a.zonas) {
        if (z.hi < lo || z.lo > hi) continue;
        const firstIdx = Math.max(start, this.candles.findIndex((c) => c.t >= z.desde));
        const zx = firstIdx >= 0 ? x(firstIdx) - per / 2 : 0;
        ctx.fillStyle = z.papel === 'suporte' ? 'rgba(38,166,154,.16)' : 'rgba(239,83,80,.18)';
        ctx.fillRect(zx, y(z.hi), this.plotW - zx, Math.max(2, y(z.lo) - y(z.hi)));
        ctx.fillStyle = z.papel === 'suporte' ? '#26a69a' : '#ef5350';
        ctx.fillText(`${z.papel === 'suporte' ? 'S' : 'R'}${z.flip ? '↺' : ''} ×${z.toques}`, Math.max(zx + 4, 4), y(z.hi) - 7);
      }
    }

    // velas
    view.forEach((c, k) => {
      const i = start + k;
      const up = c.c >= c.o;
      ctx.strokeStyle = ctx.fillStyle = up ? this.colors.up : this.colors.down;
      ctx.beginPath(); ctx.moveTo(x(i), y(c.h)); ctx.lineTo(x(i), y(c.l)); ctx.stroke();
      const bw = Math.max(1, per * 0.7);
      ctx.fillRect(x(i) - bw / 2, y(Math.max(c.o, c.c)), bw, Math.max(1, Math.abs(y(c.o) - y(c.c))));
    });

    // EMAs
    const line = (arr, color) => {
      if (!arr) return;
      ctx.strokeStyle = color; ctx.lineWidth = 1.4; ctx.beginPath();
      let started = false;
      for (let i = start; i < Math.min(end, arr.length); i++) {
        if (arr[i] == null) continue;
        if (!started) { ctx.moveTo(x(i), y(arr[i])); started = true; } else ctx.lineTo(x(i), y(arr[i]));
      }
      ctx.stroke(); ctx.lineWidth = 1;
    };
    line(a?.series?.ema20, this.colors.ema20);
    line(a?.series?.ema50, this.colors.ema50);

    // pivôs
    if (a?.swings) {
      const idxOf = new Map(this.candles.map((c, i) => [c.t, i]));
      ctx.fillStyle = '#cbd5e1';
      for (const s of a.swings.highs) { const i = idxOf.get(s.t); if (i >= start && i < end) ctx.fillText('▼', x(i) - 4, y(s.price) - 8); }
      for (const s of a.swings.lows) { const i = idxOf.get(s.t); if (i >= start && i < end) ctx.fillText('▲', x(i) - 4, y(s.price) + 9); }
    }

    // linha do último preço
    const lastC = this.candles.at(-1);
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = lastC.c >= lastC.o ? this.colors.up : this.colors.down;
    ctx.beginPath(); ctx.moveTo(0, y(lastC.c)); ctx.lineTo(this.plotW, y(lastC.c)); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = ctx.strokeStyle;
    ctx.fillRect(this.plotW, y(lastC.c) - 9, axisW, 18);
    ctx.fillStyle = '#fff';
    ctx.fillText(f(lastC.c), this.plotW + 6, y(lastC.c));

    // RSI
    const top = mainH + 14;
    const ry = (v) => top + ((100 - v) / 100) * rsiH;
    ctx.strokeStyle = this.colors.grid;
    ctx.strokeRect(0, top, this.plotW, rsiH);
    ctx.fillStyle = this.colors.txt;
    for (const lvl of [70, 30]) {
      ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(0, ry(lvl)); ctx.lineTo(this.plotW, ry(lvl)); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillText(String(lvl), this.plotW + 6, ry(lvl));
    }
    const r = a?.series?.rsi;
    if (r) {
      ctx.strokeStyle = '#a78bfa'; ctx.beginPath();
      let s = false;
      for (let i = start; i < Math.min(end, r.length); i++) { if (r[i] == null) continue; s ? ctx.lineTo(x(i), ry(r[i])) : (ctx.moveTo(x(i), ry(r[i])), (s = true)); }
      ctx.stroke();
      if (a.rsi != null) ctx.fillText(`RSI(14) ${a.rsi.toFixed(1)}`, 6, top + 10);
    }

    // eixo do tempo
    ctx.fillStyle = this.colors.txt;
    const step = Math.ceil(this.visible / 6);
    for (let i = start; i < end; i += step) {
      const d = new Date(this.candles[i].t * 1000);
      ctx.fillText(`${d.getDate()}/${d.getMonth() + 1} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`, x(i) - 30, H - 8);
    }

    // mira
    if (this.mouse && this.mouse.y < mainH && this.mouse.x < this.plotW) {
      const p = hi - ((this.mouse.y - 8) / (mainH - 16)) * (hi - lo);
      ctx.strokeStyle = '#475569'; ctx.setLineDash([2, 3]);
      ctx.beginPath(); ctx.moveTo(0, this.mouse.y); ctx.lineTo(this.plotW, this.mouse.y); ctx.moveTo(this.mouse.x, 0); ctx.lineTo(this.mouse.x, mainH); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#334155'; ctx.fillRect(this.plotW, this.mouse.y - 9, axisW, 18);
      ctx.fillStyle = '#fff'; ctx.fillText(f(p), this.plotW + 6, this.mouse.y);
    }
  }
}
