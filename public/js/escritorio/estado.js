// Estado do Escritório (andares, equipe, ideias, chaves da recepção) e consultas rápidas a ele.
import { inicioDiaBrasilia, inicioSemanaBrasilia } from './agentes.js';
import { PREDIO } from './predio.js';
import { criarSom } from './som.js';

export const store = (() => {
  try {
    localStorage.setItem('npt-t', '1');
    return localStorage;
  } catch {
    const m = new Map();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
  }
})();

export const estado = {
  cfg: null,
  plat: store.getItem('npt-esc-andar') || 'mt5',
  andares: {},
  mt5: [],
  snaps: new Map(), // "symbol|tf" -> { snap, em }
  buscando: new Set(),
  aberto: null, // id do funcionário na ficha
  computador: null, // id do funcionário com o computador aberto
  abaP: 'resultado',
  abaM: 'resultado',
  cena: null,
  som: criarSom(),
  sincroniza: false,
  simulado: false,
  equipe: {},
  ideias: {},
  sombras: {},
  sugestoes: {},
  radar: {}, // symbol -> resposta de /api/personalidades
  radarEm: {},
  noticias: {}, // symbol -> notícias ao vivo
  calendario: {}, // symbol -> eventos econômicos
  noticiasEm: {},
  conhecimento: { em: 0, materiais: [], placar: {} }, // lições dos vídeos e e-books
  autonomia: store.getItem('npt-esc-autonomia') || 'total',
  ultimo: {},
  modo24h: false,
  piso: PREDIO, // sempre começa no prédio inteiro: quem usa escolhe o andar
  desligado: false,
  mercadoOff: {},
  recLog: [],
  authAtivo: false,
};

try {
  const r = JSON.parse(store.getItem('npt-esc-recepcao') || '{}');
  estado.desligado = Boolean(r.desligado);
  estado.mercadoOff = r.mercadoOff || {};
  estado.recLog = Array.isArray(r.log) ? r.log.slice(-30) : [];
} catch {}

export const salvarRecepcao = () =>
  store.setItem(
    'npt-esc-recepcao',
    JSON.stringify({ desligado: estado.desligado, mercadoOff: estado.mercadoOff, log: estado.recLog.slice(-30) }),
  );
export const platCfg = (id = estado.plat) => estado.cfg.plataformas.find((p) => p.id === id);
export const ativo = (symbol, plat = estado.plat) => platCfg(plat)?.ativos.find((a) => a.symbol === symbol);
export const moedaDe = (plat = estado.plat) => platCfg(plat)?.moeda || 'USD';

export const fmtMoeda = (v, moeda = moedaDe(), sinal = false) => {
  if (v == null || Number.isNaN(v)) return '—';
  const s = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: moeda }).format(v);
  return sinal && v > 0 ? `+${s}` : s;
};

export const hhmm = (ms) =>
  new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }).format(new Date(ms));
export const tradersDoAndar = () => [...(estado.andares[estado.plat] || []), ...(estado.plat === 'mt5' ? estado.mt5 : [])];
export const equipeDoAndar = () => estado.equipe[estado.plat] || [];
export const membro = (funcao) => equipeDoAndar().find((m) => m.funcao === funcao && m.ligado !== false);
export const ideiasDoAndar = () => (estado.ideias[estado.plat] = estado.ideias[estado.plat] || []);
export const pendentesHead = () =>
  ideiasDoAndar().filter((i) => i.status === 'pendente').length +
  alertasPendentes().length +
  (estado.sugestoes[estado.plat] || []).filter((x) => !x.decidida).length;

export function alertasPendentes() {
  const out = [];
  const simbolos = new Set((estado.andares[estado.plat] || []).map((a) => a.symbol));
  for (const sym of simbolos) for (const a of estado.radar[sym]?.alertas || []) if (!a.decisao) out.push(a);
  return out;
}

export const opts = () => {
  const precos = {};
  for (const [k, v] of estado.snaps) precos[k.split('|')[0]] = v.snap.candles.at(-1)?.c;
  return { precos, hojeInicioMs: inicioDiaBrasilia(), semanaInicioMs: inicioSemanaBrasilia() };
};
