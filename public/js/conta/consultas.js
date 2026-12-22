// Consultas só de leitura que as outras telas fazem à conta demo.
import { stats } from './cerebro.js';
import { openResult, resultadoDoDia } from './demo.js';
import { conta, dados, precoAtual, app, moduloLigado, money, hojeInicioMs } from './estado.js';

// ---------- Mesa: boleta e ações direto no gráfico ----------
export function mesaDados() {
  const acc = conta();
  return {
    acc,
    moeda: acc.moeda,
    posicoes: acc.posicoes,
    ordens: acc.ordens,
    historico: acc.historico,
    botLog: dados.bot.log,
    pareceres: dados.brain.pareceres || [],
    precoAtual: precoAtual,
  };
}

export function resultadoPos(p) {
  const px = precoAtual(p.symbol);
  return px == null ? null : openResult(p, px);
}

export const pareceres = () => dados.brain?.pareceres || [];

// Resumo para os balões ⓘ
export function resumoModulos() {
  if (!dados.demo) return {};
  const acc = conta();
  const sym = app.state.symbol;
  return {
    conta: {
      ligada: moduloLigado('conta'),
      saldo: money(acc.saldo, acc.moeda),
      abertas: acc.posicoes.length,
      dia: money(resultadoDoDia(acc, hojeInicioMs()), acc.moeda),
    },
    projecoes: {
      ligado: moduloLigado('projecoes'),
      abertas: acc.posicoes.filter((p) => p.symbol === sym).length + acc.ordens.filter((o) => o.symbol === sym).length,
    },
    bot: { ligado: moduloLigado('bot'), ultimo: dados.bot.log[0]?.texto || null },
    cerebro: (() => {
      const s = stats(dados.brain);
      return { total: s.total, taxa: s.taxa };
    })(),
  };
}

// operações fechadas de todas as contas (para o diário)
export function allTrades() {
  if (!dados.demo) return [];
  return Object.values(dados.demo.contas).flatMap((acc) => acc.historico.map((h) => ({ ...h, moeda: acc.moeda })));
}
