// Pequenas funções de tela do Escritório.
import { $ } from '../../comum/util.js';
import { estado } from '../estado.js';

// só troca o HTML quando ele muda: redesenhar a cada ciclo tira o foco de quem navega pelo teclado
export const setHtml = (el, html) => {
  if (el && el.dataset.html !== html) {
    el.innerHTML = html;
    el.dataset.html = html;
  }
};

export const reduzir = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function toast(t) {
  const el = $('toast');
  el.textContent = t;
  el.classList.add('on');
  clearTimeout(toast.tm);
  toast.tm = setTimeout(() => el.classList.remove('on'), 3200);
}

// ---------- Caixa do Head (a rédea) e Radar ----------
export const fmtPx = (sym, v) =>
  v == null
    ? '—'
    : new Intl.NumberFormat('pt-BR', {
        maximumFractionDigits: estado.cfg.symbols?.[sym]?.decimals ?? 2,
        minimumFractionDigits: estado.cfg.symbols?.[sym]?.decimals ?? 2,
      }).format(v);

export const pct = (x) => (x == null ? '—' : `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toFixed(1).replace('.', ',')}%`);
