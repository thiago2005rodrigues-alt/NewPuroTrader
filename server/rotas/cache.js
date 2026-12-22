// Guarda respostas por alguns segundos para poupar a cota das fontes: snapshot de cada ativo e cotações da Binance.
import { SYMBOLS, BINANCE_REST_URL } from '../config.js';
import { pollSeconds } from '../snapshot.js';

// Preço e variação de 24 h de todos os ativos da Binance numa chamada (lista de ativos da Mesa)
let binCache = { at: 0, p: null };
export async function binanceQuotes() {
  if (binCache.p && Date.now() - binCache.at < 30e3) return binCache.p;
  const ativos = Object.entries(SYMBOLS).filter(([, s]) => s.binance);
  const p = (async () => {
    const r = await fetch(
      `${BINANCE_REST_URL}/api/v3/ticker/24hr?symbols=${encodeURIComponent(JSON.stringify(ativos.map(([, s]) => s.binance)))}`,
      { signal: AbortSignal.timeout(8000) },
    );
    if (!r.ok) throw new Error(`Binance respondeu HTTP ${r.status}.`);
    const lista = await r.json();
    const itens = {};
    for (const [sym, s] of ativos) {
      const q = lista.find((x) => x.symbol === s.binance);
      if (q) itens[sym] = { preco: Number(q.lastPrice), varPct: Number(q.priceChangePercent), t: null, referencia: false };
    }
    return { itens, fonte: 'Binance', motivo: null };
  })();
  binCache = { at: Date.now(), p };
  try {
    return await p;
  } catch (e) {
    binCache = { at: 0, p: null };
    throw e;
  }
}

// Cache de snapshot por instância: com login ativo a CDN não guarda, então isto protege as cotas das fontes.
const snapCache = new Map();
export async function cachedSnapshot(symbol, tf, fn) {
  const key = `${symbol}|${tf}`;
  const hit = snapCache.get(key);
  if (hit && Date.now() - hit.at < pollSeconds(symbol, tf) * 1000) return hit.p;
  const p = fn(symbol, tf);
  snapCache.set(key, { at: Date.now(), p });
  try {
    const s = await p;
    if (s.status?.simulado) snapCache.delete(key); // simulado não fica guardado: a próxima tentativa busca dado real
    return s;
  } catch (e) {
    snapCache.delete(key);
    throw e;
  }
}
