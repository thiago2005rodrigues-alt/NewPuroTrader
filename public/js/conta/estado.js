// Estado da conta demo (contas, cérebro, bot e metas), onde ele é guardado e os formatos usados nas telas.
import { BRT } from '../comum/util.js';
import { pickNewer, createAccount, SALDO_PADRAO } from './demo.js';

export const hoje = () => new Intl.DateTimeFormat('en-CA', { timeZone: BRT }).format(new Date());
export const hojeInicioMs = () => Date.parse(`${hoje()}T00:00:00-03:00`);
export const pct = (x) => (x == null ? '—' : `${(x * 100).toFixed(0)}%`);
export const agoraHHMM = () =>
  new Intl.DateTimeFormat('pt-BR', { timeZone: BRT, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
export let app = null; // contexto vindo do site (estado, gráfico, api, avisos)

export function definirApp(ctx) {
  app = ctx;
}

export const dados = {
  demo: null, // { contas: { mt5, b3, cripto }, atualizado }
  brain: null,
  bot: null, // { cfg, log }
  lastCandleKey: null,
  lastBotMotivo: null,
  review: null, // posição do histórico em destaque no gráfico
  syncTimers: {},
  usuario: 'local',
};

// ---------- armazenamento local + servidor ----------
const lsKey = (k) => `npt-${dados.usuario}-${k}`;

export function loadLocal(k) {
  try {
    return JSON.parse(localStorage.getItem(lsKey(k)) || 'null');
  } catch {
    return null;
  }
}

export function save(k) {
  const v = k === 'demo' ? dados.demo : k === 'cerebro' ? dados.brain : k === 'metas' ? dados.metas : dados.bot;
  v.atualizado = Date.now();
  try {
    localStorage.setItem(lsKey(k), JSON.stringify(v));
  } catch {
    // armazenamento cheio: corta o histórico mais antigo do cérebro
    if (k === 'cerebro') dados.brain.registros = dados.brain.registros.slice(-1000);
  }
  clearTimeout(dados.syncTimers[k]);
  dados.syncTimers[k] = setTimeout(() => app.api(`/api/dados/${k}`, { method: 'POST', body: { valor: v } }).catch(() => {}), 3000);
}

export async function syncFromServer(k, local) {
  const r = await app.api(`/api/dados/${k}`).catch(() => null);
  return r?.ok && r.data.sincronizado ? pickNewer(local, r.data.valor) : local;
}

export function conta(platId = app.state.platform) {
  if (!dados.demo.contas[platId]) {
    const moeda = app.platform(platId)?.moeda || 'USD';
    dados.demo.contas[platId] = createAccount({ moeda, saldoInicial: SALDO_PADRAO[moeda] });
  }
  return dados.demo.contas[platId];
}

export const money = (v, moeda) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: moeda }).format(Math.abs(v) < 0.005 ? 0 : v);
export const fmtPx = (symbol, v) => app.fmtPrice(symbol, v);
export const qty = (v) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 5 }).format(v);
export const moduloLigado = (k) => app.moduleOn(k);

export function precoAtual(symbol) {
  return symbol === app.state.symbol ? app.state.snap?.candles?.at(-1)?.c : null;
}
