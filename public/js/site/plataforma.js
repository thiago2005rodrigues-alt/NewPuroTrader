// Troca de plataforma (MT5, B3, Cripto, Nasdaq) e o liga/desliga geral do dashboard.
import { $, esc } from '../comum/util.js';
import { refreshChips, decorateAssets } from '../ferramentas/mercados.js';
import { switchTo, stopLive, setFeed } from './aovivo.js';
import { state, store, plat, curSymbol, narrator } from './estado.js';
import { renderModules } from './modulos.js';
import { renderClock } from './sessoes.js';

export function setPlatform(id) {
  state.platform = id;
  store.setItem('npt-platform', id);
  applyPlatformUi();
  if (state.power) switchTo(state.symbol, state.tf);
  refreshChips();
}

export function applyPlatformUi() {
  const p = plat();
  const saved = store.getItem(`npt-symbol-${p.id}`);
  state.symbol = p.ativos.some((a) => a.symbol === saved) ? saved : p.ativos[0].symbol;
  const tfSalvo = store.getItem(`npt-tf-${p.id}`);
  if (tfSalvo && state.cfg.timeframes.includes(tfSalvo)) state.tf = tfSalvo;
  $('platformSel').value = p.id;
  $('assets').innerHTML = p.ativos
    .map(
      (a) =>
        `<button type="button" data-sym="${esc(a.symbol)}" aria-pressed="false" title="${esc(a.nome)}"><b translate="no">${esc(a.symbol)}</b><span>${esc(a.curto)}</span></button>`,
    )
    .join('');
  document.querySelectorAll('.cur').forEach((el) => (el.textContent = curSymbol(p.moeda)));
  $('riskForm').saldo.value = p.moeda === 'BRL' ? '5000' : '1000';
  $('riskOut').textContent = '';
  document.querySelectorAll('[data-conta="saldo"]').forEach((el) => (el.textContent = `${curSymbol(p.moeda)} —`));
  renderClock(state.snap?.status?.mercado);
  decorateAssets();
}

export function setPower(on, { initial = false } = {}) {
  state.power = on;
  store.setItem('npt-power', on ? '1' : '0');
  document.body.classList.toggle('power-off', !on);
  const b = $('powerBtn');
  b.setAttribute('aria-pressed', String(on));
  $('powerLabel').textContent = on ? 'Dashboard ligado' : 'Dashboard desligado';
  b.title = on ? 'Desligar o dashboard: para gráfico, notícias, voz, bot e cérebro' : 'Ligar o dashboard';
  $('offScreen').hidden = on;
  document.querySelectorAll('.view').forEach((v) => (v.hidden = !on || v.dataset.view !== state.view));
  renderModules();
  if (on) {
    switchTo(state.symbol, state.tf);
    clearInterval(state.clockTimer);
    state.clockTimer = setInterval(() => renderClock(state.snap?.status?.mercado), 60e3);
    state.sessoesAntes = null;
  } else {
    stopLive();
    clearInterval(state.newsTimer);
    clearInterval(state.clockTimer);
    narrator.stop();
    setFeed('off', 'Dashboard desligado');
    if (!initial) $('powerOn').focus();
  }
  if (on && !initial && document.activeElement === document.body) $('main').focus();
}
