// Salva e carrega o Escritório (navegador e servidor) e lê as contas MT5 do relatório.
import { api } from '../comum/api.js';
import { serializarAndar, carregarAndar, andarPadrao, agenteMt5 } from './agentes.js';
import { FUNCOES, equipePadrao, AUTONOMIAS } from './equipe.js';
import { estado, store } from './estado.js';
import { prepararAndar } from './turno.js';

// ---------- persistência ----------
export function salvar() {
  for (const [p, ags] of Object.entries(estado.andares)) store.setItem(`npt-esc-${p}`, serializarAndar(ags));
  for (const [p, eq] of Object.entries(estado.equipe)) store.setItem(`npt-esc-eq-${p}`, JSON.stringify(eq));
  for (const [p, li] of Object.entries(estado.ideias)) store.setItem(`npt-esc-ideias-${p}`, JSON.stringify(li.slice(-60)));
  for (const [p, li] of Object.entries(estado.sombras)) store.setItem(`npt-esc-sombras-${p}`, JSON.stringify(li.slice(-40)));
  if (!estado.sincroniza) return;
  clearTimeout(salvar.tm);
  salvar.tm = setTimeout(() => {
    const valor = {
      versao: 1,
      atualizado: Date.now(),
      autonomia: estado.autonomia,
      equipe: estado.equipe,
      andares: Object.fromEntries(Object.entries(estado.andares).map(([p, a]) => [p, JSON.parse(serializarAndar(a)).agentes])),
    };
    api('/api/dados/escritorio', { method: 'POST', body: { valor } }).catch(() => {});
  }, 4000);
}

export async function carregar() {
  for (const p of estado.cfg.plataformas) {
    const raw = store.getItem(`npt-esc-${p.id}`);
    estado.andares[p.id] = raw ? carregarAndar(raw, p.id, p.moeda) : andarPadrao(p.id, p.moeda);
    const ler = (k, def) => {
      try {
        const v = JSON.parse(store.getItem(k));
        return Array.isArray(v) ? v : def;
      } catch {
        return def;
      }
    };
    estado.equipe[p.id] = ler(`npt-esc-eq-${p.id}`, null)?.filter((m) => FUNCOES[m.funcao]) || equipePadrao(p.id);
    estado.ideias[p.id] = ler(`npt-esc-ideias-${p.id}`, []);
    estado.sombras[p.id] = ler(`npt-esc-sombras-${p.id}`, []);
    prepararAndar(estado, p.id, p.moeda);
  }
  const r = await api('/api/dados/escritorio').catch(() => null);
  if (r?.ok && r.data.sincronizado) {
    estado.sincroniza = true;
    const v = r.data.valor;
    const localAt = Number(store.getItem('npt-esc-atualizado') || 0);
    if (v?.versao === 1 && v.andares && v.atualizado > localAt) {
      for (const [p, ags] of Object.entries(v.andares)) if (estado.andares[p] && Array.isArray(ags) && ags.length) estado.andares[p] = ags;
      for (const [p, eq] of Object.entries(v.equipe || {}))
        if (estado.equipe[p] && Array.isArray(eq) && eq.length) estado.equipe[p] = eq.filter((m) => FUNCOES[m.funcao]);
      if (AUTONOMIAS[v.autonomia]) estado.autonomia = v.autonomia;
    }
  }
}

export async function carregarMt5() {
  const r = await api('/api/escritorio').catch(() => null);
  if (!r?.ok) return;
  estado.mt5 = (r.data.contas || []).map(agenteMt5);
  estado.recebeRelatorios = r.data.recebeRelatorios;
}
