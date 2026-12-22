// Situação de cada ativo agora: aberto ou fechado, minutos até mudar, sessão em curso e liquidez relativa.
import { marketStatus } from './sessions.js';
import { ASSETS, PLATFORMS } from '../platforms.js';

// Minutos até o estado (aberto/fechado) mudar: varre em passos de 15 min por até 8 dias e refina por minuto.
export function minutesToChange(classe, date = new Date()) {
  const now = marketStatus(classe, date).aberto;
  const at = (m) => marketStatus(classe, new Date(date.getTime() + m * 60e3)).aberto;
  const LIMIT = 8 * 24 * 60;
  let prev = 0;
  for (let m = 15; m <= LIMIT; m += 15) {
    if (at(m) !== now) {
      for (let k = prev + 1; k <= m; k++) if (at(k) !== now) return k;
      return m;
    }
    prev = m;
  }
  return null; // não muda (cripto 24/7)
}

// 0 (sem liquidez) a 3 (máxima) para comparar ativos agora
export function liquidity(classe, status) {
  if (!status.aberto) return 0;
  const ativas = new Set(status.sessions.filter((s) => s.ativa).map((s) => s.id));
  if (classe === 'fx') return status.overlapLondresNY ? 3 : ativas.has('londres') || ativas.has('novayork') ? 2 : 1;
  if (classe === 'index' || classe === 'usacao') return 3; // NDX e ações dos EUA só contam abertos no pregão de NY
  if (classe === 'crypto') return ativas.has('novayork') || ativas.has('londres') ? 2 : 1;
  if (classe.startsWith('b3')) return 3;
  return 1;
}

const NOMES = { asia: 'Ásia', londres: 'Londres', novayork: 'Nova York', b3futuros: 'B3 WIN/WDO', b3acoes: 'B3 ações' };

const GLOBAIS = ['asia', 'londres', 'novayork'];
const RELEVANTES = {
  fx: GLOBAIS,
  index: ['novayork'],
  usacao: ['novayork'],
  crypto: GLOBAIS,
  b3futuro: ['b3futuros'],
  b3acao: ['b3acoes'],
  b3indice: ['b3acoes'],
};

const cache = { at: 0, data: null };
export function marketsNow(date = new Date(), { useCache = true } = {}) {
  if (useCache && cache.data && Date.now() - cache.at < 60e3) return cache.data;
  const porClasse = {};
  for (const classe of new Set(Object.values(ASSETS).map((a) => a.classe))) {
    const st = marketStatus(classe, date);
    porClasse[classe] = {
      aberto: st.aberto,
      minutosAteMudar: minutesToChange(classe, date),
      sessoes: st.sessions.filter((s) => s.ativa && RELEVANTES[classe].includes(s.id)).map((s) => NOMES[s.id] || s.id),
      liquidez: liquidity(classe, st),
      feriado: st.feriado || null,
    };
  }
  const ativos = Object.entries(PLATFORMS).flatMap(([pid, p]) =>
    p.ativos.map((s) => ({ plataforma: pid, symbol: s, nome: ASSETS[s].curto, classe: ASSETS[s].classe, ...porClasse[ASSETS[s].classe] })),
  );
  const abertos = ativos.filter((a) => a.aberto);
  const max = Math.max(0, ...abertos.map((a) => a.liquidez));
  for (const a of ativos) a.destaque = a.aberto && a.liquidez === max && max > 0;
  const data = { hora: date.toISOString(), ativos };
  if (useCache) Object.assign(cache, { at: Date.now(), data });
  return data;
}
