// Pontuação de impacto de notícia por ativo.
// Cada regra liga um tema a fatores macro; cada ativo tem exposição a esses fatores.
// Resultado: impacto 0-100, direção para o ativo e o motivo em português.

// Fatores: usd (força do dólar), risco (apetite a risco), refugio (busca por proteção),
// eur, brl, cripto (fluxo específico de cripto), tech (big techs/IA)
const RULES = [
  { re: /\b(fomc|federal reserve|the fed|powell|fed (chair|officials?|minutes))\b/i, peso: 0.9, f: {}, tema: 'Fed / política monetária dos EUA' },
  { re: /\b(rate hike|hawkish|higher for longer|raise[sd]? rates|tightening)\b|alta (de|dos) juros/i, peso: 0.9, f: { usd: 1, risco: -0.6 }, tema: 'Juros mais altos (tom duro)' },
  { id: 'adiaCorte', re: /\b(cuts?|easing)\b.{0,40}\b(later than expected|delayed|on hold|pushed back)\b|\b(fewer|no|delay(s|ed)?|postpone[sd]?) (rate )?cuts?\b|adia(r|m)? (o )?corte/i, peso: 0.9, f: { usd: 0.8, risco: -0.5 }, tema: 'Corte de juros adiado (tom duro)' },
  { id: 'corte', anuladoPor: ['adiaCorte', 'bceDuro', 'bceBrando'], re: /\b(rate cuts?|dovish|cut[s]? rates|easing|lower rates)\b|corte (de|dos) juros/i, peso: 0.9, f: { usd: -1, risco: 0.6 }, tema: 'Corte de juros (tom brando)' },
  { re: /\b(cpi|inflation|pce|ppi)\b|infla[çc][ãa]o/i, peso: 0.8, f: {}, tema: 'Inflação' },
  { re: /\b(hotter|higher)[- ]than[- ]expected (inflation|cpi)|inflation (rises|jumps|accelerat)/i, peso: 0.85, f: { usd: 0.8, risco: -0.5 }, tema: 'Inflação acima do esperado' },
  { re: /\b(cooler|lower)[- ]than[- ]expected (inflation|cpi)|inflation (eases|cools|slows)/i, peso: 0.85, f: { usd: -0.8, risco: 0.5 }, tema: 'Inflação abaixo do esperado' },
  { re: /\b(nonfarm|non-farm|payrolls|jobs report|unemployment|jobless claims)\b|payroll/i, peso: 0.85, f: {}, tema: 'Emprego nos EUA (NFP)' },
  { re: /\b(recession|slowdown|contraction|layoffs)\b|recess[ãa]o/i, peso: 0.7, f: { usd: -0.4, risco: -0.7, refugio: 0.7 }, tema: 'Risco de recessão' },
  { re: /\b(war|missile|attack|invasion|conflict|sanctions|geopolitic)\w*/i, peso: 0.75, f: { refugio: 1, risco: -0.6 }, tema: 'Tensão geopolítica' },
  { re: /\b(tariffs?|trade war|import duties)\b|tarifa/i, peso: 0.7, f: { risco: -0.6, refugio: 0.5 }, tema: 'Tarifas / guerra comercial' },
  { re: /\b(gold|bullion|xau)\b|ouro/i, peso: 0.6, f: {}, tema: 'Ouro' },
  { re: /\bcentral banks? (buy|buying|purchases?) gold|gold (etf )?inflows?/i, peso: 0.7, f: { refugio: 0.8 }, tema: 'Compra de ouro por bancos centrais / ETFs' },
  { re: /\b(ecb|lagarde|eurozone|euro area)\b|bce/i, peso: 0.75, f: {}, tema: 'BCE / zona do euro' },
  { id: 'bceDuro', re: /\becb (hike|raises)|lagarde.*hawkish/i, peso: 0.8, f: { eur: 1 }, tema: 'BCE duro' },
  { id: 'bceBrando', re: /\becb (cut|lowers)|lagarde.*dovish/i, peso: 0.8, f: { eur: -1 }, tema: 'BCE brando' },
  { re: /\b(copom|selic|banco central do brasil|bcb|haddad|lula)\b|fiscal brasil/i, peso: 0.75, f: {}, tema: 'Brasil: juros e fiscal' },
  { re: /selic (sobe|alta)|copom (eleva|sobe)/i, peso: 0.8, f: { brl: 0.8 }, tema: 'Selic mais alta (atrai capital)' },
  { re: /risco fiscal|d[ée]ficit|gastos p[úu]blicos/i, peso: 0.7, f: { brl: -0.8 }, tema: 'Risco fiscal no Brasil' },
  { re: /\b(bitcoin|btc|crypto|ethereum)\b|cripto/i, peso: 0.6, f: {}, tema: 'Cripto' },
  { re: /\b(etf (inflows?|approval)|spot etf)\b/i, peso: 0.75, f: { cripto: 0.9 }, tema: 'Fluxo de ETF de cripto' },
  { re: /\b(etf outflows?|hack|exploit|exchange (collapse|insolven))/i, peso: 0.75, f: { cripto: -0.9 }, tema: 'Saída de ETF / hack / quebra' },
  { re: /\b(sec|regulat\w+|ban)\b.*(crypto|bitcoin)|(crypto|bitcoin).*\b(sec|regulat\w+|ban)\b/i, peso: 0.7, f: { cripto: -0.4 }, tema: 'Regulação de cripto' },
  { re: /\b(nvidia|apple|microsoft|alphabet|amazon|meta|tesla|nasdaq|ai chips?|semiconductor)\b/i, peso: 0.6, f: {}, tema: 'Big techs / Nasdaq' },
  { re: /\b(beats? (estimates|expectations)|record revenue|strong guidance)\b/i, peso: 0.6, f: { tech: 0.8, risco: 0.3 }, tema: 'Resultado acima do esperado' },
  { re: /\b(miss(es|ed)? (estimates|expectations)|weak guidance|cuts? guidance)\b/i, peso: 0.6, f: { tech: -0.8, risco: -0.3 }, tema: 'Resultado abaixo do esperado' },
  { re: /\b(dollar (rises|strengthens|rallies|gains)|dxy (up|rises))\b/i, peso: 0.6, f: { usd: 0.8 }, tema: 'Dólar se fortalecendo' },
  { re: /\b(dollar (falls|weakens|slides|drops)|dxy (down|falls))\b/i, peso: 0.6, f: { usd: -0.8 }, tema: 'Dólar se enfraquecendo' },
  { re: /\b(treasury yields? (rise|jump|climb)|yields? (rise|jump|climb))\b/i, peso: 0.65, f: { usd: 0.6, risco: -0.4 }, tema: 'Juros longos dos EUA subindo' },
  { re: /\b(treasury yields? (fall|drop|slide)|yields? (fall|drop|slide))\b/i, peso: 0.65, f: { usd: -0.6, risco: 0.4 }, tema: 'Juros longos dos EUA caindo' },
];

// Exposição de cada ativo aos fatores (sinal positivo = fator sobe, ativo sobe)
const EXPOSURE = {
  'XAU/USD': { usd: -0.7, refugio: 1, risco: -0.2 },
  'EUR/USD': { usd: -1, eur: 1, risco: 0.1 },
  NDX: { risco: 1, tech: 1, usd: -0.3 },
  'BTC/USD': { risco: 0.8, cripto: 1, usd: -0.3 },
  'USD/BRL': { usd: 0.7, brl: -1, risco: -0.5 },
};

// Palavras que tornam a notícia relevante para cada ativo
const RELEVANCE = {
  'XAU/USD': /gold|bullion|xau|ouro|fed|fomc|inflation|cpi|dollar|yields?|war|geopolit|safe.haven|payrolls?|tariff/i,
  'EUR/USD': /euro|eur\b|ecb|lagarde|eurozone|dollar|fed|fomc|cpi|payrolls?|germany|bce/i,
  NDX: /nasdaq|tech|nvidia|apple|microsoft|alphabet|amazon|meta|tesla|earnings|fed|fomc|cpi|yields?|ai\b|semiconductor|tariff/i,
  'BTC/USD': /bitcoin|btc|crypto|cripto|etf|sec\b|ethereum|stablecoin|fed|fomc|liquidity/i,
  'USD/BRL': /brazil|brasil|real\b|brl|copom|selic|haddad|lula|fiscal|dollar|fed|fomc|commodit/i,
};

export const SOURCE_WEIGHT = {
  reuters: 1,
  bloomberg: 1,
  'wall street journal': 0.95,
  wsj: 0.95,
  'financial times': 0.95,
  cnbc: 0.85,
  'marketwatch': 0.8,
  'yahoo': 0.7,
  'coindesk': 0.8,
  'the block': 0.75,
  'valor': 0.85,
  'infomoney': 0.75,
  'kitco': 0.8,
  'fxstreet': 0.7,
};

function sourceWeight(src = '') {
  const s = src.toLowerCase();
  for (const [k, w] of Object.entries(SOURCE_WEIGHT)) if (s.includes(k)) return w;
  return 0.6;
}

export function scoreNews(item, symbol, now = Date.now()) {
  const text = `${item.titulo} ${item.resumo || ''}`;
  const relevant = RELEVANCE[symbol]?.test(text);
  const matched = RULES.filter((r) => r.re.test(text));
  const ids = new Set(matched.map((r) => r.id).filter(Boolean));
  const hits = matched.filter((r) => !r.anuladoPor || !r.anuladoPor.some((x) => ids.has(x)));
  const factors = {};
  let importancia = 0;
  for (const h of hits) {
    importancia = Math.max(importancia, h.peso);
    for (const [k, v] of Object.entries(h.f)) factors[k] = (factors[k] || 0) + v;
  }
  const exp = EXPOSURE[symbol] || {};
  let direcao = 0;
  for (const [k, v] of Object.entries(factors)) direcao += (exp[k] || 0) * v;
  // sentimento vindo do provedor (Alpha Vantage) entra como ajuste
  if (typeof item.sentimento === 'number') direcao += item.sentimento * 0.5;

  const idadeH = Math.max(0, (now - item.t) / 3600000);
  const recencia = Math.max(0.25, Math.exp(-idadeH / 72));
  const impacto = Math.round(100 * Math.min(1, (importancia || 0.25) * (relevant ? 1 : 0.4) * sourceWeight(item.fonte) * (0.6 + 0.4 * recencia) * (1 + Math.min(hits.length, 4) * 0.08)));
  const dir = direcao > 0.15 ? 'alta' : direcao < -0.15 ? 'baixa' : 'neutro';
  const nivel = impacto >= 65 ? 'Alto' : impacto >= 40 ? 'Médio' : 'Baixo';
  const temas = [...new Set(hits.map((h) => h.tema))];
  const porque = temas.length
    ? `Temas: ${temas.join(', ')}. ${dir === 'neutro' ? 'Direção para o ativo não está clara pelo texto.' : `Pressão de ${dir} para ${symbol} pelos fatores ${Object.keys(factors).join(', ')}.`}`
    : 'Sem tema macro forte identificado no texto.';
  return { ...item, impacto, nivel, direcao: dir, forcaDirecao: Number(direcao.toFixed(2)), temas, porque, relevante: Boolean(relevant) };
}

export function consolidate(scoredByHorizon) {
  const out = {};
  let total = 0;
  let peso = 0;
  const pesos = { aovivo: 1, '7d': 0.8, '1m': 0.6, '6m': 0.4, '1a': 0.3 };
  for (const [h, items] of Object.entries(scoredByHorizon)) {
    const s = items.reduce((acc, n) => acc + (n.direcao === 'alta' ? 1 : n.direcao === 'baixa' ? -1 : 0) * n.impacto, 0);
    const w = items.reduce((acc, n) => acc + n.impacto, 0) || 1;
    out[h] = Number((s / w).toFixed(2));
    total += out[h] * (pesos[h] || 0.5);
    peso += pesos[h] || 0.5;
  }
  const geral = peso ? total / peso : 0;
  return { porHorizonte: out, geral: Number(geral.toFixed(2)), leitura: geral > 0.15 ? 'Noticiário pressiona para ALTA' : geral < -0.15 ? 'Noticiário pressiona para BAIXA' : 'Noticiário misto / sem direção' };
}
