// Menu do botão direito do site inteiro. Também abre com a tecla de menu ou Shift+F10 e com toque longo no celular.
// Cada tela diz o que aparece: ligarMenu(elemento, (alvo, evento) => ({ titulo, itens }) ou null).
// Item: { rotulo, acao, atalho?, marcado?, perigo?, desativado? }; um '-' vira linha divisória.
import { esc } from './util.js';

let menu = null;
let devolverFoco = null;

export function fecharMenu({ foco = true } = {}) {
  if (!menu) return;
  menu.remove();
  menu = null;
  if (foco) devolverFoco?.focus?.({ preventScroll: true });
}

/** Abre o menu num ponto da tela (x, y). */
export function abrirMenu({ x, y, titulo = '', itens = [] }) {
  fecharMenu({ foco: false });
  const vivos = itens.filter(Boolean);
  const acoes = vivos.filter((i) => i !== '-');
  if (!acoes.length) return;
  devolverFoco = document.activeElement;
  menu = document.createElement('div');
  menu.className = 'ctx-menu';
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', titulo || 'Opções');
  menu.innerHTML =
    (titulo ? `<p class="ctx-tit" role="presentation">${esc(titulo)}</p>` : '') +
    vivos
      .map((i) => {
        if (i === '-') return '<div class="ctx-sep" role="separator"></div>';
        const marca = i.marcado != null;
        return `<button type="button" tabindex="-1" role="${marca ? 'menuitemcheckbox' : 'menuitem'}" ${marca ? `aria-checked="${Boolean(i.marcado)}"` : ''} ${i.desativado ? 'aria-disabled="true"' : ''} class="${i.perigo ? 'perigo' : ''}" data-i="${acoes.indexOf(i)}"><span>${esc(i.rotulo)}</span>${i.atalho ? `<kbd>${esc(i.atalho)}</kbd>` : ''}</button>`;
      })
      .join('');
  // dentro de um <dialog> aberto o menu precisa morar nele, senão fica atrás da janela
  (document.querySelector('dialog[open]') || document.body).append(menu);
  const { width, height } = menu.getBoundingClientRect();
  menu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - width - 8))}px`;
  menu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - height - 8))}px`;
  const botoes = [...menu.querySelectorAll('button')];
  botoes[0].focus({ preventScroll: true });

  menu.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.getAttribute('aria-disabled') === 'true') return;
    const { acao } = acoes[Number(b.dataset.i)];
    fecharMenu();
    acao?.();
  });
  menu.addEventListener('pointermove', (e) => e.target.closest('button')?.focus({ preventScroll: true }));
  menu.addEventListener('contextmenu', (e) => e.preventDefault());
  menu.addEventListener('keydown', (e) => {
    const i = botoes.indexOf(document.activeElement);
    const ir = { ArrowDown: i + 1, ArrowUp: i - 1 + botoes.length, Home: 0, End: botoes.length - 1 }[e.key];
    e.stopPropagation(); // os atalhos da página não valem com o menu aberto
    if (ir != null) {
      e.preventDefault();
      botoes[ir % botoes.length].focus();
    } else if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      fecharMenu();
    }
  });
}

/** Onde abrir: no ponteiro ou, quando veio do teclado, embaixo do elemento com foco. */
export function pontoDoEvento(e, alvo = e.target) {
  if (e.clientX || e.clientY) return { x: e.clientX, y: e.clientY };
  const r = alvo.getBoundingClientRect();
  return { x: r.left + 12, y: r.bottom + 4 };
}

export function ligarMenu(el, montar) {
  const abrir = (alvo, ponto, e) => {
    const m = montar(alvo, e);
    if (!m) return false;
    abrirMenu({ ...ponto, ...m });
    return true;
  };
  el.addEventListener('contextmenu', (e) => {
    // em campo de texto fica o menu do navegador (colar, corrigir)
    if (e.defaultPrevented || e.target.closest('input, textarea, select')) return;
    if (abrir(e.target, pontoDoEvento(e), e)) e.preventDefault();
  });
  // iPhone e iPad não mandam "contextmenu" no toque longo
  if (!/iP(hone|ad|od)|Macintosh/.test(navigator.userAgent) || !navigator.maxTouchPoints) return;
  let espera = null;
  const parar = () => clearTimeout(espera);
  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    parar();
    espera = setTimeout(() => abrir(e.target, { x: e.clientX, y: e.clientY }, e), 550);
  });
  for (const t of ['pointerup', 'pointercancel', 'pointermove']) el.addEventListener(t, parar);
}

document.addEventListener('pointerdown', (e) => menu && !menu.contains(e.target) && fecharMenu({ foco: false }), true);
// só fecha se a largura mudar (girar o celular): a barra do navegador some e volta sozinha e muda a altura
let largura = window.innerWidth;
window.addEventListener('resize', () => {
  if (window.innerWidth === largura) return;
  largura = window.innerWidth;
  fecharMenu({ foco: false });
});
