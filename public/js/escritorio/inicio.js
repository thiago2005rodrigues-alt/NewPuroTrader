// PONTO DE PARTIDA do Escritório (escritorio.html carrega este arquivo).
// Ordem: sessão → configuração → eventos e cena 3D → dados guardados → ciclo a cada 5 s.
import { api } from '../comum/api.js';
import { $ } from '../comum/util.js';
import { estado, equipeDoAndar, platCfg } from './estado.js';
import { ligarEventos } from './eventos.js';
import { carregar, carregarMt5 } from './guardar.js';
import { carregarServidor, ciclo } from './motor.js';
import { renderAndares } from './tela/andares.js';
import { renderCaixa } from './tela/caixa.js';
import { abrirComputador } from './tela/computador.js';
import { abrirEstudo, carregarEstudo } from './tela/estudo.js';
import { render } from './tela/index.js';
import { menuDaCena } from './tela/menus.js';
import { abrirModal } from './tela/modal.js';
import { abrirMural } from './tela/mural.js';
import { abrirPainel } from './tela/painel.js';
import { aoTrocarPiso, irParaPiso } from './tela/predio.js';
import { reduzir, toast } from './tela/util.js';

async function iniciarCena() {
  try {
    const teste = document.createElement('canvas');
    if (!(teste.getContext('webgl2') || teste.getContext('webgl'))) throw new Error('sem webgl');
    const { criarCena } = await import('./cena/index.js');
    estado.cena = criarCena($('palco'), {
      reduzirMovimento: reduzir,
      pisoInicial: estado.piso,
      onPiso: (id) => aoTrocarPiso(id),
      onSelect: (p) => {
        if (p.tipo === 'mural') abrirMural();
        else if (p.tipo === 'debate') abrirModal('caixa');
        else if (p.tipo === 'risco') {
          const m = equipeDoAndar().find((x) => x.funcao === 'risco');
          if (m) abrirPainel(m.id);
        } else if (p.tipo === 'estudo') abrirEstudo();
        else if (p.tipo === 'recepcao') irParaPiso('recepcao');
        else if (p.tipo === 'andar') irParaPiso(p.id);
        else if (p.tipo === 'agente' || p.tipo === 'computador') abrirComputador(p.id);
      },
      onMenu: menuDaCena,
    });
  } catch {
    $('semWebgl').hidden = false;
  }
}

async function iniciar() {
  const me = await api('/api/me');
  if (me.data.authAtivo && !me.data.usuario && !me.data.admin) {
    location.replace('/#/mesa');
    return;
  }
  const cfg = await api('/api/config');
  if (!cfg.ok) {
    toast('Não foi possível carregar a configuração do site.');
    return;
  }
  estado.cfg = cfg.data;
  estado.authAtivo = Boolean(me.data.authAtivo);
  if (!platCfg()) estado.plat = estado.cfg.plataformaPadrao || estado.cfg.plataformas[0].id;
  carregarEstudo();
  ligarEventos();
  const pCena = iniciarCena();
  await Promise.all([carregar(), carregarMt5()]);
  await carregarServidor();
  renderAndares();
  await pCena;
  aoTrocarPiso(estado.piso);
  ciclo();
  setInterval(ciclo, 5000);
  setInterval(() => {
    render();
    if (!$('caixa').hidden) renderCaixa();
  }, 30000);
  setInterval(carregarMt5, 60000);
  document.addEventListener('visibilitychange', () => !document.hidden && ciclo());
}

iniciar();
window.__escritorio = estado; // para testes no navegador
