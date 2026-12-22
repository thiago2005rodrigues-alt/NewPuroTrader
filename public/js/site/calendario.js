// Calendário econômico: linhas no gráfico e semáforo do painel do bot.
import { api } from '../comum/api.js';
import { state, chart } from './estado.js';
import { mesaMod } from './modulos.js';

// ---------- calendário econômico real (linhas no gráfico, semáforo e parecer) ----------
export async function loadCalendario() {
  const symbol = state.symbol;
  const r = await api(`/api/calendario?symbol=${encodeURIComponent(symbol)}`).catch(() => null);
  if (!r?.ok || symbol !== state.symbol) return;
  state.calendario = r.data;
  const sym = (e) => `${e.pais} ${e.titulo}`;
  chart.eventos = (r.data.eventos || []).map((e) => ({ t: Math.floor(e.t / 1000), rotulo: sym(e), impacto: e.impacto }));
  chart.draw();
  mesaMod?.renderBotPanel();
}
