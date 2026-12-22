// Replay de mercado: um dia passado vela a vela, com a leitura do motor de cada vela calculada só com o que
// existia até ela (nada do futuro). O navegador recebe as velas, as séries (médias e RSI são causais: o valor
// na vela i só usa velas até i) e uma leitura compacta por vela do dia.
import { SYMBOLS, TIMEFRAMES } from './config.js';
import { pickProvider, simulated } from './feeds/providers.js';
import { analyze } from './engine/analysis.js';
import { applyRules } from './engine/regras.js';
import { loadBiblioteca } from './estudos/biblioteca.js';
import { redact } from './feeds/b3.js';

export const MAX_PASSOS = 300;
const diaBrt = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(t * 1000));

// Dias disponíveis no histórico com leitura possível (pelo menos 60 velas antes)
export function diasDisponiveis(candles, minVelas = 60) {
  const out = [];
  for (let i = minVelas; i < candles.length; i++) {
    const d = diaBrt(candles[i].t);
    if (out.at(-1) !== d) out.push(d);
  }
  return out;
}

const compacta = (a) => {
  if (!a?.pronto) return { pronto: false, motivo: a?.motivo };
  const { series, ...resto } = a;
  return resto;
};

export function montarReplay(candles, dia, { decimals = 2, assetClass = 'fx', biblioteca = null } = {}) {
  const dias = diasDisponiveis(candles);
  const alvo = dias.includes(dia) ? dia : dias.at(-2) || dias.at(-1);
  if (!alvo) return { erro: 'Histórico curto demais para replay.' };
  let inicio = candles.findIndex((c, i) => i >= 60 && diaBrt(c.t) === alvo);
  let fim = inicio;
  while (fim + 1 < candles.length && diaBrt(candles[fim + 1].t) === alvo) fim++;
  if (fim - inicio + 1 > MAX_PASSOS) fim = inicio + MAX_PASSOS - 1;
  const ate = candles.slice(0, fim + 1);
  const leituras = [];
  for (let i = inicio; i <= fim; i++) {
    const fechadas = ate.slice(0, i + 1);
    const a = analyze(fechadas, { decimals, assetClass });
    leituras.push(
      compacta(biblioteca ? applyRules(a, biblioteca, { candles: fechadas, assetClass, date: new Date(fechadas.at(-1).t * 1000) }) : a),
    );
  }
  const full = analyze(ate, { decimals, assetClass });
  return { dia: alvo, dias, candles: ate, inicio, fim, leituras, series: full.series || null };
}

export async function replayDe(symbol, tf, dia) {
  const spec = SYMBOLS[symbol];
  if (!spec || !TIMEFRAMES[tf]) throw new Error('Ativo ou tempo gráfico inválido.');
  let provider = pickProvider(symbol);
  let candles;
  let motivo = null;
  try {
    candles = await provider.history(symbol, tf);
  } catch (e) {
    motivo = redact(e.message);
    provider = simulated;
    candles = await simulated.history(symbol, tf);
  }
  const biblioteca = await loadBiblioteca().catch(() => null);
  const r = montarReplay(candles.slice(0, -1), dia, { decimals: spec.decimals, assetClass: spec.classe, biblioteca });
  return { symbol, tf, spec, simulado: provider.id === 'simulado', motivo, ...r };
}
