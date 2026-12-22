// Ferramentas em volta do gráfico: liga cada uma e avisa quando o ativo muda.
import { normalizeFavs } from '../comum/prefs.js';
import { $ } from '../comum/util.js';
import { renderAlerts } from './alertas.js';
import { setupShortcuts } from './atalhos.js';
import { setupChartTools, renderOhlc, setTool, parecerMod } from './desenho.js';
import { definirApp, guardado, load, app, save } from './estado.js';
import { setupFavs, renderFavs } from './favoritos.js';
import { setupFont } from './fonte.js';
import { openNowDialog, refreshMarkets, decorateAssets } from './mercados.js';
import { loadMtf } from './tempo-maior.js';

export function initTools(ctx) {
  definirApp(ctx);
  guardado.usuario = ctx.usuario || 'local';
  guardado.favs = normalizeFavs(load('favoritos', null), app.state.cfg.plataformas);
  guardado.alerts = load('alertas', {});
  guardado.diario = load('diario', { versao: 1, notas: {} });
  setupFavs();
  setupShortcuts();
  setupChartTools();
  setupFont();
  $('openNowBtn').onclick = openNowDialog;
  $('shortcutsBtn').onclick = () => $('shortcutsDlg').showModal();
  refreshMarkets();
  setInterval(refreshMarkets, 60e3);
  app.chart.onHover = renderOhlc;
  app.chart.onDrawingsChange = (list) => {
    const all = load('desenhos', {});
    all[app.state.symbol] = list;
    save('desenhos', all);
  };
}

// Chamado pelo app ao trocar de ativo ou tempo gráfico
export function onSymbolChange() {
  if (!app) return;
  app.chart.setDrawings(load('desenhos', {})[app.state.symbol] || []);
  setTool(null);
  parecerMod?.onSymbolChange();
  renderAlerts();
  renderFavs();
  decorateAssets();
  clearInterval(guardado.mtfTimer);
  $('mtfChip').textContent = '';
  setTimeout(loadMtf, 300);
  guardado.mtfTimer = setInterval(loadMtf, 120e3);
}
