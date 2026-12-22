// Carrossel de notícias em loop contínuo.
// Trilho duplicado + animação CSS de translateX(0 → −50%): quando a primeira metade sai, a segunda está no mesmo lugar.
// Pausa com mouse/foco (CSS) e com o botão Pausar. Com prefers-reduced-motion vira rolagem manual com setas.
import { fillToMinimum } from './prefs.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : null);
const DIR = { alta: ['up', '▲ Alta'], baixa: ['down', '▼ Baixa'], neutro: ['muted', '• Neutra'] };
const SECONDS_PER_CARD = 7;
const HORIZ_NOME = { aovivo: 'Ao vivo', '7d': '7 dias', '1m': '1 mês', '6m': '6 meses', '1a': '1 ano' };

// Filtros do carrossel (os mesmos nas duas faixas)
export const FILTROS = {
  todas: { nome: 'Todas', ok: () => true },
  alto: { nome: 'Alto impacto', ok: (n) => n.impacto >= 70 || n.nivel === 'Alto' },
  alta: { nome: '▲ Alta', ok: (n) => n.direcao === 'alta' },
  baixa: { nome: '▼ Baixa', ok: (n) => n.direcao === 'baixa' },
};
export const VELOCIDADES = { lento: { nome: 'Devagar', fator: 1.6 }, normal: { nome: 'Normal', fator: 1 }, rapido: { nome: 'Rápido', fator: 0.6 } };
export const filtrar = (itens, filtro) => itens.filter((n) => (FILTROS[filtro] || FILTROS.todas).ok(n));

export const PLACEHOLDER = '<span class="cn-ph"><img src="/assets/logo.svg" alt="" width="34" height="34" /></span>';

function card(n, fmtTime, dup, agora = Date.now()) {
  const url = safeUrl(n.url);
  const [cls, label] = DIR[n.direcao] || DIR.neutro;
  const img = safeUrl(n.imagem)
    ? `<img class="news-img" src="${esc(n.imagem)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" width="136" height="136" />`
    : PLACEHOLDER;
  const resumo = n.resumo || n.porque || '';
  const novo = !n.exemplo && agora - n.t < 30 * 60e3;
  const temas = (n.temas || []).slice(0, 2);
  const imp = Math.max(0, Math.min(100, Number(n.impacto) || 0));
  const inner = `
    <span class="cn-img">${img}<span class="cn-tags">${n.horizonte ? `<span class="cn-h">${esc(HORIZ_NOME[n.horizonte] || n.horizonte)}</span>` : ''}${novo ? '<span class="cn-novo">Novo</span>' : ''}</span></span>
    <span class="cn-body">
      <span class="cn-top">
        <span class="badge" data-n="${esc(n.nivel)}" title="Impacto ${esc(String(n.nivel).toLowerCase())}, ${n.impacto} de 100">${esc(n.nivel)} ${n.impacto}</span>
        <span class="cn-dir ${cls}">${label}</span>
        <time datetime="${new Date(n.t).toISOString()}">${esc(fmtTime(n.t))}</time>
      </span>
      <span class="cn-title">${esc(n.titulo)}</span>
      <span class="cn-sum">${esc(resumo)}</span>
      <span class="cn-meta">
        ${temas.map((t) => `<span class="cn-tema">${esc(t)}</span>`).join('')}
        <span class="src">${esc(n.fonte)}</span>
      </span>
    </span>
    <span class="cn-imp" aria-hidden="true"><i style="width:${imp}%"></i></span>`;
  // a cópia do trilho é só visual: some do leitor de tela e da ordem de Tab
  const tab = dup ? ' tabindex="-1"' : '';
  const dirCls = `dir-${n.direcao || 'neutro'}`;
  const body = url ? `<a class="cn ${dirCls}" href="${esc(url)}" target="_blank" rel="noopener noreferrer"${tab}>${inner}<span class="sr-only"> (abre em nova aba)</span></a>` : `<div class="cn ${dirCls}">${inner}</div>`;
  return `<li${dup ? ' class="dup" aria-hidden="true"' : ''}>${body}</li>`;
}

const arrow = (dir) =>
  `<button type="button" class="car-arrow ${dir}" aria-label="${dir === 'prev' ? 'Notícias anteriores' : 'Próximas notícias'}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="${dir === 'prev' ? 'm15 6-6 6 6 6' : 'm9 6 6 6-6 6'}"/></svg></button>`;

export function renderCarousel(el, items, { fmtTime, empty = 'Sem notícias neste período.', segundos = SECONDS_PER_CARD, vazioHtml = '' }) {
  if (!items.length) {
    el.innerHTML = `<p class="car-empty">${esc(empty)}${vazioHtml}</p>`;
    return;
  }
  const base = fillToMinimum(items, 6);
  const agora = Date.now();
  const half = base.map((n) => card(n, fmtTime, false, agora)).join('');
  const copy = base.map((n) => card(n, fmtTime, true, agora)).join('');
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
