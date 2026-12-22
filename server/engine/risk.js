// Dimensionamento de posição por risco fixo (adaptado da ideia do skill position-sizer do tradermonty
// para CFD, forex, B3 e cripto). As especificações de contrato ficam em server/platforms.js.
// Valores de contrato variam por corretora: confira a especificação na sua plataforma.
import { getContract, getPlatform, DEFAULT_PLATFORM } from '../platforms.js';

const money = (v, moeda) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: moeda }).format(v);
const qty = (v) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 5 }).format(v);

export function positionSize({ platform = DEFAULT_PLATFORM, symbol, saldo, riscoPct, entrada, stop, alvo }) {
  const plat = getPlatform(platform);
  if (!plat) throw new Error(`Plataforma desconhecida: ${platform}`);
  if (!plat.ativos.includes(symbol)) throw new Error(`${symbol} não faz parte da plataforma ${plat.nome}.`);
  const spec = getContract(platform, symbol);
  if (!spec)
    throw new Error(`${symbol} é um índice e não é negociado diretamente. Use WIN (mini índice) ou BOVA11 (ETF) para calcular posição.`);
  if (!(saldo > 0) || !(riscoPct > 0) || !(entrada > 0) || !(stop > 0)) throw new Error('Informe saldo, risco %, entrada e stop válidos.');
  if (riscoPct > 5) throw new Error('Risco acima de 5% por operação foi bloqueado. Use 0,5% a 2%.');
  const distancia = Math.abs(entrada - stop);
  if (distancia === 0) throw new Error('Entrada e stop não podem ser iguais.');

  const moeda = spec.moedaPnL || plat.moeda;
  const riscoValor = (saldo * riscoPct) / 100;
  const perdaPorLote = distancia * spec.valorPorPontoPorLote;
  // arredonda para baixo no passo do contrato (evita erro de ponto flutuante com uma margem pequena)
  const passos = Math.floor(riscoValor / perdaPorLote / spec.passo + 1e-9);
  const lotes = Number((passos * spec.passo).toFixed(8));
  const abaixoDoMinimo = lotes < spec.loteMin;
  const riscoReal = lotes * perdaPorLote;
  const rr = alvo ? Math.abs(alvo - entrada) / distancia : null;

  const out = {
    platform,
    symbol,
    lote: spec.lote,
    unidade: spec.unidade,
    lotes,
    abaixoDoMinimo,
    riscoValor: Number(riscoValor.toFixed(2)),
    riscoReal: Number(riscoReal.toFixed(2)),
    distanciaStop: distancia,
    rr: rr ? Number(rr.toFixed(2)) : null,
    ganhoPotencial: alvo ? Number((lotes * Math.abs(alvo - entrada) * spec.valorPorPontoPorLote).toFixed(2)) : null,
    moeda,
    moedaConta: plat.moeda,
    aviso: abaixoDoMinimo
      ? `O stop está largo demais para esse risco: o mínimo (${qty(spec.loteMin)} ${spec.unidade}) arriscaria ${money(spec.loteMin * perdaPorLote, moeda)}. Aproxime o stop ou não opere.`
      : null,
  };
  // ações: separa lote padrão (100) e fracionário
  if (spec.lotePadrao && lotes > 0) {
    out.lotesPadrao = Math.floor(lotes / spec.lotePadrao);
    out.fracionario = lotes % spec.lotePadrao;
  }
  return out;
}
