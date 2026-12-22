// Mesa de operação: liga as partes da tela e recebe os avisos do site (análise nova, preço, troca de ativo).
import { $, LADO } from '../comum/util.js';
import { posicionarAcoes } from './acoes-no-grafico.js';
import { setupAtalhos } from './atalhos.js';
import { setupBoleta, daLinha, resetBoleta, planoBoleta, renderPrevia } from './boleta.js';
import { setupResizers } from './colunas.js';
import { store, mesa, app, definirApp, loadMesaCfg, definirContaDemo, contaEmUso, precoAgora } from './estado.js';
import { setupGaveta, renderGaveta, abrirGaveta } from './gaveta.js';
import { setupGraficos, setGraficos } from './graficos.js';
import { setupLista, renderLista, refreshCotacoes } from './lista.js';
import { renderBotPanel } from './painel-bot.js';
import { setupReplay } from './replay-controles.js';

// tudo o que o site usa da Mesa sai por este arquivo
export { comprar, operarNoPreco, vender } from './boleta.js';
export { renderBotPanel } from './painel-bot.js';
export { onReplay, sairReplay } from './replay-controles.js';

export function saveMesaCfg(cfg) {
  store.setItem('npt-mesa-cfg', JSON.stringify(cfg));
  mesa.cfg = cfg;
  if (app) aplicarCfg();
}

export async function initMesa(ctx) {
  if (app) return;
  definirApp(ctx);
  mesa.cfg = loadMesaCfg();
  // o casco da Mesa (lista, painel do bot, gaveta) aparece já; a conta demo chega em seguida
  setupResizers();
  setupLista();
  setupBoleta();
  setupGaveta();
  setupAtalhos();
  setupGraficos();
  setupReplay();
  aplicarCfg();
  renderLista();
  renderBotPanel();
  definirContaDemo(await app.ensureTrading());
  // linhas da boleta no gráfico: na Mesa o plano desenhado é o da boleta
  const antes = app.chart.onPlanoChange;
  app.chart.onPlanoChange = (p, o) => (app.state.view === 'mesa' ? daLinha(p, o) : antes?.(p, o));
  app.chart.onProjDrag = (item, campo, preco) => {
    try {
      contaEmUso().moverLinha(item, campo, preco);
      app.toast(
        `${campo === 'stop' ? 'Stop' : campo === 'alvo' ? 'Alvo' : 'Preço da ordem'} movido para ${app.fmtPrice(app.state.symbol, preco)}.`,
        'info',
      );
    } catch (e) {
      app.toast(e.message, 'down');
      app.chart.draw();
    }
  };
  app.chart.onDraw = posicionarAcoes;
  onEnter();
}

function aplicarCfg() {
  const m = $('mesa');
  m.classList.toggle('sem-lista', !mesa.cfg.lista);
  m.classList.toggle('sem-bot', !mesa.cfg.bot);
  $('riscoPct').value = $('riscoPct').value || mesa.cfg.riscoPct;
  setGraficos(mesa.cfg.graficos, false);
}

// chamado quando a rota vira #/mesa
export function onEnter() {
  if (!app) return;
  if (!mesa.boleta) resetBoleta();
  app.chart.setPlano(planoBoleta());
  renderLista();
  renderBotPanel();
  renderPrevia();
  renderGaveta();
  refreshCotacoes();
  // a gaveta começa recolhida para o gráfico ter a altura toda (dá para mudar em Ajustes)
  if (!mesa.gavetaTocada) abrirGaveta(mesa.cfg.gavetaAberta && window.innerHeight >= 820);
  mesa.extras.forEach((x) => x.start());
}

export function onLeave() {
  mesa.extras.forEach((x) => x.stop());
  app?.chart.setPlano(null);
}

// ---------- ganchos do app ----------
export function onAnalysis() {
  if (!app || app.state.view !== 'mesa') return;
  renderBotPanel();
  renderPrevia();
  renderGaveta();
  renderLista();
}

let tickRaf = 0;

export function onTick() {
  if (!app || app.state.view !== 'mesa' || tickRaf) return;
  tickRaf = requestAnimationFrame(() => {
    tickRaf = 0;
    if (mesa.tipo === 'mercado' && mesa.boleta) {
      mesa.boleta.entrada = precoAgora();
      app.chart.setPlano(planoBoleta());
    }
    renderPrevia();
    if (mesa.aba === 'posicoes') renderGaveta();
  });
}

export function onSymbolChange() {
  if (!app) return;
  mesa.boleta = null;
  mesa.desenhar = false;
  mesa.parecer = null;
  if ($('boletaParecerOut')) $('boletaParecerOut').innerHTML = '';
  if (app.state.view === 'mesa') {
    app.chart.setPlano(null);
    renderLista();
  }
}

// primeira análise do ativo novo: boleta parte do preço atual com stop de 1 ATR
export function onFirstData() {
  if (!app || app.state.view !== 'mesa') return;
  if (!mesa.boleta || mesa.boleta.entrada == null) resetBoleta();
  app.chart.setPlano(planoBoleta());
}

export const resumoMesa = () =>
  mesa.previa && !mesa.previa.erro
    ? `${LADO[mesa.lado]} ${mesa.previa.lotesTxt} ${mesa.previa.unidade}: risco ${mesa.previa.riscoTxt}${mesa.previa.ganhoTxt ? `, ganho no alvo ${mesa.previa.ganhoTxt}` : ''}.`
    : null;
export const semaforoAtual = () => mesa.semaforo || null;
