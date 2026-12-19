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
    this.tool = null; // 'hline' | 'trend' | 'rect' | 'ruler'
    this.drawings = []; // { tipo, p1: { t, preco }, p2?: { t, preco } }
    this.alerts = []; // preços com alerta (linha âmbar tracejada)
    this.draft = null;
    this.onDrawingsChange = null;
    this.onHover = null;
    let drag = null;
    const pos = (e) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    canvas.addEventListener('mousedown', (e) => {
      if (this.tool) {
        const pt = this.toData(pos(e));
        if (!pt) return;
        if (this.tool === 'hline') {
          this.addDrawing({ tipo: 'hline', p1: pt });
          return;
        }
        this.draft = { tipo: this.tool, p1: pt, p2: pt };
        return;
      }
      drag = { x: e.clientX, off: this.offset };
    });
    window.addEventListener('mouseup', (e) => {
      drag = null;
      if (this.draft) {
        const pt = this.toData(pos(e)) || this.draft.p2;
        const d = { ...this.draft, p2: pt };
        if (d.tipo === 'ruler') this.ruler = d; // régua fica na tela até o próximo clique ou Esc, não é salva
        else if (d.p1.t !== d.p2.t || d.p1.preco !== d.p2.preco) this.addDrawing(d);
        this.draft = null;
        this.draw();
      }
    });
    canvas.addEventListener('mousemove', (e) => {
      this.mouse = pos(e);
      if (drag) {
        const per = this.plotW / this.visible;
        this.offset = Math.max(0, Math.min(this.candles.length - 30, drag.off + Math.round((e.clientX - drag.x) / per)));
      }
      if (this.draft) this.draft.p2 = this.toData(this.mouse) || this.draft.p2;
      this.draw();
      this.onHover?.(this.candleAt(this.mouse.x));
    });
    canvas.addEventListener('mouseleave', () => {
      this.mouse = null;
      this.draw();
      this.onHover?.(null);
    });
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

  setTool(tool) {
    this.tool = tool;
    this.draft = null;
    if (tool !== 'ruler') this.ruler = null;
    this.cv.style.cursor = tool ? 'crosshair' : '';
    this.draw();
  }
  addDrawing(d) {
    this.drawings = [...this.drawings, d].slice(-50);
    this.onDrawingsChange?.(this.drawings);
    this.draw();
  }
  setDrawings(list) {
    this.drawings = Array.isArray(list) ? list : [];
    this.draw();
  }
  clearDrawings() {
    this.drawings = [];
    this.ruler = null;
    this.onDrawingsChange?.(this.drawings);
    this.draw();
  }
  setAlerts(precos) {
    this.alerts = precos || [];
    this.draw();
  }
  tfSec() {
    const c = this.candles;
    return c.length > 1 ? c.at(-1).t - c.at(-2).t : 60;
  }
  // tela -> dado (tempo e preço)
  toData({ x, y }) {
    const g = this.geom;
    if (!g || y > g.mainH || x > this.plotW) return null;
    const i = g.start + Math.floor(x / g.per);
    const c = this.candles;
    const t = i < c.length ? c[Math.max(0, i)].t : c.at(-1).t + (i - c.length + 1) * this.tfSec();
    const preco = g.hi - ((y - 8) / (g.mainH - 16)) * (g.hi - g.lo);
    return { t, preco: Number(preco.toFixed(this.decimals)) };
  }
  // dado -> índice fracionário da vela
  indexOf(t) {
    const c = this.candles;
    if (!c.length) return 0;
    if (t >= c.at(-1).t) return c.length - 1 + (t - c.at(-1).t) / this.tfSec();
    const i = c.findIndex((k) => k.t >= t);
    return i < 0 ? 0 : i;
  }
  candleAt(x) {
    const g = this.geom;
    if (!g || x == null || x > this.plotW) return null;
    const i = g.start + Math.floor(x / g.per);
    const c = this.candles[i];
    return c ? { ...c, prev: this.candles[i - 1]?.c ?? null } : null;
  }

  drawTools({ ctx, x, y }) {
    const xi = (t) => x(this.indexOf(t));
    const f = (n) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: this.decimals, maximumFractionDigits: this.decimals }).format(n);
    ctx.lineWidth = 1.4;
    for (const d of [...this.drawings, ...(this.draft && this.draft.tipo !== 'ruler' ? [this.draft] : [])]) {
      ctx.strokeStyle = '#a6e6ee';
      ctx.fillStyle = 'rgba(166,230,238,.08)';
      if (d.tipo === 'hline') {
        ctx.beginPath(); ctx.moveTo(0, y(d.p1.preco)); ctx.lineTo(this.plotW, y(d.p1.preco)); ctx.stroke();
        ctx.fillStyle = '#a6e6ee';
        ctx.fillText(f(d.p1.preco), 6, y(d.p1.preco) - 6);
      } else if (d.tipo === 'trend') {
        ctx.beginPath(); ctx.moveTo(xi(d.p1.t), y(d.p1.preco)); ctx.lineTo(xi(d.p2.t), y(d.p2.preco)); ctx.stroke();
      } else if (d.tipo === 'rect') {
        const x0 = Math.min(xi(d.p1.t), xi(d.p2.t));
        const y0 = Math.min(y(d.p1.preco), y(d.p2.preco));
        const w = Math.abs(xi(d.p2.t) - xi(d.p1.t));
        const h = Math.abs(y(d.p2.preco) - y(d.p1.preco));
        ctx.fillRect(x0, y0, w, h);
        ctx.strokeRect(x0, y0, w, h);
      }
    }
    // linhas de alerta
    ctx.setLineDash([2, 4]);
    ctx.strokeStyle = '#e2ad4f';
    for (const a of this.alerts) {
      ctx.beginPath(); ctx.moveTo(0, y(a)); ctx.lineTo(this.plotW, y(a)); ctx.stroke();
      ctx.fillStyle = '#e2ad4f';
      ctx.fillText(`alerta ${f(a)}`, 6, y(a) + 12);
    }
    ctx.setLineDash([]);
    // régua
    const r = this.draft?.tipo === 'ruler' ? this.draft : this.ruler;
    if (r) {
      const x1 = xi(r.p1.t);
      const x2 = xi(r.p2.t);
      const dp = r.p2.preco - r.p1.preco;
      const pc = r.p1.preco ? (dp / r.p1.preco) * 100 : 0;
      const velas = Math.round(this.indexOf(r.p2.t) - this.indexOf(r.p1.t));
      ctx.fillStyle = dp >= 0 ? 'rgba(60,207,145,.14)' : 'rgba(240,114,122,.14)';
      ctx.fillRect(Math.min(x1, x2), Math.min(y(r.p1.preco), y(r.p2.preco)), Math.abs(x2 - x1), Math.abs(y(r.p2.preco) - y(r.p1.preco)));
      const txt = `${dp >= 0 ? '+' : '−'}${f(Math.abs(dp))} (${pc >= 0 ? '+' : '−'}${Math.abs(pc).toFixed(2).replace('.', ',')}%) · ${Math.abs(velas)} velas`;
      const w = ctx.measureText(txt).width + 12;
      const tx = Math.min(this.plotW - w - 4, Math.max(4, x2 + 8));
      const ty = Math.max(14, y(r.p2.preco) - 10);
      ctx.fillStyle = 'rgba(5,20,26,.9)';
      ctx.fillRect(tx, ty - 10, w, 18);
      ctx.fillStyle = dp >= 0 ? '#3ccf91' : '#f0727a';
      ctx.fillText(txt, tx + 6, ty);
    }
    ctx.lineWidth = 1;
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

    this.geom = { start, end, per, lo, hi, mainH };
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

    this.drawTools({ ctx, x, y });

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
