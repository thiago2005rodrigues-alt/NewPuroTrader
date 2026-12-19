// Carrossel de notícias em loop contínuo.
// Trilho duplicado + animação CSS de translateX(0 → −50%): quando a primeira metade sai, a segunda está no mesmo lugar.
// Pausa com mouse/foco (CSS) e com o botão Pausar. Com prefers-reduced-motion vira rolagem manual com setas.
import { fillToMinimum } from './prefs.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : null);
const DIR = { alta: ['up', '▲ Alta'], baixa: ['down', '▼ Baixa'], neutro: ['muted', '• Neutra'] };
const SECONDS_PER_CARD = 7;

export const PLACEHOLDER = '<span class="cn-ph"><img src="/assets/logo.svg" alt="" width="34" height="34" /></span>';

function card(n, fmtTime, dup) {
  const url = safeUrl(n.url);
  const [cls, label] = DIR[n.direcao] || DIR.neutro;
  const img = safeUrl(n.imagem)
    ? `<img class="news-img" src="${esc(n.imagem)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" width="112" height="112" />`
    : PLACEHOLDER;
  const resumo = n.resumo || n.porque || '';
  const inner = `
    <span class="cn-img">${img}</span>
    <span class="cn-body">
      <span class="cn-title">${esc(n.titulo)}</span>
      <span class="cn-sum">${esc(resumo)}</span>
      <span class="cn-meta">
        <span class="badge" data-n="${esc(n.nivel)}" title="Impacto ${esc(String(n.nivel).toLowerCase())}, ${n.impacto} de 100">${esc(n.nivel)} ${n.impacto}</span>
        <span class="${cls}">${label}</span>
        <span class="src">${esc(n.fonte)}</span>
        <time datetime="${new Date(n.t).toISOString()}">${esc(fmtTime(n.t))}</time>
      </span>
    </span>`;
  // a cópia do trilho é só visual: some do leitor de tela e da ordem de Tab
  const tab = dup ? ' tabindex="-1"' : '';
  const body = url ? `<a class="cn" href="${esc(url)}" target="_blank" rel="noopener noreferrer"${tab}>${inner}<span class="sr-only"> (abre em nova aba)</span></a>` : `<div class="cn">${inner}</div>`;
  return `<li${dup ? ' class="dup" aria-hidden="true"' : ''}>${body}</li>`;
}

const arrow = (dir) =>
  `<button type="button" class="car-arrow ${dir}" aria-label="${dir === 'prev' ? 'Notícias anteriores' : 'Próximas notícias'}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="${dir === 'prev' ? 'm15 6-6 6 6 6' : 'm9 6 6 6-6 6'}"/></svg></button>`;

export function renderCarousel(el, items, { fmtTime, empty = 'Sem notícias neste período.', segundos = SECONDS_PER_CARD }) {
  if (!items.length) {
    el.innerHTML = `<p class="car-empty">${esc(empty)}</p>`;
    return;
  }
  const base = fillToMinimum(items, 6);
  const half = base.map((n) => card(n, fmtTime, false)).join('');
  const copy = base.map((n) => card(n, fmtTime, true)).join('');
  el.innerHTML = `${arrow('prev')}<div class="car-viewport" tabindex="0" aria-label="${esc(el.getAttribute('aria-label') || 'Notícias')}. Pause com o mouse em cima, com o foco aqui ou com o botão Pausar."><ul class="car-track" style="--dur:${base.length * segundos}s">${half}${copy}</ul></div>${arrow('next')}`;
  const vp = el.querySelector('.car-viewport');
  const step = () => (el.querySelector('.car-track > li')?.getBoundingClientRect().width || 360) + 12;
  el.querySelector('.car-arrow.prev').onclick = () => vp.scrollBy({ left: -step(), behavior: 'smooth' });
  el.querySelector('.car-arrow.next').onclick = () => vp.scrollBy({ left: step(), behavior: 'smooth' });
}

export function setPaused(cars, paused) {
  for (const c of cars) c.classList.toggle('paused', paused);
}

// Imagem quebrada vira o placeholder da vela-P (captura o evento de erro de qualquer <img class="news-img">)
export function installImageFallback(root = document) {
  root.addEventListener(
    'error',
    (e) => {
      const img = e.target;
      if (img instanceof HTMLImageElement && img.classList.contains('news-img')) img.outerHTML = PLACEHOLDER;
    },
    true,
  );
}
