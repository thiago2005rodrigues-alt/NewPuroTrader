// Módulos carregados só quando usados: conta demo, bot e cérebro (conta/) e a Mesa (mesa/).
// Também cuida dos interruptores que ligam e desligam cada módulo.
import { api } from '../comum/api.js';
import { refreshInfo } from '../comum/baloes.js';
import { $ } from '../comum/util.js';
import { notasDiario } from '../ferramentas/diario.js';
import { isFav, toggleFavorito } from '../ferramentas/favoritos.js';
import { getMercados } from '../ferramentas/mercados.js';
import { switchTo, stopLive, setFeed } from './aovivo.js';
import { toast } from './avisos.js';
import { addMsg } from './chat.js';
import { motorOff, blockAllowed } from './config-admin.js';
import { state, chart, plat, asset, store, MODULE_GENDER, MODULES } from './estado.js';
import { renderAnalysis } from './leitura.js';

// ---------- módulos carregados sob demanda ----------
// conta/index.js traz junto demo, bot e cérebro; só carrega quando a tela ou o bloco aparece.
export let tradingMod = null;

let tradingP = null;
export let tradingCtx = null;

export function definirContextoConta(ctx) {
  tradingCtx = ctx;
}

export function ensureTrading() {
  if (!tradingP) {
    tradingP = (async () => {
      while (!tradingCtx) await new Promise((r) => setTimeout(r, 50));
      const m = await import('../conta/index.js');
      await m.initTrading(tradingCtx);
      tradingMod = m;
      m.onAnalysis();
      m.renderAll();
      refreshInfo();
      return m;
    })();
  }
  return tradingP;
}

// no replay a conta demo, o bot e o cérebro ficam parados (o replay tem conta própria)
export const onAnalysis = () => {
  if (!state.replayOn) tradingMod?.onAnalysis();
  mesaMod?.onAnalysis();
};

export const onTick = (c) => {
  if (state.replayOn) return;
  tradingMod?.onTick(c);
  mesaMod?.onTick(c);
};

export const renderAll = () => tradingMod?.renderAll();
export const allTrades = () => tradingMod?.allTrades() || [];
export const TRADING_VIEWS = ['mesa', 'projecoes', 'conta', 'bot', 'cerebro', 'diario', 'relatorio'];

// ---------- Mesa (tela principal) ----------
export let mesaMod = null;

let mesaP = null;

export function ensureMesa() {
  if (!mesaP) {
    mesaP = (async () => {
      while (!tradingCtx) await new Promise((r) => setTimeout(r, 50));
      const m = await import('../mesa/index.js');
      await m.initMesa({
        state,
        chart,
        api,
        addMsg,
        toast,
        switchTo,
        refreshInfo,
        ensureTrading,
        fmtPrice: tradingCtx.fmtPrice,
        plat,
        asset,
        mercados: getMercados,
        isFav,
        toggleFav: toggleFavorito,
        notasDiario,
        moduleOn: tradingCtx.moduleOn,
        setModule,
        onReplayStart() {
          state.replayOn = true;
          stopLive();
          chart.offset = 0;
          mesaMod?.onReplay(true);
        },
        onReplayStep(snap) {
          state.snap = snap;
          chart.setData(snap.candles, snap.analysis, snap.spec.decimals);
          renderAnalysis(snap.analysis);
          setFeed(
            snap.status.simulado ? 'sim' : 'live',
            snap.status.simulado ? 'Replay com dados simulados' : 'Replay de um dia passado',
            'Vela a vela, sem nada do futuro.',
          );
          mesaMod?.onAnalysis();
        },
        onReplayEnd({ retomar = true } = {}) {
          state.replayOn = false;
          chart.marks = [];
          chart.setProjections([]);
          mesaMod?.onReplay(false);
          if (retomar) switchTo(state.symbol, state.tf);
        },
      });
      mesaMod = m;
      refreshInfo();
      return m;
    })();
  }
  return mesaP;
}

// o admin pode desligar o motor de que cada módulo depende
const MOTOR_DO_MODULO = { projecoes: 'analise', conta: 'risco' };

const desligadoPeloAdmin = (k) => motorOff(MOTOR_DO_MODULO[k] || k);
export const moduloLigado = (k) => state.power && state.modules[k] && !desligadoPeloAdmin(k);

// liga ou desliga um módulo (conta, bot, cérebro, projeções) como o interruptor da tela dele
export function setModule(k, on) {
  state.modules[k] = on;
  store.setItem(`npt-mod-${k}`, on ? '1' : '0');
  if (on) ensureTrading();
  renderModules();
  renderAll();
  onAnalysis();
}

// precisa da conta já? (tela aberta, bloco da conta no Painel ou algum módulo ligado)
function needsTrading() {
  if (TRADING_VIEWS.includes(state.view)) return true;
  if (Object.values(state.modules).some(Boolean)) return true;
  return state.view === 'painel' && state.layout.visible.conta && blockAllowed('conta');
}

export function maybeTrading() {
  if (tradingP || !needsTrading()) return;
  const go = () => ensureTrading();
  if ('requestIdleCallback' in window) requestIdleCallback(go, { timeout: 1500 });
  else setTimeout(go, 300);
}

// ---------- interruptores dos módulos ----------
export function setupModules() {
  document.querySelectorAll('.switch[data-module]').forEach((b) => {
    b.onclick = () => {
      const k = b.dataset.module;
      setModule(k, !state.modules[k]);
    };
  });
}

export function renderModules() {
  document.querySelectorAll('.switch[data-module]').forEach((b) => {
    const k = b.dataset.module;
    const adminOff = desligadoPeloAdmin(k);
    const on = state.power && state.modules[k] && !adminOff;
    b.setAttribute('aria-pressed', String(on));
    b.disabled = !state.power || adminOff;
    const g = MODULE_GENDER[k];
    const nome = MODULES[k];
    b.querySelector('.sw-label').textContent = adminOff
      ? `${nome}: desligado pelo administrador`
      : !state.power
        ? `${nome} parad${g === 'as' ? 'as' : g === 'a' ? 'a' : 'o'} (dashboard desligado)`
        : `${nome} ${on ? `ligad${g}` : `desligad${g}`}`;
  });
  $('contaEstado').textContent = state.power && state.modules.conta ? 'Ligada' : 'Desligada';
}
