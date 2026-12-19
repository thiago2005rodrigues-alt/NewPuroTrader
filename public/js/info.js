// Botões ⓘ: balão com resumo em linguagem simples do que o card mostra agora e como usar.
// Abre com o mouse em cima, com Enter/Espaço no foco ou com toque; fecha com Esc, clique fora ou saindo do card.
// O balão nunca fica por cima do gráfico: procura um lado livre e, se não houver, encosta acima ou abaixo dele.
import { explicar } from './explica.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/></svg>';
const itens = new Map(); // id -> { btn, pop }
let getData = () => ({});
let aberto = null;
let pinned = false;
let hideTimer = null;

export function initInfo(dataFn) {
  getData = dataFn;
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && aberto) {
      const b = itens.get(aberto)?.btn;
      fechar();
      b?.focus();
    }
  });
  document.addEventListener('pointerdown', (e) => {
    if (aberto && !e.target.closest('.info-btn, .info-pop')) fechar();
  });
  window.addEventListener('scroll', () => aberto && posicionar(aberto), { passive: true });
  window.addEventListener('resize', () => aberto && posicionar(aberto));
}

// Coloca um ⓘ dentro de `host` (canto superior direito). `rotulo` = nome do card para o leitor de tela.
export function addInfo(host, id, rotulo) {
  if (!host || host.querySelector(`:scope > .info-btn[data-info="${id}"], :scope > * > .info-btn[data-info="${id}"]`)) return;
  const popId = `info-pop-${id}`;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'info-btn';
  btn.dataset.info = id;
  btn.setAttribute('aria-label', `Explicação: ${rotulo}`);
  btn.setAttribute('aria-describedby', popId);
  btn.setAttribute('aria-expanded', 'false');
  btn.setAttribute('aria-controls', popId);
  btn.innerHTML = ICON;
  let pop = document.getElementById(popId);
  if (!pop) {
    pop = document.createElement('div');
    pop.id = popId;
    pop.className = 'info-pop';
    pop.setAttribute('role', 'tooltip');
    pop.hidden = true;
    document.body.append(pop);
  }
  host.append(btn);
  itens.set(id, { btn, pop });
  preencher(id);
  btn.addEventListener('click', (e) => {
    e.preventDefault(); // dentro de <summary> não abre/fecha o details
    e.stopPropagation();
    if (aberto === id && pinned) return fechar();
    pinned = true;
    abrir(id);
  });
  btn.addEventListener('pointerenter', (e) => {
    if (e.pointerType !== 'mouse') return;
    clearTimeout(hideTimer);
    if (!pinned || aberto !== id) abrir(id);
  });
  btn.addEventListener('pointerleave', (e) => {
    if (e.pointerType !== 'mouse' || pinned) return;
    hideTimer = setTimeout(() => aberto === id && !pinned && fechar(), 180);
  });
  pop.addEventListener('pointerenter', () => clearTimeout(hideTimer));
  pop.addEventListener('pointerleave', () => !pinned && (hideTimer = setTimeout(fechar, 180)));
}

function preencher(id) {
  const it = itens.get(id);
  if (!it) return;
  const t = explicar(id, getData());
  if (!t) return;
  const html = `<strong>${esc(t.titulo)}</strong><p>${esc(t.resumo)}</p><p class="info-uso">${esc(t.uso)}</p>`;
  if (it.pop.innerHTML !== html) it.pop.innerHTML = html;
}

// Atualiza os textos com os dados atuais (barato: só strings)
export function refreshInfo() {
  for (const id of itens.keys()) if (document.body.contains(itens.get(id).btn)) preencher(id);
}

function abrir(id) {
  if (aberto && aberto !== id) fechar();
  const it = itens.get(id);
  preencher(id);
  it.pop.hidden = false;
  it.btn.setAttribute('aria-expanded', 'true');
  aberto = id;
  posicionar(id);
}

export function fechar() {
  if (!aberto) return;
  const it = itens.get(aberto);
  it.pop.hidden = true;
  it.btn.setAttribute('aria-expanded', 'false');
  aberto = null;
  pinned = false;
}

const cruza = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

function posicionar(id) {
  const { btn, pop } = itens.get(id);
  const b = btn.getBoundingClientRect();
  const W = window.innerWidth;
  const H = window.innerHeight;
  pop.style.maxWidth = `${Math.min(320, W - 16)}px`;
  const w = pop.offsetWidth;
  const h = pop.offsetHeight;
  const cv = document.getElementById('chart');
  const chart = cv && cv.offsetParent ? cv.getBoundingClientRect() : null;
  const clampX = (x) => Math.max(8, Math.min(W - w - 8, x));
  const clampY = (y) => Math.max(8, Math.min(H - h - 8, y));
  const opcoes = [
    { left: clampX(b.right - w), top: b.bottom + 8 }, // abaixo, alinhado à direita do botão
    { left: clampX(b.right - w), top: b.top - h - 8 }, // acima
    { left: b.left - w - 8, top: clampY(b.top - 8) }, // à esquerda
    { left: b.right + 8, top: clampY(b.top - 8) }, // à direita
  ];
  if (chart) {
    opcoes.push({ left: clampX(b.right - w), top: chart.bottom + 8 }); // logo abaixo do gráfico
    opcoes.push({ left: clampX(b.right - w), top: chart.top - h - 8 }); // logo acima do gráfico
  }
  const cabe = (o) => o.left >= 8 && o.top >= 8 && o.left + w <= W - 8 && o.top + h <= H - 8;
  const rect = (o) => ({ left: o.left, top: o.top, right: o.left + w, bottom: o.top + h });
  const livre = (o) => !chart || !cruza(rect(o), chart);
  const escolha = opcoes.find((o) => cabe(o) && livre(o)) || opcoes.find(livre) || opcoes.find(cabe) || opcoes[0];
  pop.style.left = `${Math.round(escolha.left)}px`;
  pop.style.top = `${Math.round(clampY(escolha.top))}px`;
}
