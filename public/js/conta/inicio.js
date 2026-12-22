// Liga a conta demo: lê a cópia local, desenha e depois busca a do servidor, se for mais nova.
import { catchUp, backgroundCheck } from './acompanhar.js';
import { BOT_PADRAO } from './bot.js';
import { createBrain } from './cerebro.js';
import { updateChart } from './desenho.js';
import { METAS_PADRAO, normalizarMetas } from './disciplina.js';
import { definirApp, dados, loadLocal, syncFromServer } from './estado.js';
import { renderAll } from './telas/index.js';

export async function initTrading(ctx) {
  definirApp(ctx);
  dados.usuario = ctx.usuario || 'local';
  dados.demo = loadLocal('demo') || { versao: 1, contas: {}, atualizado: 0 };
  dados.brain = loadLocal('cerebro') || createBrain();
  dados.bot = loadLocal('bot') || { cfg: { ...BOT_PADRAO }, log: [], atualizado: 0 };
  dados.metas = loadLocal('metas') || { ...METAS_PADRAO, atualizado: 0 };
  const ajustar = () => {
    dados.metas = { ...normalizarMetas(dados.metas || {}), atualizado: dados.metas?.atualizado || 0 };
    if (!dados.demo.contas) dados.demo.contas = {};
    if (!dados.brain.registros) dados.brain = createBrain();
  };
  ajustar();
  // a cópia local já serve para desenhar; a do servidor (se for mais nova) chega em segundo plano
  Promise.all([
    syncFromServer('demo', dados.demo),
    syncFromServer('cerebro', dados.brain),
    syncFromServer('bot', dados.bot),
    syncFromServer('metas', dados.metas),
  ]).then(([d, b, bt, m]) => {
    const mudou = d !== dados.demo || b !== dados.brain || bt !== dados.bot || m !== dados.metas;
    [dados.demo, dados.brain, dados.bot, dados.metas] = [d, b, bt, m];
    ajustar();
    if (mudou) {
      updateChart();
      renderAll();
    }
    catchUp(); // velas perdidas com a aba fechada
  });
  setInterval(backgroundCheck, 60e3);
  renderAll();
}
