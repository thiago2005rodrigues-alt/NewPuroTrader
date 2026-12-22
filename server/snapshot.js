// Snapshot sem estado (usado na Vercel, onde não há processo rodando o tempo todo).
// Busca o histórico, analisa e gera a narração comparando a última vela fechada com a anterior.
import { SYMBOLS, TIMEFRAMES } from './config.js';
import { pickProvider, simulated } from './feeds/providers.js';
import { analyze, narrate } from './engine/analysis.js';
import { statusFor } from './feeds/hub.js';
import { loadAdminConfig } from './acesso/adminconfig.js';
import { applyRules } from './engine/regras.js';
import { loadBiblioteca } from './estudos/biblioteca.js';
import { safeSettlement, redact } from './feeds/b3.js';

// Intervalo de atualização (e cache na CDN) por ativo/timeframe.
// Twelve Data grátis = 800 créditos/dia e 8/min: 30 s dá ~6,5 h de tela aberta por dia em um ativo.
export function pollSeconds(symbol, tf) {
  if (SYMBOLS[symbol]?.binance) return 5; // Binance não tem cota apertada
  return ['M1', 'M5', 'M15'].includes(tf) ? 30 : 120;
}

export async function buildSnapshot(symbol, tf) {
  const spec = SYMBOLS[symbol];
  if (!spec) throw new Error('Ativo inválido');
  if (!TIMEFRAMES[tf]) throw new Error('Timeframe inválido');
  let provider = pickProvider(symbol);
  let candles;
  let motivoFallback = null;
  try {
    candles = await provider.history(symbol, tf);
  } catch (e) {
    motivoFallback = redact(e.message);
    provider = simulated;
    candles = await provider.history(symbol, tf);
  }
  let minVelas = 60;
  try {
    minVelas = (await loadAdminConfig()).motores.analise.params.minVelas;
  } catch {}
  const opts = { decimals: spec.decimals, assetClass: spec.classe, minVelas };
  const closed = candles.slice(0, -1); // última vela ainda está em formação
  const bib = await loadBiblioteca().catch(() => null);
  const cur = applyRules(analyze(closed, opts), bib, { candles: closed, assetClass: spec.classe });
  const prev = applyRules(analyze(closed.slice(0, -1), opts), bib, { candles: closed.slice(0, -1), assetClass: spec.classe });
  const lastT = closed.at(-1)?.t ?? 0;
  const ctx = { symbol, tf, decimals: spec.decimals };
  const textos = [...narrate(null, cur, ctx), ...narrate(prev, cur, ctx)];
  const narration = textos.map((texto, i) => ({
    id: `${lastT}:${i === 0 ? 'resumo' : texto}`,
    t: lastT * 1000,
    texto,
    tipo: i === 0 ? 'resumo' : 'mercado',
  }));
  return {
    symbol,
    tf,
    spec,
    candles: candles.slice(-500),
    analysis: cur,
    status: statusFor(provider, symbol, motivoFallback, spec, await safeSettlement(symbol)),
    narration,
    pollMs: pollSeconds(symbol, tf) * 1000,
  };
}
