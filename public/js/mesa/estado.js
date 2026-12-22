// Estado e preferências da Mesa, e qual conta está em uso (demo ou replay).

export const store = window.localStorage;
export let app = null; // contexto vindo do site (estado, gráfico, api, avisos)

export function definirApp(ctx) {
  app = ctx;
}

export let contaDemo = null; // conta demo (conta/index.js)

export function definirContaDemo(m) {
  contaDemo = m;
}

export let modReplay = null; // replay.js (carregado só quando usado)

export async function carregarReplay() {
  modReplay ||= await import('./replay.js');
  return modReplay;
}

// conta em uso: a de replay durante o replay, a demo no resto do tempo
export const contaEmUso = () => (modReplay?.ativo() ? modReplay.adaptador : contaDemo);

export const mesa = {
  lado: 'compra',
  tipo: 'mercado',
  boleta: null, // { entrada, stop, alvo }
  parecer: null,
  confirmando: false,
  aba: 'posicoes',
  cotacoes: {},
  extras: [], // gráficos adicionais
  cfg: null,
};

// ---------- preferências da Mesa (também editadas em Personalizar) ----------
export const MESA_PADRAO = { lista: true, bot: true, gavetaAberta: false, graficos: 1, riscoPct: 1, confirmar: true };

export function loadMesaCfg() {
  try {
    return { ...MESA_PADRAO, ...JSON.parse(store.getItem('npt-mesa-cfg') || '{}') };
  } catch {
    return { ...MESA_PADRAO };
  }
}

export const dec = () => app.state.snap?.spec?.decimals ?? 2;
export const raw = (n) => (n == null || !Number.isFinite(n) ? '' : Number(n).toFixed(dec()));
export const precoAgora = () => app.state.snap?.candles?.at(-1)?.c ?? null;
