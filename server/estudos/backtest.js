// Backtest das regras de estudo sobre o histórico de velas.
// Método simples e explícito (é para comparar regras entre si, não para prometer resultado):
// - a cada vela fechada, o motor refaz a leitura e cada regra é avaliada com as mesmas condições do site;
// - regra de confluência para alta = compra; para baixa = venda; entrada no fechamento da vela do sinal;
// - stop de 1 ATR e alvo de `rAlvo` ATR; se stop e alvo cabem na mesma vela, conta o stop (conservador);
// - sem resolução em `horizonte` velas, sai no fechamento da última (resultado em R proporcional);
// - regra de filtro: simula a operação que ela bloquearia; "acerto" = o filtro evitou uma perda;
// - enquanto um sinal da regra está aberto, novos sinais dela são ignorados (não conta o mesmo movimento várias vezes);
// - sem custos, spread nem slippage. Passado não garante futuro.
import { analyze } from '../engine/analysis.js';
import { contexto, avalia } from '../engine/regras.js';

export const PADRAO = { horizonte: 30, rAlvo: 2, minVelas: 120 };

export function simularTrade(candles, i, lado, atr, { horizonte = PADRAO.horizonte, rAlvo = PADRAO.rAlvo } = {}) {
  const d = lado === 'compra' ? 1 : -1;
  const entrada = candles[i].c;
  const stop = entrada - d * atr;
  const alvo = entrada + d * rAlvo * atr;
  const fim = Math.min(candles.length - 1, i + horizonte);
  for (let j = i + 1; j <= fim; j++) {
    const c = candles[j];
    const bateuStop = d > 0 ? c.l <= stop : c.h >= stop;
    const bateuAlvo = d > 0 ? c.h >= alvo : c.l <= alvo;
    if (bateuStop) return { r: -1, saida: j, motivo: 'stop' };
    if (bateuAlvo) return { r: rAlvo, saida: j, motivo: 'alvo' };
  }
  if (fim <= i) return null;
  const r = ((candles[fim].c - entrada) * d) / atr;
  return { r: Number(Math.max(-1, Math.min(rAlvo, r)).toFixed(2)), saida: fim, motivo: 'tempo' };
}

// Rebaixamento máximo da curva de R acumulado (em R)
export function rebaixamento(rs) {
  let pico = 0;
  let acc = 0;
  let max = 0;
  for (const r of rs) {
    acc += r;
    pico = Math.max(pico, acc);
    max = Math.max(max, pico - acc);
  }
  return Number(max.toFixed(2));
}

export function resumo(rs, { filtro = false } = {}) {
  const n = rs.length;
  if (!n) return { sinais: 0, acertos: 0, taxa: null, expectativa: null, totalR: 0, rebaixamento: 0 };
  // no filtro o "acerto" é a operação bloqueada ter dado prejuízo
  const acertos = rs.filter((r) => (filtro ? r < 0 : r > 0)).length;
  const total = rs.reduce((s, r) => s + r, 0);
  return {
    sinais: n,
    acertos,
    taxa: acertos / n,
    expectativa: Number((total / n).toFixed(2)),
    totalR: Number(total.toFixed(2)),
    rebaixamento: rebaixamento(rs),
  };
}

export function backtestRegras(
  candles,
  biblioteca,
  {
    assetClass = 'fx',
    decimals = 2,
    horizonte = PADRAO.horizonte,
    rAlvo = PADRAO.rAlvo,
    minVelas = PADRAO.minVelas,
    amostraMinima = 30,
  } = {},
) {
  const regras = (biblioteca?.regras || []).filter((r) => r.status !== 'descartada');
  const por = Object.fromEntries(regras.map((r) => [r.id, { rs: [], ocupadoAte: -1, operacoes: [] }]));
  const inicio = Math.max(60, minVelas);
  for (let i = inicio; i < candles.length - 1; i++) {
    const fechadas = candles.slice(0, i + 1);
    const a = analyze(fechadas, { decimals, assetClass });
    if (!a.pronto || !a.atr) continue;
    const ctx = contexto(a, { candles: fechadas, assetClass, date: new Date(fechadas.at(-1).t * 1000) });
    for (const r of regras) {
      const st = por[r.id];
      if (i <= st.ocupadoAte) continue;
      let ok = false;
      try {
        ok = avalia(r.condicao, ctx);
      } catch {
        ok = false;
      }
      if (!ok) continue;
      const filtro = r.efeito?.tipo !== 'confluencia';
      const lados = filtro
        ? r.efeito?.bloqueia === 'todos'
          ? ['compra', 'venda']
          : [r.efeito?.bloqueia]
        : [r.efeito?.direcao === 'baixa' ? 'venda' : 'compra'];
      for (const lado of lados.filter((l) => l === 'compra' || l === 'venda')) {
        const t = simularTrade(candles, i, lado, a.atr, { horizonte, rAlvo });
        if (!t) continue;
        st.rs.push(t.r);
        st.ocupadoAte = Math.max(st.ocupadoAte, t.saida);
        if (st.operacoes.length < 20) st.operacoes.push({ t: candles[i].t, lado, r: t.r, motivo: t.motivo });
      }
    }
  }
  const linhas = regras.map((r) => {
    const filtro = r.efeito?.tipo !== 'confluencia';
    const s = resumo(por[r.id].rs, { filtro });
    return {
      id: r.id,
      descricao: r.descricao,
      status: r.status,
      efeito: filtro ? `filtra ${r.efeito?.bloqueia}` : `confluência para ${r.efeito?.direcao}`,
      filtro,
      ...s,
      amostraPequena: s.sinais < amostraMinima,
      operacoes: por[r.id].operacoes,
    };
  });
  return {
    velas: candles.length,
    de: candles[inicio]?.t ?? null,
    ate: candles.at(-1)?.t ?? null,
    metodo: { horizonte, rAlvo, stopAtr: 1, custos: false },
    regras: linhas.sort((x, y) => (y.sinais ? 1 : 0) - (x.sinais ? 1 : 0) || (y.expectativa ?? -9) - (x.expectativa ?? -9)),
    aviso:
      'Resultado passado não garante resultado futuro. Backtest simples, sem custos, spread nem slippage, sobre as velas disponíveis da fonte.',
  };
}
