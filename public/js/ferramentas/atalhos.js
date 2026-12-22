// Atalhos de teclado do site (a lista aparece com a tecla ?).
import { deepLink } from '../comum/prefs.js';
import { $ } from '../comum/util.js';
import { toggleFullscreen, setTool } from './desenho.js';
import { guardado, app } from './estado.js';
import { telaGrafico } from './favoritos.js';

// ---------- atalhos ----------
export function setupShortcuts() {
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = document.activeElement?.tagName;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) || document.activeElement?.isContentEditable) return;
    if (document.querySelector('dialog[open]') && e.key !== 'Escape') return;
    const k = e.key;
    if (/^[1-9]$/.test(k) && guardado.favs[+k - 1]) {
      location.hash = deepLink({ ...guardado.favs[+k - 1], view: telaGrafico() });
      e.preventDefault();
    } else if (k === '?') {
      $('shortcutsDlg').showModal();
      e.preventDefault();
    } else if (k === 'p' || k === 'P') location.hash = '#/painel';
    else if (k === 'm' || k === 'M') location.hash = '#/mercado';
    else if (k === 'n' || k === 'N') location.hash = '#/noticias';
    else if (k === 'f' || k === 'F') toggleFullscreen();
    else if ('hHtTrRuUaA'.includes(k) && k.length === 1)
      setTool({ h: 'hline', t: 'trend', r: 'rect', u: 'ruler', a: 'analise' }[k.toLowerCase()]);
    else if (k === 'Escape' && app.chart.tool) setTool(null);
  });
}
