// Acompanha o mercado: a cada vela ou preço novo, executa ordens, confere stop e alvo e registra o desfecho.
import { LADO } from '../comum/util.js';
import { advanceVirtual, record, trackScenario } from './cerebro.js';
import { processCandles, processLive } from './demo.js';
import { updateChart } from './desenho.js';
import { dados, app, moduloLigado, save, money } from './estado.js';
import { ctxAgora } from './operar.js';
import { runBot } from './robo.js';
import { renderConta } from './telas/conta.js';
import { renderAll } from './telas/index.js';
import { renderProjecoes } from './telas/projecoes.js';
import { renderMini } from './telas/resumo.js';

// todos os ativos com posição, ordem ou projeção virtual, em todas as plataformas
function pendentes() {
  const set = new Map();
  for (const [plat, acc] of Object.entries(dados.demo.contas))
    for (const x of [...acc.posicoes, ...acc.ordens])
      set.set(x.symbol, { plat, min: Math.min(set.get(x.symbol)?.min ?? Infinity, x.ultimaVela) });
  for (const v of dados.brain.virtuais)
    set.set(v.contexto.symbol, { plat: null, min: Math.min(set.get(v.contexto.symbol)?.min ?? Infinity, v.ultimaVela), tf: v.contexto.tf });
  return set;
}

async function fetchCandles(symbol, tf) {
  const r = await fetch(`/api/snapshot?symbol=${encodeURIComponent(symbol)}&tf=${tf}`);
  if (!r.ok) return null;
  const s = await r.json();
  if (s.status?.simulado) return null; // dado simulado não fecha operação nem conta como resultado
  return s.candles.slice(0, -1);
}

export async function catchUp() {
  for (const [symbol, info] of pendentes()) {
    if (symbol === app.state.symbol) continue;
    const gap = Date.now() / 1000 - info.min;
    const tf = gap < 35 * 3600 ? 'M5' : gap < 18 * 86400 ? 'H1' : 'D1';
    const candles = await fetchCandles(symbol, tf).catch(() => null);
    if (candles) applyCandles(symbol, candles, tf);
  }
}

export async function backgroundCheck() {
  if (!app.state.power) return;
  for (const [symbol] of pendentes()) {
    if (symbol === app.state.symbol) continue;
    const candles = await fetchCandles(symbol, 'M5').catch(() => null);
    if (candles) applyCandles(symbol, candles, 'M5');
  }
}

// ---------- processamento ----------
function applyCandles(symbol, candles, tf) {
  let mudou = false;
  for (const [plat, acc] of Object.entries(dados.demo.contas)) {
    if (!acc.posicoes.some((p) => p.symbol === symbol) && !acc.ordens.some((o) => o.symbol === symbol)) continue;
    const ev = processCandles(acc, symbol, candles);
    if (ev.length) mudou = true;
    handleEvents(ev, acc, plat);
  }
  if (moduloLigado('cerebro')) {
    const fechados = advanceVirtual(dados.brain, symbol, tf, candles);
    for (const v of fechados) reportOutcome(v.contexto.regras, v.fim.resultado, 'rastreado', symbol, tf, v.fim.t);
    if (fechados.length) save('cerebro');
  }
  if (mudou) save('demo');
}

export function handleEvents(ev, acc, plat) {
  for (const e of ev) {
    if (e.tipo === 'executada') {
      app.addMsg(`Conta demo: ordem executada em ${acc.posicoes.find((p) => p.id === e.posicao)?.symbol}.`, 'ia');
      app.toast?.('Ordem executada na conta demo.', 'info');
    }
    if (e.tipo === 'fechada') {
      const res = e.resultado > 0 ? 'acerto' : 'erro';
      app.addMsg(
        `Conta demo: ${LADO[e.lado].toLowerCase()} em ${e.symbol} ${e.desfecho} (${money(e.resultado, acc.moeda)}${e.r != null ? `, ${String(e.r).replace('.', ',')} R` : ''}).`,
        'ia',
      );
      if (moduloLigado('cerebro') && e.projecao?.contexto && e.motivo !== 'manual') {
        record(dados.brain, {
          contexto: e.projecao.contexto,
          resultado: res,
          r: e.r,
          origem: 'demo',
          t: e.fechada,
          cenario: e.projecao.cenario,
        });
        save('cerebro');
      }
      if (e.motivo !== 'manual')
        reportOutcome(e.projecao?.regras || [], res, 'demo', e.symbol, e.tf, e.fechada, {
          plataforma: plat,
          tVela: e.projecao?.t,
          seguiuBot: e.projecao?.bot?.seguiu,
          lado: e.lado,
          r: e.r,
        });
      app.toast?.(`${LADO[e.lado]} ${e.symbol}: ${e.desfecho} (${money(e.resultado, acc.moeda)})`, e.resultado >= 0 ? 'up' : 'down');
    }
    if (e.tipo === 'recusada') app.addMsg(`Conta demo: ordem recusada (${e.motivo}).`, 'ia');
  }
  if (ev.length) renderAll();
}

function reportOutcome(regras, resultado, origem, simbolo, tf, t, extra = {}) {
  if (!regras?.length) return;
  app
    .api('/api/estudos/eventos', {
      method: 'POST',
      body: { eventos: [{ tipo: 'desfecho', regras, resultado, origem, simbolo, tf, t, ...extra }] },
    })
    .catch(() => {});
}

// Chamado pelo app a cada análise nova (vela fechada) e a cada tick
export function onAnalysis() {
  if (!app || !dados.demo) return;
  const st = app.state;
  const snap = st.snap;
  if (!snap?.analysis?.pronto || snap.status?.simulado) {
    updateChart();
    return;
  }
  const closed = snap.candles.slice(0, -1);
  const lastT = closed.at(-1)?.t;
  const key = `${st.symbol}|${st.tf}|${lastT}`;
  applyCandles(st.symbol, closed, st.tf);
  if (key !== dados.lastCandleKey) {
    dados.lastCandleKey = key;
    // cérebro rastreia o cenário favorecido como projeção virtual
    if (moduloLigado('cerebro')) {
      const fav = snap.analysis.cenarios.find((c) => c.favorecido && c.lado !== 'aguardar');
      if (fav && trackScenario(dados.brain, { cenario: fav, contexto: ctxAgora(), t: lastT })) save('cerebro');
    }
    if (moduloLigado('bot') && moduloLigado('conta')) runBot();
  }
  updateChart();
  renderAll();
}

export function onTick(candle) {
  if (!app || !dados.demo) return;
  const st = app.state;
  if (!candle || st.snap?.status?.simulado) return;
  let mudou = false;
  for (const [plat, acc] of Object.entries(dados.demo.contas)) {
    const ev = processLive(acc, st.symbol, candle);
    if (ev.length) {
      mudou = true;
      handleEvents(ev, acc, plat);
    }
  }
  if (mudou) save('demo');
  updateLive(candle.c);
}

function updateLive() {
  updateChart();
  renderMini();
  if (app.state.view === 'conta') renderConta();
  if (app.state.view === 'projecoes') renderProjecoes();
}
