// Abre operações na conta demo a partir de um cenário ou da "Minha análise".
// Tudo é simulação: nenhuma ordem vai para corretora.
import { contextoBot } from '../comum/explica.js';
import { LADO } from '../comum/util.js';
import { contextOf, trackParecer } from './cerebro.js';
import { sizeByRisk, openPosition, placeOrder } from './demo.js';
import { updateChart } from './desenho.js';
import { app, moduloLigado, conta, save, qty, fmtPx, dados } from './estado.js';
import { renderAll } from './telas/index.js';

export function ctxAgora(lado = null, parecer = null) {
  const st = app.state;
  const sessoes = (st.snap?.status?.mercado?.sessions || []).filter((s) => s.ativa).map((s) => s.id);
  const c = contextOf(st.snap.analysis, { symbol: st.symbol, tf: st.tf, sessoes });
  if (lado) c.seguiuBot = contextoBot(st.snap.analysis, lado, { parecer }).seguiu;
  return c;
}

// ---------- operar ----------
export function contratoDe(symbol, plat = app.state.platform) {
  return app.platform(plat)?.ativos.find((a) => a.symbol === symbol)?.contrato || null;
}

export function operarCenario(c, { origem = 'manual', riscoPct } = {}) {
  const st = app.state;
  if (!moduloLigado('conta')) throw new Error('Ligue a Conta demo para operar os cenários.');
  if (st.snap?.status?.simulado) throw new Error('Os dados estão simulados: a conta demo só opera com cotação real.');
  if (!c || c.entrada == null || c.stop == null) throw new Error('Este cenário não tem entrada e stop.');
  if (c.bloqueado) throw new Error(c.bloqueado.texto);
  const acc = conta();
  const contrato = contratoDe(st.symbol);
  const risco = riscoPct ?? (Number(document.querySelector('#riskForm [name=riscoPct]')?.value) || 1);
  const lotes = sizeByRisk({ saldo: acc.saldo, riscoPct: risco, entrada: c.entrada, stop: c.stop, contrato });
  const lastT = st.snap.candles.at(-2)?.t;
  const preco = st.snap.candles.at(-1).c;
  const projecao = {
    riscoPct: risco,
    saldo: acc.saldo,
    entrada: c.entrada,
    stop: c.stop,
    alvo: c.alvo,
    t: lastT,
    tf: st.tf,
    vies: st.snap.analysis.confluencia.vies,
    cenario: c.titulo,
    regras: (st.snap.analysis.regras?.disparadas || []).filter((r) => r.status === 'ativa').map((r) => r.id),
    contexto: ctxAgora(c.lado),
    bot: contextoBot(st.snap.analysis, c.lado),
  };
  const d = c.lado === 'compra' ? 1 : -1;
  let item;
  // preço já na entrada ou além dela a favor: entra a mercado; senão deixa ordem limitada na entrada (12 velas)
  if ((preco - c.entrada) * d <= 0)
    item = openPosition(acc, {
      symbol: st.symbol,
      lado: c.lado,
      lotes,
      preco,
      stop: c.stop,
      alvo: c.alvo,
      t: Math.floor(Date.now() / 1000),
      contrato,
      origem,
      projecao,
      tf: st.tf,
    });
  else
    item = placeOrder(acc, {
      symbol: st.symbol,
      lado: c.lado,
      tipo: 'limite',
      preco: c.entrada,
      lotes,
      stop: c.stop,
      alvo: c.alvo,
      t: lastT,
      contrato,
      origem,
      projecao,
      tf: st.tf,
      validadeVelas: 12,
    });
  save('demo');
  app.addMsg(
    `Conta demo: ${item.id.startsWith('p') ? 'posição aberta' : 'ordem limitada criada'} (${LADO[c.lado].toLowerCase()} ${qty(lotes)} ${contrato.unidade} de ${st.symbol}, stop ${fmtPx(st.symbol, c.stop)}${c.alvo ? `, alvo ${fmtPx(st.symbol, c.alvo)}` : ''}).`,
    'ia',
    Date.now(),
    origem !== 'bot',
  );
  updateChart();
  renderAll();
  return item;
}

// ---------- Minha análise ----------
// Guarda o parecer no cérebro (o desfecho entra na estatística por veredito)
export function registrarParecer(parecer) {
  if (!dados.brain || !app.state.snap?.candles?.length) return null;
  if (app.state.snap.status?.simulado) return null; // dado simulado não conta resultado
  const t = app.state.snap.candles.at(-2)?.t;
  const item = trackParecer(dados.brain, { parecer, contexto: ctxAgora(), t });
  if (item) save('cerebro');
  return item;
}

export function testarPlano(plano) {
  return operarCenario({ ...plano, titulo: 'Minha análise', favorecido: false }, { origem: 'minha-analise' });
}
