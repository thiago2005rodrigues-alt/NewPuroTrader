// Estado único do site (ativo, tempo gráfico, tela, preferências), o gráfico principal, a voz e os formatos de número e data.
import { api } from '../comum/api.js';
import { loadLayout } from '../comum/prefs.js';
import { $, BRT } from '../comum/util.js';
import { CandleChart } from '../grafico/velas.js';
import { Narrator } from './voz.js';

export const store = window.localStorage;
export const MODULES = { projecoes: 'Projeções', conta: 'Conta demo', bot: 'Bot', cerebro: 'Cérebro' };
export const MODULE_GENDER = { projecoes: 'as', conta: 'a', bot: 'o', cerebro: 'o' };

export const state = {
  cfg: null,
  platform: store.getItem('npt-platform') || 'mt5',
  symbol: null,
  tf: store.getItem('npt-tf') || 'M5',
  snap: null,
  es: null,
  pollTimer: null,
  newsTimer: null,
  clockTimer: null,
  history: [],
  lastPrice: null,
  seen: new Set(),
  power: store.getItem('npt-power') !== '0',
  layout: loadLayout(store),
  view: 'painel',
  modules: Object.fromEntries(Object.keys(MODULES).map((k) => [k, store.getItem(`npt-mod-${k}`) === '1'])),
  carPaused: store.getItem('npt-car-paused') === '1',
  carFiltro: store.getItem('npt-car-filtro') || 'todas',
  carVel: store.getItem('npt-car-vel') || 'normal',
  carHoriz: null,
};

export const chart = new CandleChart($('chart'));
export const narrator = new Narrator({ api });

// Plataforma salva já no primeiro paint (o select vem com as três opções no HTML)
$('platformSel').value = state.platform;

export const timeFmt = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: BRT });
export const timeSecFmt = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: BRT });
export const dateTimeFmt = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: BRT,
});
export const shortWhen = (t) => (Date.now() - t < 20 * 3600e3 ? timeFmt.format(new Date(t)) : dateTimeFmt.format(new Date(t)));
export const plat = () => state.cfg.plataformas.find((p) => p.id === state.platform) || state.cfg.plataformas[0];
export const asset = (sym = state.symbol) => plat().ativos.find((a) => a.symbol === sym);
export const curSymbol = (moeda) => (moeda === 'BRL' ? 'R$' : 'US$');
export const decimals = () => state.snap?.spec?.decimals ?? asset()?.decimals ?? 2;
export const fmt = (n) =>
  n == null || Number.isNaN(n)
    ? '—'
    : new Intl.NumberFormat('pt-BR', { minimumFractionDigits: decimals(), maximumFractionDigits: decimals() }).format(n);
export const raw = (n) => (n == null ? '' : Number(n).toFixed(decimals()));
