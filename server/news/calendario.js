// Calendário econômico real (fonte pública e gratuita): semana atual do ForexFactory em JSON
// (nfs.faireconomy.media). Cache de 1 h por instância; se a fonte falhar, usa a última cópia boa
// e, sem nenhuma cópia, o site volta para as janelas fixas de horário (explica.js → proximosEventos).
import { record } from '../metrics.js';

export const FONTE_URL = process.env.CALENDARIO_URL || 'https://nfs.faireconomy.media/ff_calendar_thisweek.json';
const TTL = 60 * 60e3;
const IMPACTO = { High: 'alto', Medium: 'medio', Low: 'baixo', Holiday: 'feriado' };

export function parseForexFactory(json) {
  if (!Array.isArray(json)) return [];
  return json
    .map((e) => {
      const t = Date.parse(e?.date);
      if (!Number.isFinite(t) || typeof e?.title !== 'string') return null;
      return {
        t,
        titulo: e.title.slice(0, 120),
        pais: String(e.country || '')
          .toUpperCase()
          .slice(0, 4),
        impacto: IMPACTO[e.impact] || 'baixo',
        previsao: e.forecast ? String(e.forecast).slice(0, 20) : null,
        anterior: e.previous ? String(e.previous).slice(0, 20) : null,
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.t - b.t);
}

// Moedas que mexem com cada ativo. USD mexe com quase tudo (dólar, juros americanos).
const MOEDAS = {
  'XAU/USD': ['USD'],
  'EUR/USD': ['USD', 'EUR'],
  'USD/BRL': ['USD', 'BRL'],
  NDX: ['USD'],
  'BTC/USD': ['USD'],
  'ETH/USD': ['USD'],
  'SOL/USD': ['USD'],
  'BNB/USD': ['USD'],
  'XRP/USD': ['USD'],
  QQQ: ['USD'],
  NVDA: ['USD'],
  AAPL: ['USD'],
  MSFT: ['USD'],
  TSLA: ['USD'],
  WIN: ['BRL', 'USD'],
  WDO: ['BRL', 'USD'],
  IBOV: ['BRL', 'USD'],
  PETR4: ['BRL', 'USD'],
  VALE3: ['BRL', 'USD', 'CNY'],
  ITUB4: ['BRL'],
  BOVA11: ['BRL', 'USD'],
};
export const moedasDoAtivo = (symbol) => MOEDAS[symbol] || ['USD'];

export function eventosDoAtivo(
  eventos,
  symbol,
  { de = Date.now() - 24 * 3600e3, ate = Date.now() + 7 * 24 * 3600e3, impactos = ['alto', 'medio'] } = {},
) {
  const m = new Set(moedasDoAtivo(symbol));
  return eventos.filter((e) => m.has(e.pais) && impactos.includes(e.impacto) && e.t >= de && e.t <= ate);
}

let cache = { at: 0, eventos: null, erro: null };
export const _resetCalendario = () => (cache = { at: 0, eventos: null, erro: null });

export async function carregarCalendario({ fetchFn = (...a) => fetch(...a), agora = Date.now() } = {}) {
  if (cache.eventos && agora - cache.at < TTL) return { eventos: cache.eventos, fonte: 'ForexFactory', atualizado: cache.at, erro: null };
  try {
    const r = await fetchFn(FONTE_URL, {
      headers: { accept: 'application/json', 'user-agent': 'newpurotrader/1.0' },
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const eventos = parseForexFactory(await r.json());
    record('calendario', true);
    cache = { at: agora, eventos, erro: null };
    return { eventos, fonte: 'ForexFactory', atualizado: agora, erro: null };
  } catch (e) {
    const msg = `Calendário econômico indisponível (${e.name === 'TimeoutError' ? 'tempo esgotado' : e.message}).`;
    record('calendario', false, msg);
    if (cache.eventos)
      return { eventos: cache.eventos, fonte: 'ForexFactory', atualizado: cache.at, erro: `${msg} Mostrando a última cópia.` };
    return { eventos: [], fonte: null, atualizado: null, erro: `${msg} Usando os horários fixos.` };
  }
}

// Formato do parecer e do semáforo: { texto, curto, emMin, impacto }
export function proximosDoCalendario(eventos, symbol, { agora = Date.now(), horas = 3 } = {}) {
  return eventosDoAtivo(eventos, symbol, { de: agora, ate: agora + horas * 3600e3, impactos: ['alto'] }).map((e) => ({
    texto: `${e.pais} ${e.titulo} (alto impacto)`,
    curto: `${e.pais} ${e.titulo}`,
    emMin: Math.max(0, Math.round((e.t - agora) / 60e3)),
    impacto: e.impacto,
    t: e.t,
  }));
}
