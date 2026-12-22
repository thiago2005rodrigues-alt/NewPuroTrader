// Botão direito no site: cada lugar mostra só o que dá para fazer ali.
// Gráfico, ativo, linha de tabela (posição, ordem, histórico), bloco do Painel e, no resto da tela, os atalhos gerais.
import { ligarMenu } from '../comum/menu-contexto.js';
import { BLOCKS, moveBlock, setWidth, toggleBlock } from '../comum/prefs.js';
import { $ } from '../comum/util.js';
import { criarAlerta } from '../ferramentas/alertas.js';
import { setTool, toggleFullscreen } from '../ferramentas/desenho.js';
import { isFav, toggleFavorito } from '../ferramentas/favoritos.js';
import { switchTo } from './aovivo.js';
import { chart, decimals, narrator, state } from './estado.js';
import { ensureMesa, setModule } from './modulos.js';
import { commitLayout } from './personalizar.js';

const ir = (tela) => () => (location.hash = `#/${tela}`);
const numero = (v, d = decimals()) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }).format(v);

async function operar(lado, preco) {
  if (state.view !== 'mesa') location.hash = '#/mesa';
  (await ensureMesa()).operarNoPreco(lado, preco);
}

function menuGrafico(alvo, e) {
  const r = $('chart').getBoundingClientRect();
  const pt = chart.toData({ x: e.clientX - r.left, y: e.clientY - r.top });
  const p = pt && numero(pt.preco);
  return {
    titulo: `${state.symbol} · ${state.tf}${p ? ` · ${p}` : ''}`,
    itens: [
      pt && { rotulo: `Comprar em ${p}`, acao: () => operar('compra', pt.preco) },
      pt && { rotulo: `Vender em ${p}`, acao: () => operar('venda', pt.preco) },
      pt && '-',
      pt && { rotulo: `Avisar quando chegar em ${p}`, acao: () => criarAlerta(pt.preco) },
      pt && { rotulo: 'Traçar linha neste preço', acao: () => chart.addDrawing({ tipo: 'hline', p1: pt }) },
      { rotulo: 'Marcar entrada, stop e alvo', atalho: 'A', acao: () => chart.tool !== 'analise' && setTool('analise') },
      { rotulo: 'Apagar desenhos', desativado: !chart.drawings.length, acao: () => $('clearDraw').click() },
      '-',
      { rotulo: 'Salvar imagem', acao: () => $('pngBtn').click() },
      { rotulo: 'Tela cheia', atalho: 'F', marcado: Boolean(document.fullscreenElement), acao: toggleFullscreen },
    ],
  };
}

function menuAtivo(symbol) {
  const { platform, tf } = state;
  const abrir = (tela) => () => {
    if (symbol !== state.symbol) switchTo(symbol, tf);
    location.hash = `#/${tela}`;
  };
  return {
    titulo: symbol,
    itens: [
      { rotulo: 'Abrir na Mesa', acao: abrir('mesa') },
      { rotulo: 'Ver notícias', acao: abrir('noticias') },
      { rotulo: 'Favorito', marcado: isFav(platform, symbol), acao: () => toggleFavorito(platform, symbol, tf) },
    ],
  };
}

// a linha da tabela já tem os botões do que dá para fazer: o menu usa os mesmos
function menuLinha(tr) {
  const botoes = [...tr.querySelectorAll('button')];
  if (!botoes.length) return null;
  return {
    titulo: tr.querySelector('[translate="no"], b')?.textContent || 'Operação',
    itens: botoes.map((b) => ({
      rotulo: b.textContent.trim(),
      desativado: b.disabled,
      perigo: b.classList.contains('danger'),
      acao: () => b.click(),
    })),
  };
}

function menuBloco(id) {
  const b = BLOCKS.find((x) => x.id === id);
  const l = state.layout;
  const visiveis = l.order.filter((x) => l.visible[x]);
  const larga = l.width[id] === 'larga';
  const mover = (dir) => () => commitLayout(moveBlock(state.layout, id, dir), `${b.nome} mudou de lugar.`);
  return {
    titulo: b.nome,
    itens: [
      { rotulo: 'Mover para cima', desativado: visiveis[0] === id, acao: mover('up') },
      { rotulo: 'Mover para baixo', desativado: visiveis.at(-1) === id, acao: mover('down') },
      {
        rotulo: 'Ocupar a largura toda',
        marcado: larga,
        acao: () => commitLayout(setWidth(state.layout, id, larga ? 'normal' : 'larga'), `Largura de ${b.nome} alterada.`),
      },
      { rotulo: 'Esconder este bloco', acao: () => commitLayout(toggleBlock(state.layout, id, false), `${b.nome} escondido.`) },
      '-',
      { rotulo: 'Escolher os blocos', acao: ir('personalizar') },
    ],
  };
}

const menuGeral = () => ({
  titulo: 'newpurotrader',
  itens: [
    { rotulo: 'Buscar tela, ativo ou comando', atalho: 'Ctrl+K', acao: () => $('paletteBtn').click() },
    { rotulo: 'Abrir a Mesa', desativado: state.view === 'mesa', acao: ir('mesa') },
    { rotulo: 'Entrar no Escritório', acao: () => (location.href = '/escritorio') },
    { rotulo: 'Mercados abertos agora', acao: () => $('openNowBtn').click() },
    '-',
    { rotulo: 'Conta demo', marcado: state.modules.conta, acao: () => setModule('conta', !state.modules.conta) },
    { rotulo: 'Narração por voz', marcado: narrator.on, acao: () => $('voiceBtn').click() },
    '-',
    { rotulo: 'Atalhos de teclado', atalho: '?', acao: () => $('shortcutsBtn').click() },
    { rotulo: 'Ajustes', acao: ir('personalizar') },
  ],
});

export function setupMenus() {
  ligarMenu(document.body, (alvo, e) => {
    // texto selecionado, links e janelas ficam com o menu do navegador (copiar, abrir em nova aba)
    if (!state.power || String(window.getSelection()) || alvo.closest('a, dialog, .auth, .info-pop')) return null;
    if (alvo.id === 'chart') return menuGrafico(alvo, e);
    const ativo = alvo.closest('#mesaLista li, #assets button');
    if (ativo) return menuAtivo((ativo.dataset.sym ? ativo : ativo.querySelector('[data-sym]')).dataset.sym);
    const linha = alvo.closest('tbody tr');
    if (linha) return menuLinha(linha) || menuGeral();
    const bloco = alvo.closest('#painelGrid [data-block]');
    return bloco ? menuBloco(bloco.dataset.block) : menuGeral();
  });
}
