// Paleta de comandos (Ctrl+K): ir para tela, trocar ativo, comprar, vender, ligar o bot, tema e voz.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// sem acento e minúsculo, para "notícias" achar "noticias"
export const normalizar = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

// Ordena: começa com a busca > palavra começa com a busca > contém. Vazio = lista original.
export function filtrarComandos(lista, q, max = 12) {
  const n = normalizar(q);
  if (!n) return lista.slice(0, max);
  const termos = n.split(/\s+/);
  const pontos = (c) => {
    const alvo = normalizar(`${c.titulo} ${c.palavras || ''}`);
    if (!termos.every((t) => alvo.includes(t))) return -1;
    const tit = normalizar(c.titulo);
    if (tit.startsWith(n)) return 3;
    if (tit.split(/\s+/).some((w) => w.startsWith(termos[0]))) return 2;
    return 1;
  };
  return lista
    .map((c, i) => ({ c, i, p: pontos(c) }))
    .filter((x) => x.p > 0)
    .sort((a, b) => b.p - a.p || a.i - b.i)
    .slice(0, max)
    .map((x) => x.c);
}

let comandos = () => [];
let sel = 0;
let atuais = [];

export function initPalette(fnComandos) {
  comandos = fnComandos;
  const dlg = document.getElementById('paletteDlg');
  const input = document.getElementById('paletteInput');
  const list = document.getElementById('paletteList');
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
      e.preventDefault();
      abrir();
    }
  });
  input.addEventListener('input', () => {
    sel = 0;
    render();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      sel = (sel + (e.key === 'ArrowDown' ? 1 : atuais.length - 1)) % Math.max(1, atuais.length);
      render();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      executar(atuais[sel]);
    }
  });
  list.addEventListener('click', (e) => {
    const li = e.target.closest('[data-i]');
    if (li) executar(atuais[Number(li.dataset.i)]);
  });
  function render() {
    atuais = filtrarComandos(comandos(), input.value);
    list.innerHTML = atuais.length
      ? atuais.map((c, i) => `<li role="option" id="pc-${i}" data-i="${i}" aria-selected="${i === sel}"><span>${esc(c.titulo)}</span><small>${esc(c.grupo)}</small></li>`).join('')
      : '<li class="empty" role="option" aria-disabled="true">Nenhum comando com esse nome.</li>';
    input.setAttribute('aria-activedescendant', atuais.length ? `pc-${sel}` : '');
    list.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }
  function abrir() {
    if (dlg.open) return;
    input.value = '';
    sel = 0;
    render();
    dlg.showModal();
    input.focus();
  }
  function executar(c) {
    if (!c) return;
    dlg.close();
    setTimeout(() => c.acao(), 0);
  }
  initPalette.abrir = abrir;
}
export const abrirPaleta = () => initPalette.abrir?.();
