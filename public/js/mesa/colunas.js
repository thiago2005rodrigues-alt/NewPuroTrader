// Colunas da Mesa com largura ajustável pelo mouse ou pelas setas.
import { $ } from '../comum/util.js';
import { store, app } from './estado.js';

// ---------- colunas redimensionáveis ----------
export function setupResizers() {
  const m = $('mesa');
  const salvo = JSON.parse(store.getItem('npt-mesa-cols') || '{}');
  if (salvo.left) m.style.setProperty('--ml-w', `${salvo.left}px`);
  if (salvo.right) m.style.setProperty('--mr-w', `${salvo.right}px`);
  const LIM = { left: [160, 380], right: [280, 560] };
  const salvar = () =>
    store.setItem(
      'npt-mesa-cols',
      JSON.stringify({
        left: parseInt(getComputedStyle(m).getPropertyValue('--ml-w')) || 220,
        right: parseInt(getComputedStyle(m).getPropertyValue('--mr-w')) || 340,
      }),
    );
  const aria = (lado, v) => {
    const r = m.querySelector(`[data-resize="${lado}"]`);
    const [a, b] = LIM[lado];
    r.setAttribute('aria-valuemin', String(a));
    r.setAttribute('aria-valuemax', String(b));
    r.setAttribute('aria-valuenow', String(Math.round(v)));
    r.setAttribute('aria-valuetext', `${Math.round(v)} pixels`);
  };
  const set = (lado, v) => {
    const [a, b] = LIM[lado];
    const px = Math.round(Math.max(a, Math.min(b, v)));
    m.style.setProperty(lado === 'left' ? '--ml-w' : '--mr-w', `${px}px`);
    aria(lado, px);
    requestAnimationFrame(() => app.chart.resize());
  };
  aria('left', salvo.left || 220);
  aria('right', salvo.right || 340);
  m.querySelectorAll('.mesa-resizer').forEach((r) => {
    const lado = r.dataset.resize;
    r.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      r.setPointerCapture(e.pointerId);
      const box = m.getBoundingClientRect();
      const mover = (ev) => set(lado, lado === 'left' ? ev.clientX - box.left : box.right - ev.clientX);
      const fim = () => {
        r.removeEventListener('pointermove', mover);
        r.removeEventListener('pointerup', fim);
        salvar();
      };
      r.addEventListener('pointermove', mover);
      r.addEventListener('pointerup', fim);
    });
    r.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      e.preventDefault();
      const atual = parseInt(getComputedStyle(m).getPropertyValue(lado === 'left' ? '--ml-w' : '--mr-w')) || (lado === 'left' ? 220 : 340);
      const delta = e.key === 'ArrowRight' ? 16 : -16;
      set(lado, atual + (lado === 'left' ? delta : -delta));
      salvar();
    });
  });
}
