// Avisos discretos (toasts) no canto da tela.
import { $ } from '../comum/util.js';

// ---------- toasts discretos no canto ----------
export function toast(texto, tipo = 'info') {
  const box = $('toasts');
  if (!box) return;
  const el = document.createElement('div');
  el.className = `toast ${tipo}`;
  el.textContent = texto;
  box.append(el);
  while (box.children.length > 4) box.firstChild.remove();
  setTimeout(() => el.classList.add('out'), 4200);
  setTimeout(() => el.remove(), 4600);
}
