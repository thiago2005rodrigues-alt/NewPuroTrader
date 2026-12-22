// Atalhos da Mesa: B compra, S vende e Esc cancela.
import { cancelarConfirmacao, pedirConfirmacao } from './boleta.js';
import { app, mesa } from './estado.js';

export function setupAtalhos() {
  document.addEventListener('keydown', (e) => {
    if (app.state.view !== 'mesa' || e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = document.activeElement?.tagName;
    if (e.key === 'Escape' && mesa.confirmando) {
      cancelarConfirmacao();
      e.preventDefault();
      return;
    }
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) || document.querySelector('dialog[open]')) return;
    if (e.key === 'b' || e.key === 'B') {
      pedirConfirmacao('compra');
      e.preventDefault();
    } else if (e.key === 's' || e.key === 'S') {
      pedirConfirmacao('venda');
      e.preventDefault();
    }
  });
}
