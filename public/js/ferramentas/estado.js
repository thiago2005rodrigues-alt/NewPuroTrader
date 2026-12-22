// O que as ferramentas guardam por usuário: favoritos, alertas, desenhos e diário.

export const store = window.localStorage;
export let app = null; // contexto vindo do site (estado, gráfico, api, avisos)

export function definirApp(ctx) {
  app = ctx;
}

export const guardado = { favs: [], mercados: null, alerts: {}, mtfTimer: null, diario: null, usuario: 'local' };
const key = (k) => `npt-${guardado.usuario}-${k}`;

export const load = (k, d) => {
  try {
    return JSON.parse(store.getItem(key(k)) || 'null') ?? d;
  } catch {
    return d;
  }
};

const syncTimers = {};

export function save(k, v) {
  store.setItem(key(k), JSON.stringify(v));
  clearTimeout(syncTimers[k]);
  syncTimers[k] = setTimeout(() => app.api(`/api/dados/${k}`, { method: 'POST', body: { valor: v } }).catch(() => {}), 3000);
}
