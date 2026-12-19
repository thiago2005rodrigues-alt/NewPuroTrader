// Dimensionamento de posição por risco fixo (adaptado da ideia do skill position-sizer do tradermonty
// para CFD/forex/cripto). Valores de contrato variam por corretora: confira a especificação na sua plataforma.

// valorPorPontoPorLote = quanto 1 unidade de preço vale em USD para 1 lote padrão
export const CONTRACTS = {
  'XAU/USD': { lote: '100 oz', valorPorPontoPorLote: 100, loteMin: 0.01, passo: 0.01 },
  'EUR/USD': { lote: '100.000 EUR', valorPorPontoPorLote: 100000, loteMin: 0.01, passo: 0.01 },
  'BTC/USD': { lote: '1 BTC', valorPorPontoPorLote: 1, loteMin: 0.01, passo: 0.01 },
  NDX: { lote: '1 contrato CFD (US100, US$1/ponto)', valorPorPontoPorLote: 1, loteMin: 0.1, passo: 0.1 },
  'USD/BRL': { lote: '100.000 USD (P&L em BRL)', valorPorPontoPorLote: 100000, loteMin: 0.01, passo: 0.01, moedaPnL: 'BRL' },
};

export function positionSize({ symbol, saldo, riscoPct, entrada, stop, alvo }) {
  const spec = CONTRACTS[symbol];
  if (!spec) throw new Error(`Sem especificação de contrato para ${symbol}`);
  if (!(saldo > 0) || !(riscoPct > 0) || !(entrada > 0) || !(stop > 0)) throw new Error('Informe saldo, risco %, entrada e stop válidos.');
  if (riscoPct > 5) throw new Error('Risco acima de 5% por operação foi bloqueado. Use 0,5% a 2%.');
  const distancia = Math.abs(entrada - stop);
  if (distancia === 0) throw new Error('Entrada e stop não podem ser iguais.');
  const riscoValor = (saldo * riscoPct) / 100;
  const perdaPorLote = distancia * spec.valorPorPontoPorLote;
  let lotes = riscoValor / perdaPorLote;
  lotes = Math.floor(lotes / spec.passo) * spec.passo;
  const abaixoDoMinimo = lotes < spec.loteMin;
  const riscoReal = lotes * perdaPorLote;
  const rr = alvo ? Math.abs(alvo - entrada) / distancia : null;
  return {
    symbol,
    lote: spec.lote,
    lotes: Number(lotes.toFixed(2)),
    abaixoDoMinimo,
    riscoValor: Number(riscoValor.toFixed(2)),
    riscoReal: Number(riscoReal.toFixed(2)),
    distanciaStop: distancia,
    rr: rr ? Number(rr.toFixed(2)) : null,
    ganhoPotencial: alvo ? Number((lotes * Math.abs(alvo - entrada) * spec.valorPorPontoPorLote).toFixed(2)) : null,
    moeda: spec.moedaPnL || 'USD',
    aviso: abaixoDoMinimo
      ? `O stop está largo demais para esse risco: o lote mínimo (${String(spec.loteMin).replace('.', ',')}) arriscaria ${new Intl.NumberFormat('pt-BR', { style: 'currency', currency: spec.moedaPnL || 'USD' }).format(spec.loteMin * perdaPorLote)}. Aproxime o stop ou não opere.`
      : null,
  };
}
