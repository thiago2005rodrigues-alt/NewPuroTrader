// Gráfico em degraus (SVG) com dica pelo mouse, toque e setas.
import { inicioDiaBrasilia } from '../agentes.js';
import { hhmm, fmtMoeda } from '../estado.js';

// ---------- gráfico em degraus (SVG) com dica pelo mouse, toque e setas ----------
export function grafico(el, pontos, { modo = 'resultado', moeda }) {
  const serie = pontos.length ? pontos : [{ t: inicioDiaBrasilia(), v: 0 }];
  const W = 600;
  const H = 200;
  const pad = 14;
  const vs = serie.map((p) => p.v);
  const mn = Math.min(0, ...vs);
  const mx = Math.max(0, ...vs);
  const t0 = serie[0].t;
  const t1 = Math.max(serie.at(-1).t, t0 + 60e3);
  const x = (t) => pad + ((t - t0) / (t1 - t0)) * (W - pad * 2);
  const y = (v) => H - pad - ((v - mn) / (mx - mn || 1)) * (H - pad * 2);
  let d = `M${x(serie[0].t)},${y(serie[0].v)}`;
  for (let i = 1; i < serie.length; i++) d += ` H${x(serie[i].t)} V${y(serie[i].v)}`;
  d += ` H${W - pad}`;
  const neg = modo === 'drawdown' || serie.at(-1).v < 0;
  const cor = neg ? '#f0727a' : '#3ccf91';
  const area = `${d} V${y(0)} H${x(serie[0].t)} Z`;
  const gid = `g${Math.random().toString(36).slice(2, 7)}`;
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id="${gid}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${cor}" stop-opacity=".5"/><stop offset="1" stop-color="${cor}" stop-opacity="0"/></linearGradient>
    <filter id="${gid}f"><feGaussianBlur stdDeviation="3"/></filter></defs>
    <line x1="${pad}" x2="${W - pad}" y1="${y(0)}" y2="${y(0)}" stroke="#2a4048" stroke-dasharray="4 5"/>
    <path d="${area}" fill="url(#${gid})"/>
    <path d="${d}" fill="none" stroke="${cor}" stroke-width="5" opacity=".35" filter="url(#${gid}f)"/>
    <path d="${d}" fill="none" stroke="${cor}" stroke-width="2.2" vector-effect="non-scaling-stroke"/>
    <line class="mira" x1="0" x2="0" y1="${pad}" y2="${H - pad}" stroke="#a3b5bb" stroke-dasharray="3 4" visibility="hidden"/>
    <circle class="pt" r="5" fill="${cor}" stroke="#04141a" stroke-width="2" visibility="hidden"/>
  </svg><span class="tip" hidden></span><span class="eixo" style="left:0">${hhmm(t0)}</span><span class="eixo" style="left:50%;transform:translateX(-50%)">BRT</span><span class="eixo" style="right:0">${hhmm(t1)}</span>`;
  el.tabIndex = 0;
  el.setAttribute('role', 'img');
  el.setAttribute(
    'aria-label',
    `${modo === 'drawdown' ? 'Rebaixamento' : 'Resultado acumulado'} do dia: ${fmtMoeda(serie.at(-1).v, moeda)} com ${serie.length - 1} lançamentos. Use as setas para percorrer.`,
  );
  const tip = el.querySelector('.tip');
  const mira = el.querySelector('.mira');
  const pt = el.querySelector('.pt');
  let idx = serie.length - 1;
  const mostrar = (i) => {
    idx = Math.max(0, Math.min(serie.length - 1, i));
    const p = serie[idx];
    const px = x(p.t);
    mira.setAttribute('x1', px);
    mira.setAttribute('x2', px);
    pt.setAttribute('cx', px);
    pt.setAttribute('cy', y(p.v));
    mira.setAttribute('visibility', 'visible');
    pt.setAttribute('visibility', 'visible');
    tip.hidden = false;
    tip.style.left = `${(px / W) * 100}%`;
    tip.style.top = `${(y(p.v) / H) * 100}%`;
    tip.innerHTML = `${hhmm(p.t)} BRT · ${modo === 'drawdown' ? 'Rebaixamento' : 'Realizado'}<b class="${p.v < 0 ? 'down' : ''}">${fmtMoeda(p.v, moeda)}</b>`;
  };
  const esconder = () => {
    tip.hidden = true;
    mira.setAttribute('visibility', 'hidden');
    pt.setAttribute('visibility', 'hidden');
  };
  el.onpointermove = (e) => {
    const r = el.getBoundingClientRect();
    const tx = t0 + ((((e.clientX - r.left) / r.width) * W - pad) / (W - pad * 2)) * (t1 - t0);
    let best = 0;
    for (let i = 0; i < serie.length; i++) if (serie[i].t <= tx) best = i;
    mostrar(best);
  };
  el.onpointerleave = esconder;
  el.onblur = esconder;
  el.onkeydown = (e) => {
    if (e.key === 'ArrowLeft') mostrar(idx - 1);
    else if (e.key === 'ArrowRight') mostrar(idx + 1);
    else if (e.key === 'Home') mostrar(0);
    else if (e.key === 'End') mostrar(serie.length - 1);
    else return;
    e.preventDefault();
  };
}
