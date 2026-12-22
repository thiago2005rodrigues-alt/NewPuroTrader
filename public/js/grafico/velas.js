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
    this.colors = {
      up: '#3ccf91',
      down: '#f0727a',
      grid: '#10272f',
      txt: '#7d939a',
      ema20: '#c9a35a',
      ema50: '#6aa7d6',
      bg: '#0a1f27',
      zone: 'rgba(56,191,209,.11)',
      zoneEdge: 'rgba(56,191,209,.35)',
    };
    this.font = '11px Archivo, system-ui, sans-serif';
    new ResizeObserver(() => this.resize()).observe(canvas);
    // o HUD flutuante ocupa o topo do gráfico: o desenho reserva essa faixa para as velas não ficarem embaixo dele
    this.hud = canvas.parentElement?.querySelector('.hud') || null;
    this.hudReserve = 0;
    if (this.hud) new ResizeObserver(() => this.measureHud()).observe(this.hud);
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.visible = Math.max(30, Math.min(500, Math.round(this.visible * (e.deltaY > 0 ? 1.1 : 0.9))));
        this.draw();
      },
      { passive: false },
    );
    this.tool = null; // 'hline' | 'trend' | 'rect' | 'ruler'
    this.drawings = []; // { tipo, p1: { t, preco }, p2?: { t, preco } }
    this.alerts = []; // preços com alerta (linha âmbar tracejada)
    this.draft = null;
    this.onDrawingsChange = null;
    this.onHover = null;
    // Minha análise: { lado, entrada, stop, alvo } com linhas arrastáveis
    this.plano = null;
    this.onPlanoChange = null;
    this.onToolEnd = null;
    let dragLine = null;
    let dragProj = null; // { item, campo } linha de posição/ordem sendo arrastada (Mesa)
    this.onProjDrag = null;
    this.onDraw = null;
    this.marks = [];
    this.eventos = []; // calendário econômico: { t (s), rotulo, impacto }
    this.projHits = [];
    let drag = null;
    const pos = (e) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    canvas.addEventListener('mousedown', (e) => {
      if (e.button) return; // o botão direito abre o menu, não arrasta
      const ph = this.projHit(pos(e).y);
      if (ph) {
        dragProj = ph;
        return;
      }
      const hit = this.planoHit(pos(e).y);
      if (hit) {
        dragLine = hit;
        return;
      }
      if (this.tool === 'analise') {
        const pt = this.toData(pos(e));
        if (pt) this.marcarPlano(pt.preco);
        return;
      }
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
      if (dragProj) {
        const d = dragProj;
        dragProj = null;
        if (d.novo != null && d.novo !== d.item[d.campo]) this.onProjDrag?.(d.item, d.campo, d.novo);
        this.draw();
      }
      if (dragLine) {
        dragLine = null;
        this.onPlanoChange?.(this.plano, { fim: true });
      }
      if (this.draft) {
        const pt = this.toData(pos(e)) || this.draft.p2;
        const d = { ...this.draft, p2: pt };
        if (d.tipo === 'ruler')
          this.ruler = d; // régua fica na tela até o próximo clique ou Esc, não é salva
        else if (d.p1.t !== d.p2.t || d.p1.preco !== d.p2.preco) this.addDrawing(d);
        this.draft = null;
        this.draw();
      }
    });
    canvas.addEventListener('mousemove', (e) => {
      this.mouse = pos(e);
      if (dragProj) {
        const pt = this.toData(this.mouse);
        if (pt) dragProj.novo = pt.preco;
      } else if (dragLine) {
        const pt = this.toData(this.mouse);
        if (pt) {
          this.plano = { ...this.plano, [dragLine]: pt.preco };
          this.onPlanoChange?.(this.plano, { fim: false });
        }
      } else if (!this.tool) this.cv.style.cursor = this.planoHit(this.mouse.y) || this.projHit(this.mouse.y) ? 'ns-resize' : '';
      this._dragProj = dragProj;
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
    canvas.addEventListener('dblclick', () => {
      this.offset = 0;
      this.visible = 120;
      this.draw();
    });
  }

  measureHud() {
    const h = this.hud;
    const flutua = h && h.offsetParent && getComputedStyle(h).position === 'absolute';
    const r = flutua ? h.offsetTop + h.offsetHeight + 6 : 0;
    if (r !== this.hudReserve) {
      this.hudReserve = r;
      this.draw();
    }
  }

  resize() {
    this.measureHud();
    const dpr = window.devicePixelRatio || 1;
    const { width, height } = this.cv.getBoundingClientRect();
    if (width === this.W && height === this.H && this.cv.width === Math.round(width * dpr)) return; // nada mudou
    this.cv.width = width * dpr;
    this.cv.height = height * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.W = width;
    this.H = height;
    this.drawNow(); // mudar o tamanho limpa o canvas: desenha no mesmo quadro para não piscar
  }

  // ---------- Minha análise ----------
  // Cliques em ordem: entrada, stop e alvo. O lado sai do stop (abaixo da entrada = compra) se não foi escolhido.
  marcarPlano(preco) {
    const p = { ...(this.plano || {}) };
    if (p.entrada == null || (p.stop != null && p.alvo != null)) {
      Object.assign(p, { entrada: preco, stop: null, alvo: null });
      if (!this.ladoFixo) p.lado = null;
    } else if (p.stop == null) {
      p.stop = preco;
      if (!this.ladoFixo) p.lado = preco < p.entrada ? 'compra' : 'venda';
    } else p.alvo = preco;
    this.plano = p;
    this.onPlanoChange?.(p, { fim: true });
    if (p.alvo != null) this.onToolEnd?.('analise');
    this.draw();
  }
  projHit(yPx) {
    if (yPx == null) return null;
    let best = null;
    for (const h of this.projHits) {
      const d = Math.abs(h.y - yPx);
      if (d <= 6 && (!best || d < best.d)) best = { ...h, d };
    }
    return best ? { item: best.item, campo: best.campo } : null;
  }
  // centraliza a vela do horário t e marca com uma faixa (usado pelo "Ver no gráfico" dos Estudos)
  jumpTo(t) {
    if (!this.candles.length || !t) return;
    const i = Math.round(this.indexOf(t));
    this.offset = Math.max(0, Math.min(this.candles.length - 30, this.candles.length - 1 - i - Math.floor(this.visible / 2)));
    this.highlightT = t;
    this.draw();
  }
  setPlano(p) {
    this.plano = p;
    this.draw();
  }
  planoHit(yPx) {
    const p = this.plano;
    const g = this.geom;
    if (!p || !g || yPx == null) return null;
    const y = (v) => 8 + ((g.hi - v) / (g.hi - g.lo)) * (g.mainH - 16);
    for (const k of ['entrada', 'stop', 'alvo']) if (p[k] != null && Math.abs(y(p[k]) - yPx) <= 6) return k;
    return null;
  }
  drawPlano({ ctx, y }) {
    const p = this.plano;
    if (!p || p.entrada == null) return;
    const f = (n) =>
      new Intl.NumberFormat('pt-BR', { minimumFractionDigits: this.decimals, maximumFractionDigits: this.decimals }).format(n);
    const x0 = this.plotW * 0.55;
    if (p.stop != null) {
      ctx.fillStyle = 'rgba(240,114,122,.14)';
      ctx.fillRect(x0, Math.min(y(p.entrada), y(p.stop)), this.plotW - x0, Math.abs(y(p.stop) - y(p.entrada)));
    }
    if (p.alvo != null) {
      ctx.fillStyle = 'rgba(60,207,145,.14)';
      ctx.fillRect(x0, Math.min(y(p.entrada), y(p.alvo)), this.plotW - x0, Math.abs(y(p.alvo) - y(p.entrada)));
    }
    const linha = (v, cor, rotulo) => {
      if (v == null) return;
      ctx.strokeStyle = cor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, y(v));
      ctx.lineTo(this.plotW, y(v));
      ctx.stroke();
      const txt = `${rotulo} ${f(v)}`;
      const w = ctx.measureText(txt).width + 14;
      const lx = Math.max(4, this.plotW - (this.gap || 0) - w - 8); // perto do eixo, longe do HUD
      ctx.fillStyle = cor;
      ctx.fillRect(lx, y(v) - 9, w, 18);
      ctx.fillStyle = '#05141a';
      ctx.fillText(txt, lx + 7, y(v));
      // alça de arrastar
      ctx.fillRect(x0 - 4, y(v) - 4, 8, 8);
      ctx.strokeStyle = '#05141a';
      ctx.lineWidth = 1;
      ctx.strokeRect(x0 - 4, y(v) - 4, 8, 8);
    };
    const lado = p.lado === 'venda' ? 'Venda' : p.lado === 'compra' ? 'Compra' : 'Entrada';
    linha(p.entrada, '#e2ecef', `Minha ${lado.toLowerCase() === 'entrada' ? 'entrada' : lado.toLowerCase()}`);
    linha(p.stop, '#f0727a', 'Stop');
    linha(p.alvo, '#3ccf91', 'Alvo');
    ctx.lineWidth = 1;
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
    const f = (n) =>
      new Intl.NumberFormat('pt-BR', { minimumFractionDigits: this.decimals, maximumFractionDigits: this.decimals }).format(n);
    ctx.lineWidth = 1.4;
    for (const d of [...this.drawings, ...(this.draft && this.draft.tipo !== 'ruler' ? [this.draft] : [])]) {
      ctx.strokeStyle = '#a6e6ee';
      ctx.fillStyle = 'rgba(166,230,238,.08)';
      if (d.tipo === 'hline') {
        ctx.beginPath();
        ctx.moveTo(0, y(d.p1.preco));
        ctx.lineTo(this.plotW, y(d.p1.preco));
        ctx.stroke();
        ctx.fillStyle = '#a6e6ee';
        ctx.fillText(f(d.p1.preco), 6, y(d.p1.preco) - 6);
      } else if (d.tipo === 'trend') {
        ctx.beginPath();
        ctx.moveTo(xi(d.p1.t), y(d.p1.preco));
        ctx.lineTo(xi(d.p2.t), y(d.p2.preco));
        ctx.stroke();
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
      ctx.beginPath();
      ctx.moveTo(0, y(a));
      ctx.lineTo(this.plotW, y(a));
      ctx.stroke();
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

  // partes da data no fuso de Brasília, com cache por horário (o eixo é redesenhado a cada quadro)
  localParts(t) {
    this._dt ||= new Map();
    let v = this._dt.get(t);
    if (!v) {
      this._fmtParts ||= new Intl.DateTimeFormat('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      });
      const o = Object.fromEntries(this._fmtParts.formatToParts(new Date(t * 1000)).map((p) => [p.type, p.value]));
      v = {
        dia: `${o.month}-${o.day}`,
        mes: o.month.replace('.', ''),
        d: String(Number(o.day)),
        wd: o.weekday.replace('.', ''),
        hh: o.hour,
        mm: o.minute,
        min: Number(o.hour) * 60 + Number(o.minute),
      };
      if (this._dt.size > 5000) this._dt.clear();
      this._dt.set(t, v);
    }
    return v;
  }

  drawTimeAxis({ ctx, start, end, per, x, H }) {
    const c = this.candles;
    if (end - start < 2) return;
    const tfSec = this.tfSec();
    const MIN_PX = 74;
    const placed = [];
    const livre = (px, w) =>
      px - w / 2 > 2 && px + w / 2 < this.plotW - 2 && placed.every(([a, b]) => px + w / 2 + 10 < a || px - w / 2 - 10 > b);
    const put = (px, txt, destaque) => {
      ctx.font = destaque ? `600 ${this.font.replace(/^\d+px/, '11px')}` : this.font;
      const w = ctx.measureText(txt).width;
      if (!livre(px, w)) return false;
      placed.push([px - w / 2, px + w / 2]);
      ctx.fillStyle = destaque ? '#e2ecef' : this.colors.txt;
      ctx.fillText(txt, px, H - 8);
      return true;
    };
    ctx.textAlign = 'center';
    const diario = tfSec >= 86400;
    // 1) datas (mudança de dia; no D1, mudança de mês)
    for (let i = start + 1; i < end; i++) {
      const a = this.localParts(c[i - 1].t);
      const b = this.localParts(c[i].t);
      if (diario ? a.mes !== b.mes : a.dia !== b.dia) put(x(i), diario ? b.mes : `${b.wd} ${b.d}`, true);
    }
    // 2) horários redondos: o menor passo que deixa pelo menos MIN_PX entre rótulos
    const PASSOS = diario ? [1, 2, 5, 7, 10, 15].map((d) => d * 1440) : [5, 15, 30, 60, 120, 180, 240, 360, 720];
    const velasPorPx = 1 / per;
    const passo = PASSOS.find((m) => (m * 60) / tfSec >= MIN_PX * velasPorPx) || PASSOS.at(-1);
    let regulares = 0;
    for (let i = start; i < end; i++) {
      const p = this.localParts(c[i].t);
      const ok = diario ? Number(p.d) % (passo / 1440) === 0 || passo / 1440 === 1 : p.min % passo === 0;
      if (ok && put(x(i), diario ? p.d : `${p.hh}:${p.mm}`, false)) regulares++;
    }
    // 3) dados com horário fora do redondo (ex.: velas de 4 h começando à 1h): cai para espaçamento por velas
    if (regulares < 2) {
      const step = Math.max(1, Math.ceil(MIN_PX / per));
      for (let i = start + step; i < end; i += step) {
        const p = this.localParts(c[i].t);
        put(x(i), diario ? p.d : `${p.hh}:${p.mm}`, false);
      }
    }
    ctx.textAlign = 'left';
    ctx.font = this.font;
  }

  // marcas de entrada (triângulo) e saída (círculo verde ou vermelho) nas velas das operações
  drawMarks({ ctx, x, y, start, end, per, mainH }) {
    const c = this.candles;
    if (this.highlightT) {
      const i = Math.round(this.indexOf(this.highlightT));
      if (i >= start && i < end) {
        ctx.fillStyle = 'rgba(166,230,238,.10)';
        ctx.fillRect(x(i) - per / 2, 0, per, mainH);
      }
    }
    for (const m of this.marks || []) {
      if (!m.t) continue;
      const i = Math.round(this.indexOf(m.t));
      if (i < start || i >= end || c[i] == null) continue;
      const px = x(i);
      const py = y(m.preco);
      if (m.tipo === 'entrada') {
        const up = m.lado === 'compra';
        ctx.fillStyle = up ? '#3ccf91' : '#f0727a';
        ctx.beginPath();
        const yy = up ? y(c[i].l) + 10 : y(c[i].h) - 10;
        ctx.moveTo(px, up ? yy - 6 : yy + 6);
        ctx.lineTo(px - 5, up ? yy + 3 : yy - 3);
        ctx.lineTo(px + 5, up ? yy + 3 : yy - 3);
        ctx.fill();
      } else {
        ctx.strokeStyle = '#05141a';
        ctx.fillStyle = m.ok ? '#3ccf91' : '#f0727a';
        ctx.beginPath();
        ctx.arc(px, py, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
  }

  // eventos de alto impacto do calendário como linhas verticais (inclusive no futuro, à direita da última vela)
  drawEventos({ ctx, x, start, mainH }) {
    if (!this.eventos?.length || !this.candles.length) return;
    ctx.save();
    ctx.font = this.font;
    const usados = [];
    for (const e of this.eventos) {
      const px = x(this.indexOf(e.t));
      if (px < 0 || px > this.plotW || this.indexOf(e.t) < start) continue;
      ctx.strokeStyle = e.impacto === 'alto' ? 'rgba(226,173,79,.75)' : 'rgba(226,173,79,.35)';
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, mainH);
      ctx.stroke();
      ctx.setLineDash([]);
      if (e.impacto !== 'alto') continue;
      const txt = e.rotulo.length > 22 ? `${e.rotulo.slice(0, 21)}…` : e.rotulo;
      const w = ctx.measureText(txt).width + 10;
      const lx = Math.min(this.plotW - w - 2, px + 3);
      if (usados.some(([a, b]) => lx < b + 6 && lx + w > a - 6)) continue; // rótulo não cobre outro
      usados.push([lx, lx + w]);
      const ly = mainH - 22;
      ctx.fillStyle = 'rgba(5,20,26,.88)';
      ctx.fillRect(lx, ly - 8, w, 16);
      ctx.fillStyle = '#e2ad4f';
      ctx.fillText(txt, lx + 5, ly);
    }
    ctx.restore();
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
    this.projHits = [];
    for (const p0 of this.projections) {
      const dp = this._dragProj;
      const p = dp && dp.item === p0 && dp.novo != null ? { ...p0, [dp.campo]: dp.novo } : p0;
      if (p.arrastavel) {
        const campos = p.tipo === 'ordem' ? ['entrada', 'stop', 'alvo'] : ['stop', 'alvo'];
        for (const c of campos) if (p[c] != null) this.projHits.push({ item: p0, campo: c, y: y(p[c]) });
      }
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
      if (p.arrastavel) {
        // etiquetas de preço nas linhas arrastáveis (stop e alvo à direita)
        ctx.font = this.font;
        for (const [c, cor, nome] of [
          ['stop', '#f0727a', 'Stop'],
          ['alvo', '#3ccf91', 'Alvo'],
        ]) {
          if (p[c] == null || p[c] < lo || p[c] > hi) continue;
          const txt = `${nome} ${new Intl.NumberFormat('pt-BR', { minimumFractionDigits: this.decimals, maximumFractionDigits: this.decimals }).format(p[c])}`;
          const w = ctx.measureText(txt).width + 10;
          ctx.fillStyle = cor;
          ctx.fillRect(right - w - 4, y(p[c]) - 8, w, 16);
          ctx.fillStyle = '#05141a';
          ctx.fillText(txt, right - w + 1, y(p[c]));
        }
      }
      if (p.rotulo) {
        const ty = Math.max(12, Math.min(this.H - 30, y(p.entrada) - 8));
        ctx.font = this.font;
        const w = ctx.measureText(p.rotulo).width + 10;
        const rx = Math.max(4, Math.min(x0 + 4, this.plotW - w - 4)); // nunca corta na borda do gráfico
        ctx.fillStyle = 'rgba(5,20,26,.85)';
        ctx.fillRect(rx, ty - 8, w, 16);
        ctx.fillStyle =
          p.pnl != null
            ? p.pnl >= 0
              ? '#3ccf91'
              : '#f0727a'
            : p.tracejada
              ? '#a3b5bb'
              : p.estado === 'stop'
                ? '#f0727a'
                : p.estado === 'alvo'
                  ? '#3ccf91'
                  : '#e2ecef';
        ctx.fillText(p.rotulo, rx + 5, ty);
      }
    }
  }

  setData(candles, analysis, decimals) {
    this.candles = candles;
    if (analysis) this.analysis = analysis;
    if (decimals != null) this.decimals = decimals;
    this.draw();
  }

  // Redesenho agrupado por quadro: vários eventos no mesmo quadro (tick, mouse, dados) viram um desenho só
  draw() {
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => {
      this._raf = 0;
      this.drawNow();
    });
  }

  drawNow() {
    if (this._raf) {
      cancelAnimationFrame(this._raf);
      this._raf = 0;
    }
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
    hi += pad;
    lo -= pad;
    // faixa do HUD flutuante (em px) convertida em preço: nenhuma vela fica embaixo dele
    const reserva = Math.min(this.hudReserve || 0, mainH * 0.45);
    if (reserva) hi += ((hi - lo) * reserva) / Math.max(60, mainH - 16 - reserva);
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
      ctx.beginPath();
      ctx.moveTo(0, y(p));
      ctx.lineTo(this.plotW, y(p));
      ctx.stroke();
      ctx.fillStyle = this.colors.txt;
      ctx.fillText(f(p), this.plotW + 6, y(p));
    }

    // zonas SNR
    if (a?.zonas && this.layers.zonas) {
      const labels = [];
      for (const z of [...a.zonas].sort((p, q) => q.forca - p.forca)) {
        if (z.hi < lo || z.lo > hi) continue;
        const firstIdx = Math.max(
          start,
          this.candles.findIndex((c) => c.t >= z.desde),
        );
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
      ctx.beginPath();
      ctx.moveTo(x(i), y(c.h));
      ctx.lineTo(x(i), y(c.l));
      ctx.stroke();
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
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      let started = false;
      for (let i = start; i < Math.min(end, arr.length); i++) {
        if (arr[i] == null) continue;
        if (!started) {
          ctx.moveTo(x(i), y(arr[i]));
          started = true;
        } else ctx.lineTo(x(i), y(arr[i]));
      }
      ctx.stroke();
      ctx.lineWidth = 1;
    };
    if (this.layers.medias) {
      line(a?.series?.ema20, this.colors.ema20);
      line(a?.series?.ema50, this.colors.ema50);
    }

    // pivôs
    if (a?.swings) {
      const idxOf = new Map(this.candles.map((c, i) => [c.t, i]));
      ctx.fillStyle = '#7d939a';
      for (const s of a.swings.highs) {
        const i = idxOf.get(s.t);
        if (i >= start && i < end) ctx.fillText('▼', x(i) - 4, y(s.price) - 8);
      }
      for (const s of a.swings.lows) {
        const i = idxOf.get(s.t);
        if (i >= start && i < end) ctx.fillText('▲', x(i) - 4, y(s.price) + 9);
      }
    }

    this.drawTools({ ctx, x, y });
    this.drawPlano({ ctx, y });
    this.drawMarks({ ctx, x, y, start, end, per, mainH });
    this.drawEventos({ ctx, x, start, end, mainH });

    // linha do último preço
    const lastC = this.candles.at(-1);
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = lastC.c >= lastC.o ? this.colors.up : this.colors.down;
    ctx.beginPath();
    ctx.moveTo(0, y(lastC.c));
    ctx.lineTo(this.plotW, y(lastC.c));
    ctx.stroke();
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
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(0, ry(lvl));
      ctx.lineTo(this.plotW, ry(lvl));
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillText(String(lvl), this.plotW + 6, ry(lvl));
    }
    const r = rsiH ? a?.series?.rsi : null;
    if (r) {
      ctx.strokeStyle = '#38bfd1';
      ctx.beginPath();
      let s = false;
      for (let i = start; i < Math.min(end, r.length); i++) {
        if (r[i] == null) continue;
        s ? ctx.lineTo(x(i), ry(r[i])) : (ctx.moveTo(x(i), ry(r[i])), (s = true));
      }
      ctx.stroke();
      if (a.rsi != null) ctx.fillText(`RSI(14) ${a.rsi.toFixed(1)}`, 6, top + 10);
    }

    // eixo do tempo (horário de Brasília): rótulos em horários redondos e, quando o dia muda, a data em destaque
    this.drawTimeAxis({ ctx, start, end, per, x, H });

    this.yOf = y;
    this.onDraw?.({ y, plotW: this.plotW, lo, hi, mainH });

    // mira
    if (this.mouse && this.mouse.y < mainH && this.mouse.x < this.plotW) {
      const p = hi - ((this.mouse.y - 8) / (mainH - 16)) * (hi - lo);
      ctx.strokeStyle = '#24505b';
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(0, this.mouse.y);
      ctx.lineTo(this.plotW, this.mouse.y);
      ctx.moveTo(this.mouse.x, 0);
      ctx.lineTo(this.mouse.x, mainH);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#0e7f8f';
      ctx.fillRect(this.plotW, this.mouse.y - 9, axisW, 18);
      ctx.fillStyle = '#fff';
      ctx.fillText(f(p), this.plotW + 6, this.mouse.y);
    }
  }
}
