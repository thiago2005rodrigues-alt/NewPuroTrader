// Opção de texto maior.
import { $ } from '../comum/util.js';
import { store, app } from './estado.js';

// ---------- texto maior ----------
export function setupFont() {
  const on = store.getItem('npt-font-lg') === '1';
  document.body.classList.toggle('font-lg', on);
  $('fontToggle').checked = on;
  $('fontToggle').onchange = (e) => {
    store.setItem('npt-font-lg', e.target.checked ? '1' : '0');
    document.body.classList.toggle('font-lg', e.target.checked);
    setTimeout(() => app.chart.resize(), 60);
  };
}
