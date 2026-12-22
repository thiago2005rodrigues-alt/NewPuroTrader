// Viés do tempo gráfico maior ao lado do atual (ex.: M5 mostra o H1).
import { forcaSinal } from '../comum/explica.js';
import { $, esc } from '../comum/util.js';
import { app } from './estado.js';

const HIGHER = { M1: 'M15', M5: 'H1', M15: 'H4', H1: 'D1', H4: 'D1', D1: null };
const VIES = { comprador: ['up', 'comprador'], vendedor: ['down', 'vendedor'], neutro: ['', 'sem viés'] };

// ---------- visão multi-tempo ----------
export async function loadMtf() {
  const st = app.state;
  const up = HIGHER[st.tf];
  const chip = $('mtfChip');
  if (!up) return (chip.textContent = '');
  const r = await fetch(`/api/snapshot?symbol=${encodeURIComponent(st.symbol)}&tf=${up}`).catch(() => null);
  if (!r?.ok) return (chip.textContent = '');
  const s = await r.json();
  const a = s.analysis;
  if (!a?.pronto) return (chip.textContent = '');
  const [cls, nome] = VIES[a.confluencia.vies];
  chip.innerHTML = `${esc(up)}: <b class="${cls}">${nome}</b> · força ${forcaSinal(a.confluencia.score).nivel.toLowerCase()} · estrutura ${esc(a.estrutura.tendencia)}${s.status?.simulado ? ' <small class="muted">simulado</small>' : ''}`;
}
