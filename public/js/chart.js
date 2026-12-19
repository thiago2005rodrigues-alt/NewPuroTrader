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
    this.layers = { medias: true, zonas: true, rsi: true };
    this.projections = []; // { lado, entrada, stop, alvo, t0, t1, estado, tracejada, rotulo, destaque }
    this.colors = { up: '#3ccf91', down: '#f0727a', grid: '#10272f', txt: '#7d939a', ema20: '#c9a35a', ema50: '#6aa7d6', bg: '#0a1f27', zone: 'rgba(56,191,209,.11)', zoneEdge: 'rgba(56,191,209,.35)' };
    this.font = "11px Archivo, system-ui, sans-serif";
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

  setProjections(list) {
    this.projections = list || [];
    this.draw();
  }

  drawProjections({ ctx, start, end, per, x, y, lo, hi }) {
    if (!this.projections.length || !this.candles.length) return;
    const idxAt = (t) => {
      if (t == null) return null;
      const i = this.candles.findIndex((c) => c.t >= t - (this.candles[1] ? this.candles[1].t - this.candles[0].t : 60) + 1);
      return i < 0 ? this.candles.length - 1 : i;
    };
    const right = this.plotW;
    for (const p of this.projections) {
      const i0 = idxAt(p.t0);
      if (i0 == null || i0 >= end) continue;
      const x0 = i0 < start ? 0 : x(i0) - per / 2;
      const i1 = p.t1 != null ? idxAt(p.t1) : null;
      const x1 = i1 == null ? right : i1 < start ? -1 : Math.min(right, x(i1) + per / 2);
      if (x1 <= x0) continue;
      const clampY = (v) => Math.max(0, Math.min(this.H, y(v)));
      const band = (a, b, color) => {
        if (a == null || b == null) return;
        const ya = clampY(a);
        const yb = clampY(b);
        ctx.fillStyle = color;
        ctx.fillRect(x0, Math.min(ya, yb), x1 - x0, Math.max(1, Math.abs(yb - ya)));
      };
      const fade = p.estado && p.estado !== 'ativa' && p.estado !== 'virtual' ? 0.6 : 1;
      band(p.entrada, p.stop, `rgba(240,114,122,${0.13 * fade})`);
      band(p.entrada, p.alvo, `rgba(60,207,145,${0.13 * fade})`);
      const line = (v, color, dash) => {
        if (v == null || v < lo || v > hi) return;
        ctx.strokeStyle = color;
        ctx.lineWidth = p.destaque ? 2 : 1.2;
        ctx.setLineDash(dash);
        ctx.beginPath();
        ctx.moveTo(x0, y(v));
        ctx.lineTo(x1, y(v));
        ctx.stroke();
      };
      const dash = p.tracejada ? [6, 5] : [];
      line(p.entrada, '#e2ecef', dash);
      line(p.stop, '#f0727a', dash);
      line(p.alvo, '#3ccf91', dash);
      ctx.setLineDash([]);
      ctx.lineWidth = 1;
      if (p.rotulo) {
        const ty = Math.max(12, Math.min(this.H - 30, y(p.entrada) - 8));
        ctx.font = this.font;
        const w = ctx.measureText(p.rotulo).width + 10;
        ctx.fillStyle = 'rgba(5,20,26,.85)';
        ctx.fillRect(x0 + 4, ty - 8, w, 16);
        ctx.fillStyle = p.tracejada ? '#a3b5bb' : p.estado === 'stop' ? '#f0727a' : p.estado === 'alvo' ? '#3ccf91' : '#e2ecef';
        ctx.fillText(p.rotulo, x0 + 9, ty);
      }
    }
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
    const rsiH = this.layers.rsi ? Math.max(70, H * 0.18) : 0;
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
    hi += pad + (hi - lo) * (W > 760 ? 0.22 : 0.3); // espaço para o painel flutuante
    lo -= pad;
    const y = (p) => 8 + ((hi - p) / (hi - lo)) * (mainH - 16);
    // espaço livre à direita da última vela, onde ficam os rótulos das zonas
    this.gap = W > 760 ? 120 : 64;
    const per = (this.plotW - this.gap) / this.visible;
    const x = (i) => (i - start) * per + per / 2;
    const nf = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: this.decimals, maximumFractionDigits: this.decimals });
    const f = (n) => nf.format(n);

    // grade + eixo de preço
    ctx.font = this.font;
    ctx.textBaseline = 'middle';
    for (let k = 0; k <= 6; k++) {
      const p = lo + ((hi - lo) * k) / 6;
      ctx.strokeStyle = this.colors.grid;
      ctx.beginPath(); ctx.moveTo(0, y(p)); ctx.lineTo(this.plotW, y(p)); ctx.stroke();
      ctx.fillStyle = this.colors.txt;
      ctx.fillText(f(p), this.plotW + 6, y(p));
    }

    // zonas SNR
    if (a?.zonas && this.layers.zonas) {
      const labels = [];
      for (const z of [...a.zonas].sort((p, q) => q.forca - p.forca)) {
        if (z.hi < lo || z.lo > hi) continue;
        const firstIdx = Math.max(start, this.candles.findIndex((c) => c.t >= z.desde));
        const zx = firstIdx >= 0 ? x(firstIdx) - per / 2 : 0;
        const zh = Math.max(2, y(z.lo) - y(z.hi));
        ctx.fillStyle = this.colors.zone;
        ctx.fillRect(zx, y(z.hi), this.plotW - zx, zh);
        ctx.fillStyle = this.colors.zoneEdge;
        ctx.fillRect(zx, z.papel === 'suporte' ? y(z.hi) : y(z.lo) - 1, this.plotW - zx, 1);
        const ly = y(z.hi) + zh / 2;
        if (!labels.some((v) => Math.abs(v - ly) < 13)) {
          labels.push(ly);
          ctx.fillStyle = z.papel === 'suporte' ? '#3ccf91' : '#f0727a';
          const name = this.gap >= 100 ? (z.papel === 'suporte' ? 'Suporte' : 'Resistência') : z.papel === 'suporte' ? 'S' : 'R';
          ctx.fillText(`${name} ${z.toques}×${z.flip ? ' ↺' : ''}`, this.plotW - this.gap + 8, ly);
        }
      }
    }

    // projeções congeladas (operações) e o cenário favorecido atual (tracejado)
    this.drawProjections({ ctx, start, end, per, x, y, lo, hi });

    // velas
    view.forEach((c, k) => {
      const i = start + k;
      const up = c.c >= c.o;
      ctx.strokeStyle = ctx.fillStyle = up ? this.colors.up : this.colors.down;
      ctx.beginPath(); ctx.moveTo(x(i), y(c.h)); ctx.lineTo(x(i), y(c.l)); ctx.stroke();
      const bw = Math.max(1, per * 0.7);
      const top = y(Math.max(c.o, c.c));
      const bh = Math.max(1, Math.abs(y(c.o) - y(c.c)));
      if (up && bw > 3) {
        // alta = vela vazada, baixa = vela cheia (não depende só de cor)
        ctx.fillStyle = this.colors.bg;
        ctx.fillRect(x(i) - bw / 2, top, bw, bh);
        ctx.strokeRect(x(i) - bw / 2 + 0.5, top + 0.5, bw - 1, Math.max(0, bh - 1));
      } else ctx.fillRect(x(i) - bw / 2, top, bw, bh);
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
    if (this.layers.medias) {
      line(a?.series?.ema20, this.colors.ema20);
      line(a?.series?.ema50, this.colors.ema50);
    }

    // pivôs
    if (a?.swings) {
      const idxOf = new Map(this.candles.map((c, i) => [c.t, i]));
      ctx.fillStyle = '#7d939a';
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
    ctx.fillStyle = '#05141a';
    ctx.fillText(f(lastC.c), this.plotW + 6, y(lastC.c));

    // RSI
    const top = mainH + 14;
    const ry = (v) => top + ((100 - v) / 100) * rsiH;
    ctx.strokeStyle = this.colors.grid;
    if (rsiH) ctx.strokeRect(0, top, this.plotW, rsiH);
    ctx.fillStyle = this.colors.txt;
    for (const lvl of rsiH ? [70, 30] : []) {
      ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(0, ry(lvl)); ctx.lineTo(this.plotW, ry(lvl)); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillText(String(lvl), this.plotW + 6, ry(lvl));
    }
    const r = rsiH ? a?.series?.rsi : null;
    if (r) {
      ctx.strokeStyle = '#38bfd1'; ctx.beginPath();
      let s = false;
      for (let i = start; i < Math.min(end, r.length); i++) { if (r[i] == null) continue; s ? ctx.lineTo(x(i), ry(r[i])) : (ctx.moveTo(x(i), ry(r[i])), (s = true)); }
      ctx.stroke();
      if (a.rsi != null) ctx.fillText(`RSI(14) ${a.rsi.toFixed(1)}`, 6, top + 10);
    }

    // eixo do tempo
    ctx.fillStyle = this.colors.txt;
    const step = Math.max(1, Math.ceil(90 / per));
    const tfSec = this.candles.length > 1 ? this.candles.at(-1).t - this.candles.at(-2).t : 60;
    const fmtT = new Intl.DateTimeFormat('pt-BR', tfSec >= 14400 ? { day: '2-digit', month: 'short' } : { hour: '2-digit', minute: '2-digit' });
    ctx.textAlign = 'center';
    for (let i = start + step; i < end; i += step) ctx.fillText(fmtT.format(new Date(this.candles[i].t * 1000)), x(i), H - 8);
    ctx.textAlign = 'left';

    // mira
    if (this.mouse && this.mouse.y < mainH && this.mouse.x < this.plotW) {
      const p = hi - ((this.mouse.y - 8) / (mainH - 16)) * (hi - lo);
      ctx.strokeStyle = '#24505b'; ctx.setLineDash([2, 3]);
      ctx.beginPath(); ctx.moveTo(0, this.mouse.y); ctx.lineTo(this.plotW, this.mouse.y); ctx.moveTo(this.mouse.x, 0); ctx.lineTo(this.mouse.x, mainH); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#0e7f8f'; ctx.fillRect(this.plotW, this.mouse.y - 9, axisW, 18);
      ctx.fillStyle = '#fff'; ctx.fillText(f(p), this.plotW + 6, this.mouse.y);
    }
  }
}
