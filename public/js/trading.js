// Conta demo, projeções, bot e cérebro na tela. A lógica fica em demo.js, bot.js e cerebro.js (testados no Node).
// Tudo é simulação: nenhuma ordem vai para corretora.
import { createAccount, sizeByRisk, openPosition, placeOrder, cancelOrder, closePosition, partialClose, breakeven, processCandles, processLive, openResult, metrics, resultadoDoDia, toCSV, pickNewer, SALDO_PADRAO, moverNiveis, moverOrdem } from './demo.js';
import { normalizeBot, decide, BOT_PADRAO } from './bot.js';
import { createBrain, contextOf, record, trackScenario, trackParecer, advanceVirtual, stats, suggestions } from './cerebro.js';
import { rrTexto, riscoCenario, contextoBot, forcaSinal } from './explica.js';
import { METAS_PADRAO, normalizarMetas, resumoDisciplina, avisoBoleta, avaliarOperacao } from './disciplina.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const $ = (id) => document.getElementById(id);
const BRT = 'America/Sao_Paulo';
const hoje = () => new Intl.DateTimeFormat('en-CA', { timeZone: BRT }).format(new Date());
const hojeInicioMs = () => Date.parse(`${hoje()}T00:00:00-03:00`);
const agoraHHMM = () => new Intl.DateTimeFormat('pt-BR', { timeZone: BRT, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
const quando = (t) => (t ? new Intl.DateTimeFormat('pt-BR', { timeZone: BRT, day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(t * 1000)) : '—');
const pct = (x) => (x == null ? '—' : `${(x * 100).toFixed(0)}%`);
const LADO = { compra: 'Compra', venda: 'Venda' };

let C = null; // contexto vindo do app
const S = {
  demo: null, // { contas: { mt5, b3, cripto }, atualizado }
  brain: null,
  bot: null, // { cfg, log }
  lastCandleKey: null,
  lastBotMotivo: null,
  review: null, // posição do histórico em destaque no gráfico
  syncTimers: {},
  usuario: 'local',
};

// ---------- armazenamento local + servidor ----------
const lsKey = (k) => `npt-${S.usuario}-${k}`;
function loadLocal(k) {
  try {
    return JSON.parse(localStorage.getItem(lsKey(k)) || 'null');
  } catch {
    return null;
  }
}
function save(k) {
  const v = k === 'demo' ? S.demo : k === 'cerebro' ? S.brain : k === 'metas' ? S.metas : S.bot;
  v.atualizado = Date.now();
  try {
    localStorage.setItem(lsKey(k), JSON.stringify(v));
  } catch {
    // armazenamento cheio: corta o histórico mais antigo do cérebro
    if (k === 'cerebro') S.brain.registros = S.brain.registros.slice(-1000);
  }
  clearTimeout(S.syncTimers[k]);
  S.syncTimers[k] = setTimeout(() => C.api(`/api/dados/${k}`, { method: 'POST', body: { valor: v } }).catch(() => {}), 3000);
}
async function syncFromServer(k, local) {
  const r = await C.api(`/api/dados/${k}`).catch(() => null);
  return r?.ok && r.data.sincronizado ? pickNewer(local, r.data.valor) : local;
}

export async function initTrading(ctx) {
  C = ctx;
  S.usuario = ctx.usuario || 'local';
  S.demo = loadLocal('demo') || { versao: 1, contas: {}, atualizado: 0 };
  S.brain = loadLocal('cerebro') || createBrain();
  S.bot = loadLocal('bot') || { cfg: { ...BOT_PADRAO }, log: [], atualizado: 0 };
  S.metas = loadLocal('metas') || { ...METAS_PADRAO, atualizado: 0 };
  const ajustar = () => {
    S.metas = { ...normalizarMetas(S.metas || {}), atualizado: S.metas?.atualizado || 0 };
    if (!S.demo.contas) S.demo.contas = {};
    if (!S.brain.registros) S.brain = createBrain();
  };
  ajustar();
  // a cópia local já serve para desenhar; a do servidor (se for mais nova) chega em segundo plano
  Promise.all([syncFromServer('demo', S.demo), syncFromServer('cerebro', S.brain), syncFromServer('bot', S.bot), syncFromServer('metas', S.metas)]).then(([d, b, bt, m]) => {
    const mudou = d !== S.demo || b !== S.brain || bt !== S.bot || m !== S.metas;
    [S.demo, S.brain, S.bot, S.metas] = [d, b, bt, m];
    ajustar();
    if (mudou) {
      updateChart();
      renderAll();
    }
    catchUp(); // velas perdidas com a aba fechada
  });
  setInterval(backgroundCheck, 60e3);
  renderAll();
}

function conta(platId = C.state.platform) {
  if (!S.demo.contas[platId]) {
    const moeda = C.platform(platId)?.moeda || 'USD';
    S.demo.contas[platId] = createAccount({ moeda, saldoInicial: SALDO_PADRAO[moeda] });
  }
  return S.demo.contas[platId];
}
const money = (v, moeda) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: moeda }).format(Math.abs(v) < 0.005 ? 0 : v);
const fmtPx = (symbol, v) => C.fmtPrice(symbol, v);
const qty = (v) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 5 }).format(v);
const on = (k) => C.moduleOn(k);

// todos os ativos com posição, ordem ou projeção virtual, em todas as plataformas
function pendentes() {
  const set = new Map();
  for (const [plat, acc] of Object.entries(S.demo.contas)) for (const x of [...acc.posicoes, ...acc.ordens]) set.set(x.symbol, { plat, min: Math.min(set.get(x.symbol)?.min ?? Infinity, x.ultimaVela) });
  for (const v of S.brain.virtuais) set.set(v.contexto.symbol, { plat: null, min: Math.min(set.get(v.contexto.symbol)?.min ?? Infinity, v.ultimaVela), tf: v.contexto.tf });
  return set;
}

async function fetchCandles(symbol, tf) {
  const r = await fetch(`/api/snapshot?symbol=${encodeURIComponent(symbol)}&tf=${tf}`);
  if (!r.ok) return null;
  const s = await r.json();
  if (s.status?.simulado) return null; // dado simulado não fecha operação nem conta como resultado
  return s.candles.slice(0, -1);
}

async function catchUp() {
  for (const [symbol, info] of pendentes()) {
    if (symbol === C.state.symbol) continue;
    const gap = Date.now() / 1000 - info.min;
    const tf = gap < 35 * 3600 ? 'M5' : gap < 18 * 86400 ? 'H1' : 'D1';
    const candles = await fetchCandles(symbol, tf).catch(() => null);
    if (candles) applyCandles(symbol, candles, tf);
  }
}
async function backgroundCheck() {
  if (!C.state.power) return;
  for (const [symbol] of pendentes()) {
    if (symbol === C.state.symbol) continue;
    const candles = await fetchCandles(symbol, 'M5').catch(() => null);
    if (candles) applyCandles(symbol, candles, 'M5');
  }
}

// ---------- processamento ----------
function applyCandles(symbol, candles, tf) {
  let mudou = false;
  for (const [plat, acc] of Object.entries(S.demo.contas)) {
    if (!acc.posicoes.some((p) => p.symbol === symbol) && !acc.ordens.some((o) => o.symbol === symbol)) continue;
    const ev = processCandles(acc, symbol, candles);
    if (ev.length) mudou = true;
    handleEvents(ev, acc, plat);
  }
  if (on('cerebro')) {
    const fechados = advanceVirtual(S.brain, symbol, tf, candles);
    for (const v of fechados) reportOutcome(v.contexto.regras, v.fim.resultado, 'rastreado', symbol, tf, v.fim.t);
    if (fechados.length) save('cerebro');
  }
  if (mudou) save('demo');
}

function handleEvents(ev, acc, plat) {
  for (const e of ev) {
    if (e.tipo === 'executada') {
      C.addMsg(`Conta demo: ordem executada em ${acc.posicoes.find((p) => p.id === e.posicao)?.symbol}.`, 'ia');
      C.toast?.('Ordem executada na conta demo.', 'info');
    }
    if (e.tipo === 'fechada') {
      const res = e.resultado > 0 ? 'acerto' : 'erro';
      C.addMsg(`Conta demo: ${LADO[e.lado].toLowerCase()} em ${e.symbol} ${e.desfecho} (${money(e.resultado, acc.moeda)}${e.r != null ? `, ${String(e.r).replace('.', ',')} R` : ''}).`, 'ia');
      if (on('cerebro') && e.projecao?.contexto && e.motivo !== 'manual') {
        record(S.brain, { contexto: e.projecao.contexto, resultado: res, r: e.r, origem: 'demo', t: e.fechada, cenario: e.projecao.cenario });
        save('cerebro');
      }
      if (e.motivo !== 'manual') reportOutcome(e.projecao?.regras || [], res, 'demo', e.symbol, e.tf, e.fechada, { plataforma: plat, tVela: e.projecao?.t, seguiuBot: e.projecao?.bot?.seguiu, lado: e.lado, r: e.r });
      C.toast?.(`${LADO[e.lado]} ${e.symbol}: ${e.desfecho} (${money(e.resultado, acc.moeda)})`, e.resultado >= 0 ? 'up' : 'down');
    }
    if (e.tipo === 'recusada') C.addMsg(`Conta demo: ordem recusada (${e.motivo}).`, 'ia');
  }
  if (ev.length) renderAll();
}

function reportOutcome(regras, resultado, origem, simbolo, tf, t, extra = {}) {
  if (!regras?.length) return;
  C.api('/api/estudos/eventos', { method: 'POST', body: { eventos: [{ tipo: 'desfecho', regras, resultado, origem, simbolo, tf, t, ...extra }] } }).catch(() => {});
}

// Chamado pelo app a cada análise nova (vela fechada) e a cada tick
export function onAnalysis() {
  if (!C || !S.demo) return;
  const st = C.state;
  const snap = st.snap;
  if (!snap?.analysis?.pronto || snap.status?.simulado) {
    updateChart();
    return;
  }
  const closed = snap.candles.slice(0, -1);
  const lastT = closed.at(-1)?.t;
  const key = `${st.symbol}|${st.tf}|${lastT}`;
  applyCandles(st.symbol, closed, st.tf);
  if (key !== S.lastCandleKey) {
    S.lastCandleKey = key;
    // cérebro rastreia o cenário favorecido como projeção virtual
    if (on('cerebro')) {
      const fav = snap.analysis.cenarios.find((c) => c.favorecido && c.lado !== 'aguardar');
      if (fav && trackScenario(S.brain, { cenario: fav, contexto: ctxAgora(), t: lastT })) save('cerebro');
    }
    if (on('bot') && on('conta')) runBot();
  }
  updateChart();
  renderAll();
}

export function onTick(candle) {
  if (!C || !S.demo) return;
  const st = C.state;
  if (!candle || st.snap?.status?.simulado) return;
  let mudou = false;
  for (const [plat, acc] of Object.entries(S.demo.contas)) {
    const ev = processLive(acc, st.symbol, candle);
    if (ev.length) {
      mudou = true;
      handleEvents(ev, acc, plat);
    }
  }
  if (mudou) save('demo');
  updateLive(candle.c);
}

function ctxAgora(lado = null, parecer = null) {
  const st = C.state;
  const sessoes = (st.snap?.status?.mercado?.sessions || []).filter((s) => s.ativa).map((s) => s.id);
  const c = contextOf(st.snap.analysis, { symbol: st.symbol, tf: st.tf, sessoes });
  if (lado) c.seguiuBot = contextoBot(st.snap.analysis, lado, { parecer }).seguiu;
  return c;
}

// ---------- operar ----------
function contratoDe(symbol, plat = C.state.platform) {
  return C.platform(plat)?.ativos.find((a) => a.symbol === symbol)?.contrato || null;
}

export function operarCenario(c, { origem = 'manual', riscoPct } = {}) {
  const st = C.state;
  if (!on('conta')) throw new Error('Ligue a Conta demo para operar os cenários.');
  if (st.snap?.status?.simulado) throw new Error('Os dados estão simulados: a conta demo só opera com cotação real.');
  if (!c || c.entrada == null || c.stop == null) throw new Error('Este cenário não tem entrada e stop.');
  if (c.bloqueado) throw new Error(c.bloqueado.texto);
  const acc = conta();
  const contrato = contratoDe(st.symbol);
  const risco = riscoPct ?? (Number(document.querySelector('#riskForm [name=riscoPct]')?.value) || 1);
  const lotes = sizeByRisk({ saldo: acc.saldo, riscoPct: risco, entrada: c.entrada, stop: c.stop, contrato });
  const lastT = st.snap.candles.at(-2)?.t;
  const preco = st.snap.candles.at(-1).c;
  const projecao = { riscoPct: risco, saldo: acc.saldo, entrada: c.entrada, stop: c.stop, alvo: c.alvo, t: lastT, tf: st.tf, vies: st.snap.analysis.confluencia.vies, cenario: c.titulo, regras: (st.snap.analysis.regras?.disparadas || []).filter((r) => r.status === 'ativa').map((r) => r.id), contexto: ctxAgora(c.lado), bot: contextoBot(st.snap.analysis, c.lado) };
  const d = c.lado === 'compra' ? 1 : -1;
  let item;
  // preço já na entrada ou além dela a favor: entra a mercado; senão deixa ordem limitada na entrada (12 velas)
  if ((preco - c.entrada) * d <= 0) item = openPosition(acc, { symbol: st.symbol, lado: c.lado, lotes, preco, stop: c.stop, alvo: c.alvo, t: Math.floor(Date.now() / 1000), contrato, origem, projecao, tf: st.tf });
  else item = placeOrder(acc, { symbol: st.symbol, lado: c.lado, tipo: 'limite', preco: c.entrada, lotes, stop: c.stop, alvo: c.alvo, t: lastT, contrato, origem, projecao, tf: st.tf, validadeVelas: 12 });
  save('demo');
  C.addMsg(`Conta demo: ${item.id.startsWith('p') ? 'posição aberta' : 'ordem limitada criada'} (${LADO[c.lado].toLowerCase()} ${qty(lotes)} ${contrato.unidade} de ${st.symbol}, stop ${fmtPx(st.symbol, c.stop)}${c.alvo ? `, alvo ${fmtPx(st.symbol, c.alvo)}` : ''}).`, 'ia', Date.now(), origem !== 'bot');
  updateChart();
  renderAll();
  return item;
}

function runBot() {
  const st = C.state;
  const acc = conta();
  const r = decide({ analysis: st.snap.analysis, conta: acc, cfg: S.bot.cfg, symbol: st.symbol, agora: agoraHHMM(), hojeInicioMs: hojeInicioMs(), mercadoAberto: st.snap.status?.mercado?.aberto !== false });
  const log = (texto, entrou) => {
    S.bot.log.unshift({ t: Date.now(), symbol: st.symbol, tf: st.tf, texto, entrou });
    S.bot.log = S.bot.log.slice(0, 200);
    save('bot');
  };
  if (r.entrar) {
    try {
      operarCenario(r.cenario, { origem: 'bot', riscoPct: r.riscoPct });
      log(`Entrou: ${r.motivo}`, true);
    } catch (e) {
      log(`Não entrou: ${e.message}`, false);
    }
  } else if (r.motivo !== S.lastBotMotivo) log(`Não entrou: ${r.motivo}`, false);
  S.lastBotMotivo = r.motivo;
}

// ---------- gráfico ----------
function updateChart() {
  const st = C.state;
  const list = [];
  const sym = st.symbol;
  const acc = S.demo.contas[st.platform];
  const preco = st.snap?.candles?.at(-1)?.c;
  const mesa = st.view === 'mesa';
  const marks = [];
  if (on('projecoes') || mesa) {
    for (const p of acc?.posicoes.filter((x) => x.symbol === sym) || []) {
      const r = preco != null ? openResult(p, preco) : null;
      list.push({ id: p.id, tipo: 'posicao', arrastavel: mesa, lado: p.lado, entrada: p.entrada, stop: p.stop, alvo: p.alvo, t0: p.projecao.t ?? p.aberta, estado: 'ativa', pnl: r?.total ?? null, rotulo: `${LADO[p.lado]} ${qty(p.lotes)} · ${r ? `${money(r.total, acc.moeda)} · ${String(r.r ?? '—').replace('.', ',')} R` : ''}` });
      marks.push({ t: p.aberta, preco: p.entrada, tipo: 'entrada', lado: p.lado });
    }
    for (const o of acc?.ordens.filter((x) => x.symbol === sym) || []) list.push({ id: o.id, tipo: 'ordem', arrastavel: mesa, lado: o.lado, entrada: o.preco, stop: o.stop, alvo: o.alvo, t0: o.criada, estado: 'ativa', tracejada: true, rotulo: `Ordem ${o.tipo} · ${LADO[o.lado].toLowerCase()} ${qty(o.lotes)}` });
    for (const h of (acc?.historico || []).filter((x) => x.symbol === sym).slice(-20)) {
      marks.push({ t: h.aberta, preco: h.entrada, tipo: 'entrada', lado: h.lado });
      const saida = h.parciais?.at(-1)?.preco ?? h.entrada;
      marks.push({ t: h.fechada, preco: saida, tipo: 'saida', lado: h.lado, ok: h.resultado >= 0 });
    }
    for (const h of (acc?.historico || []).filter((x) => x.symbol === sym).slice(-3)) {
      list.push({ lado: h.lado, entrada: h.projecao.entrada, stop: h.stopInicial, alvo: h.alvo, t0: h.projecao.t ?? h.aberta, t1: h.fechada, estado: h.motivo, destaque: S.review === h.id, rotulo: `${h.desfecho} · ${money(h.resultado, acc.moeda)}${h.r != null ? ` · ${String(h.r).replace('.', ',')} R` : ''}` });
    }
    for (const v of S.brain.virtuais.filter((x) => !x.parecerId && x.contexto.symbol === sym && x.contexto.tf === st.tf)) list.push({ lado: v.lado, entrada: v.entrada, stop: v.stop, alvo: v.alvo, t0: v.criado, estado: 'virtual', tracejada: true, rotulo: `Rastreado pelo cérebro${v.ativa ? ' · em andamento' : ' · aguardando entrada'}` });
    const fav = st.snap?.analysis?.cenarios?.find((c) => c.favorecido && c.entrada != null && !c.bloqueado);
    if (fav && !list.some((x) => x.estado === 'virtual')) list.push({ lado: fav.lado, entrada: fav.entrada, stop: fav.stop, alvo: fav.alvo, t0: st.snap.candles.at(-2)?.t, estado: 'virtual', tracejada: true, rotulo: `Cenário favorecido · ${fav.titulo}` });
  }
  C.chart.marks = marks;
  C.chart.setProjections(list);
  C.onTrading?.();
}

function updateLive() {
  updateChart();
  renderMini();
  if (C.state.view === 'conta') renderConta();
  if (C.state.view === 'projecoes') renderProjecoes();
}

// ---------- telas ----------
export function renderAll() {
  if (!C || !S.demo) return;
  renderMini();
  const v = C.state.view;
  if (v === 'conta') renderConta();
  if (v === 'projecoes') renderProjecoes();
  if (v === 'bot') renderBot();
  if (v === 'cerebro') renderCerebro();
  if (v === 'diario' || v === 'conta') renderMetas();
}

function precoAtual(symbol) {
  return symbol === C.state.symbol ? C.state.snap?.candles?.at(-1)?.c : null;
}

function renderMini() {
  const acc = conta();
  const dia = resultadoDoDia(acc, hojeInicioMs());
  document.querySelectorAll('[data-conta="saldo"]').forEach((el) => (el.textContent = money(acc.saldo, acc.moeda)));
  document.querySelectorAll('[data-conta="dia"]').forEach((el) => ((el.textContent = money(dia, acc.moeda)), (el.className = `num ${dia > 0 ? 'up' : dia < 0 ? 'down' : ''}`)));
  document.querySelectorAll('[data-conta="abertas"]').forEach((el) => (el.textContent = String(acc.posicoes.length)));
  const mini = $('contaMini');
  if (mini) mini.innerHTML = acc.posicoes.length ? acc.posicoes.map((p) => { const px = precoAtual(p.symbol); const r = px != null ? openResult(p, px) : null; return `<div>${LADO[p.lado]} ${esc(p.symbol)} ${r ? `<b class="${r.total >= 0 ? 'up' : 'down'}">${money(r.total, acc.moeda)}</b>` : ''}</div>`; }).join('') : '<span class="muted">Sem posições abertas.</span>';
}

function curvaSvg(acc) {
  const pts = acc.curva.map((c) => c.saldo);
  if (pts.length < 2) return '<p class="muted">A curva aparece depois da primeira operação fechada.</p>';
  const w = 560;
  const h = 120;
  const mn = Math.min(...pts);
  const mx = Math.max(...pts);
  const y = (v) => (mx === mn ? h / 2 : h - ((v - mn) / (mx - mn)) * (h - 10) - 5);
  const d = pts.map((v, i) => `${i ? 'L' : 'M'}${((i / (pts.length - 1)) * w).toFixed(1)},${y(v).toFixed(1)}`).join('');
  return `<svg class="curva" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="Curva de capital de ${money(pts[0], acc.moeda)} para ${money(pts.at(-1), acc.moeda)}"><line x1="0" x2="${w}" y1="${y(acc.saldoInicial)}" y2="${y(acc.saldoInicial)}" stroke="#24505b" stroke-dasharray="3 4"/><path d="${d}" fill="none" stroke="${pts.at(-1) >= acc.saldoInicial ? '#3ccf91' : '#f0727a'}" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
}

function renderConta() {
  const el = $('contaView');
  if (!el) return;
  const st = C.state;
  const acc = conta();
  const m = metrics(acc);
  const contrato = contratoDe(st.symbol);
  const desligada = !on('conta');
  const linhaPos = (p) => {
    const px = precoAtual(p.symbol);
    const r = px != null ? openResult(p, px) : null;
    return `<tr data-id="${p.id}"><td><b>${esc(p.symbol)}</b><br><small class="muted">${esc(p.origem)} · ${quando(p.aberta)}</small></td><td>${LADO[p.lado]}</td><td class="num">${qty(p.lotes)}</td><td class="num">${fmtPx(p.symbol, p.entrada)}</td><td class="num">${fmtPx(p.symbol, p.stop)}</td><td class="num">${p.alvo != null ? fmtPx(p.symbol, p.alvo) : '—'}</td><td class="num">${r ? `<b class="${r.total >= 0 ? 'up' : 'down'}">${money(r.total, acc.moeda)}</b><br><small>${String(r.r ?? '—').replace('.', ',')} R</small>` : '<small class="muted">abra o ativo</small>'}</td>
      <td><div class="acts"><button class="mini" data-act="be" ${px == null ? 'disabled' : ''}>Zero a zero</button><button class="mini" data-act="parcial" ${px == null ? 'disabled' : ''}>Parcial 50%</button><button class="mini danger" data-act="fechar" ${px == null ? 'disabled title="Abra este ativo para fechar a preço de mercado"' : ''}>Fechar</button></div></td></tr>`;
  };
  el.innerHTML = `
    ${desligada ? '<p class="warn-box">A conta demo está desligada. Ligue no botão acima para operar. Posições já abertas continuam sendo conferidas pelo stop e pelo alvo.</p>' : ''}
    ${st.snap?.status?.simulado ? '<p class="warn-box">Os dados deste ativo estão simulados: a conta demo não abre nem fecha operações com dado simulado.</p>' : ''}
    <dl class="cards">
      <div class="kpi"><dt>Saldo</dt><dd>${money(acc.saldo, acc.moeda)}</dd></div>
      <div class="kpi"><dt>Resultado total</dt><dd class="${m.resultado >= 0 ? 'up' : 'down'}">${money(m.resultado, acc.moeda)}</dd></div>
      <div class="kpi"><dt>Acerto</dt><dd>${pct(m.acerto)}</dd></div>
      <div class="kpi"><dt>Expectativa por operação</dt><dd>${m.expectativa == null ? '—' : money(m.expectativa, acc.moeda)}<small class="muted"> ${m.expectativaR == null ? '' : `${String(m.expectativaR).replace('.', ',')} R`}</small></dd></div>
      <div class="kpi"><dt>Fator de lucro</dt><dd>${m.fatorLucro == null ? '—' : m.fatorLucro === Infinity ? '∞' : String(m.fatorLucro).replace('.', ',')}</dd></div>
      <div class="kpi"><dt>Maior rebaixamento</dt><dd>${String(m.maiorRebaixamento).replace('.', ',')}%</dd></div>
      <div class="kpi"><dt>Sequências</dt><dd class="small">${m.maiorSequenciaGanhos} ganhos · ${m.maiorSequenciaPerdas} perdas</dd></div>
      <div class="kpi"><dt>Operações</dt><dd>${m.operacoes}</dd></div>
    </dl>
    ${m.operacoes > 0 && m.operacoes < 30 ? `<p class="muted small">Com ${m.operacoes} operações a amostra ainda é pequena: os números podem mudar muito.</p>` : ''}

    <div class="ph-grid" style="margin-top:16px">
      <form id="ticket" class="ph" novalidate>
        <h2>Nova operação em ${esc(st.symbol)}</h2>
        <div class="risk-grid">
          <label>Lado<select name="lado"><option value="compra">Compra</option><option value="venda">Venda</option></select></label>
          <label>Tipo<select name="tipo"><option value="mercado">A mercado</option><option value="limite">Limite</option><option value="stop">Stop</option></select></label>
          <label>Preço (ordens pendentes)<input name="preco" type="number" step="any" inputmode="decimal" /></label>
          <label>Risco por operação (%)<input name="risco" type="number" step="0.1" value="1" inputmode="decimal" /></label>
          <label>Stop<input name="stop" type="number" step="any" inputmode="decimal" required /></label>
          <label>Alvo<input name="alvo" type="number" step="any" inputmode="decimal" /></label>
          <button class="btn" type="submit" ${desligada || !contrato ? 'disabled' : ''}>Enviar para a conta demo</button>
        </div>
        <p class="muted small" style="margin-top:6px">${contrato ? `1 ${esc(contrato.unidade)} = ${esc(contrato.lote)}. O tamanho sai do risco % e da distância até o stop.` : 'Índice não negociável: escolha WIN ou BOVA11.'}</p>
        <p class="ticket-msg small" role="status"></p>
      </form>
      <form id="contaCfg" class="ph" novalidate>
        <h2>Configuração da conta ${esc(C.platform(st.platform).nome)}</h2>
        <div class="risk-grid">
          <label>Saldo inicial (${acc.moeda === 'BRL' ? 'R$' : 'US$'})<input name="saldo" type="number" step="any" value="${acc.saldoInicial}" /></label>
          <label>Comissão por lote, por lado<input name="comissao" type="number" step="any" value="${acc.custos.comissaoPorLote}" /></label>
          <label>Escorregamento (pontos)<input name="slip" type="number" step="any" value="${acc.custos.slippagePontos}" /></label>
          <button class="btn btn-ghost" type="submit">Salvar custos</button>
        </div>
        <div class="row" style="margin-top:10px"><button type="button" id="csvBtn" class="mini">Exportar histórico (CSV)</button><button type="button" id="resetConta" class="mini danger">Zerar conta</button></div>
      </form>
    </div>

    <div class="ph wide"><h2>Curva de capital</h2>${curvaSvg(acc)}</div>
    <div class="ph wide"><h2>Posições abertas (${acc.posicoes.length})</h2>${acc.posicoes.length ? `<div class="tbl-wrap" tabindex="0" role="region" aria-label="Tabela (role para os lados se precisar)"><table class="tbl"><thead><tr><th>Ativo</th><th>Lado</th><th class="num">Qtd.</th><th class="num">Entrada</th><th class="num">Stop</th><th class="num">Alvo</th><th class="num">Resultado</th><th>Ações</th></tr></thead><tbody id="posBody">${acc.posicoes.map(linhaPos).join('')}</tbody></table></div>` : '<p class="empty">Nenhuma posição aberta. Use "Operar este cenário" na Leitura ou o formulário acima.</p>'}</div>
    <div class="ph wide"><h2>Ordens pendentes (${acc.ordens.length})</h2>${acc.ordens.length ? `<div class="tbl-wrap" tabindex="0" role="region" aria-label="Tabela (role para os lados se precisar)"><table class="tbl"><thead><tr><th>Ativo</th><th>Tipo</th><th>Lado</th><th class="num">Preço</th><th class="num">Qtd.</th><th class="num">Stop</th><th class="num">Alvo</th><th></th></tr></thead><tbody>${acc.ordens.map((o) => `<tr data-id="${o.id}"><td>${esc(o.symbol)}</td><td>${esc(o.tipo)}${o.validadeVelas ? ` <small class="muted">(${o.validadeVelas - o.velas} velas)</small>` : ''}</td><td>${LADO[o.lado]}</td><td class="num">${fmtPx(o.symbol, o.preco)}</td><td class="num">${qty(o.lotes)}</td><td class="num">${fmtPx(o.symbol, o.stop)}</td><td class="num">${o.alvo != null ? fmtPx(o.symbol, o.alvo) : '—'}</td><td><button class="mini" data-act="cancelar">Cancelar</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">Nenhuma ordem pendente.</p>'}</div>
    <div class="ph wide"><h2>Histórico (${acc.historico.length})</h2>${acc.historico.length ? `<div class="tbl-wrap" tabindex="0" role="region" aria-label="Tabela (role para os lados se precisar)"><table class="tbl"><thead><tr><th>Fechada</th><th>Ativo</th><th>Lado</th><th>Desfecho</th><th class="num">Resultado</th><th class="num">R</th><th>Origem</th><th></th></tr></thead><tbody>${[...acc.historico].reverse().slice(0, 100).map((h) => `<tr data-id="${h.id}"><td>${quando(h.fechada)}</td><td>${esc(h.symbol)}</td><td>${LADO[h.lado]}</td><td>${esc(h.desfecho)}</td><td class="num ${h.resultado >= 0 ? 'up' : 'down'}">${money(h.resultado, acc.moeda)}</td><td class="num">${h.r == null ? '—' : String(h.r).replace('.', ',')}</td><td>${esc(h.origem)}</td><td><button class="mini" data-act="ver">Ver no gráfico</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">Nenhuma operação fechada ainda.</p>'}</div>`;

  // ações
  el.querySelectorAll('#posBody [data-act]').forEach((b) => (b.onclick = () => {
    const id = b.closest('tr').dataset.id;
    const p = acc.posicoes.find((x) => x.id === id);
    const px = precoAtual(p.symbol);
    const t = Math.floor(Date.now() / 1000);
    try {
      if (b.dataset.act === 'be') breakeven(acc, id);
      if (b.dataset.act === 'parcial') partialClose(acc, id, 0.5, px, t, contratoDe(p.symbol)?.passo || 0.01);
      if (b.dataset.act === 'fechar') handleEvents([{ tipo: 'fechada', ...closePosition(acc, id, px, t, 'manual') }], acc, st.platform);
      save('demo');
      renderAll();
      updateChart();
    } catch (e) {
      C.addMsg(`Conta demo: ${e.message}`, 'ia', Date.now(), false);
    }
  }));
  el.querySelectorAll('[data-act="cancelar"]').forEach((b) => (b.onclick = () => {
    cancelOrder(acc, b.closest('tr').dataset.id);
    save('demo');
    renderAll();
    updateChart();
  }));
  el.querySelectorAll('[data-act="ver"]').forEach((b) => (b.onclick = () => {
    const h = acc.historico.find((x) => x.id === b.closest('tr').dataset.id);
    S.review = h.id;
    location.hash = '#/mercado';
    if (h.symbol !== st.symbol || (h.tf && h.tf !== st.tf)) C.switchTo(h.symbol, h.tf || st.tf);
    setTimeout(updateChart, 50);
  }));
  const tk = $('ticket');
  tk.onsubmit = (e) => {
    e.preventDefault();
    const f = e.target;
    const msg = f.querySelector('.ticket-msg');
    try {
      if (st.snap?.status?.simulado) throw new Error('Dados simulados: a conta demo só opera com cotação real.');
      const preco = st.snap.candles.at(-1).c;
      const tipo = f.tipo.value;
      const entrada = tipo === 'mercado' ? preco : Number(f.preco.value);
      const stop = Number(f.stop.value);
      const alvo = f.alvo.value ? Number(f.alvo.value) : null;
      if (!(entrada > 0) || !(stop > 0)) throw new Error('Informe o preço (para ordem pendente) e o stop.');
      const lotes = sizeByRisk({ saldo: acc.saldo, riscoPct: Number(f.risco.value), entrada, stop, contrato });
      const projecao = { riscoPct: Number(f.risco.value), saldo: acc.saldo, entrada, stop, alvo, t: st.snap.candles.at(-2)?.t, tf: st.tf, vies: st.snap.analysis?.confluencia?.vies, cenario: 'Operação manual', regras: [], contexto: st.snap.analysis?.pronto ? ctxAgora() : null };
      if (tipo === 'mercado') openPosition(acc, { symbol: st.symbol, lado: f.lado.value, lotes, preco, stop, alvo, t: Math.floor(Date.now() / 1000), contrato, projecao, tf: st.tf });
      else placeOrder(acc, { symbol: st.symbol, lado: f.lado.value, tipo, preco: entrada, lotes, stop, alvo, t: st.snap.candles.at(-2)?.t, contrato, projecao, tf: st.tf });
      save('demo');
      renderAll();
      updateChart();
      $('ticket')?.querySelector('.ticket-msg') && ($('ticket').querySelector('.ticket-msg').textContent = `Feito: ${qty(lotes)} ${contrato.unidade}.`);
    } catch (err) {
      msg.textContent = err.message;
    }
  };
  $('contaCfg').onsubmit = (e) => {
    e.preventDefault();
    const f = e.target;
    acc.custos = { comissaoPorLote: Math.max(0, Number(f.comissao.value) || 0), slippagePontos: Math.max(0, Number(f.slip.value) || 0) };
    const novo = Number(f.saldo.value);
    if (novo > 0 && novo !== acc.saldoInicial && !acc.historico.length && !acc.posicoes.length) {
      acc.saldoInicial = novo;
      acc.saldo = novo;
      acc.curva = [{ t: Date.now(), saldo: novo }];
    }
    save('demo');
    renderConta();
  };
  $('csvBtn').onclick = () => {
    const blob = new Blob([toCSV(acc)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `conta-demo-${st.platform}-${hoje()}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $('resetConta').onclick = () => {
    if (!confirm('Zerar a conta demo desta plataforma? Posições, ordens e histórico serão apagados.')) return;
    S.demo.contas[st.platform] = createAccount({ moeda: acc.moeda, saldoInicial: acc.saldoInicial, custos: acc.custos });
    save('demo');
    renderAll();
    updateChart();
  };
}

function renderProjecoes() {
  const el = $('projView');
  if (!el) return;
  const st = C.state;
  const linhas = [];
  for (const [plat, acc] of Object.entries(S.demo.contas)) {
    for (const p of acc.posicoes) {
      const px = precoAtual(p.symbol);
      const r = px != null ? openResult(p, px) : null;
      linhas.push(`<tr><td><b>${esc(p.symbol)}</b> <small class="muted">${esc(C.platform(plat)?.nome || plat)}</small></td><td>${LADO[p.lado]} · ${esc(p.projecao.cenario || '')}</td><td class="num">${fmtPx(p.symbol, p.projecao.entrada)} / ${fmtPx(p.symbol, p.stop)} / ${p.alvo != null ? fmtPx(p.symbol, p.alvo) : '—'}</td><td>${quando(p.projecao.t)}</td><td class="num">${r ? `<b class="${r.total >= 0 ? 'up' : 'down'}">${money(r.total, acc.moeda)} · ${String(r.r ?? '—').replace('.', ',')} R</b>` : '—'}</td><td><span class="pill ok">dentro do plano</span></td></tr>`);
    }
    for (const o of acc.ordens) linhas.push(`<tr><td><b>${esc(o.symbol)}</b></td><td>Ordem ${esc(o.tipo)} · ${LADO[o.lado]}</td><td class="num">${fmtPx(o.symbol, o.preco)} / ${fmtPx(o.symbol, o.stop)} / ${o.alvo != null ? fmtPx(o.symbol, o.alvo) : '—'}</td><td>${quando(o.criada)}</td><td>—</td><td><span class="pill pendente">aguardando entrada</span></td></tr>`);
  }
  for (const v of S.brain.virtuais) linhas.push(`<tr><td><b>${esc(v.contexto.symbol)}</b> <small class="muted">${esc(v.contexto.tf)}</small></td><td>${LADO[v.lado]} · ${esc(v.titulo)} <small class="muted">(rastreado pelo cérebro)</small></td><td class="num">${fmtPx(v.contexto.symbol, v.entrada)} / ${fmtPx(v.contexto.symbol, v.stop)} / ${fmtPx(v.contexto.symbol, v.alvo)}</td><td>${quando(v.criado)}</td><td>—</td><td><span class="pill">${v.ativa ? 'em andamento' : 'aguardando entrada'}</span></td></tr>`);
  const hist = Object.entries(S.demo.contas).flatMap(([plat, acc]) => acc.historico.map((h) => ({ ...h, moeda: acc.moeda }))).sort((a, b) => b.fechada - a.fechada).slice(0, 30);
  el.innerHTML = `${!on('projecoes') ? '<p class="warn-box">As projeções estão desligadas: o gráfico não desenha os planos. Ligue no botão acima.</p>' : ''}
    <div class="ph wide"><h2>Em andamento (${linhas.length})</h2>${linhas.length ? `<div class="tbl-wrap" tabindex="0" role="region" aria-label="Tabela (role para os lados se precisar)"><table class="tbl"><thead><tr><th>Ativo</th><th>Plano</th><th class="num">Entrada / stop / alvo</th><th>Desde</th><th class="num">Resultado</th><th>Situação</th></tr></thead><tbody>${linhas.join('')}</tbody></table></div>` : '<p class="empty">Nenhuma projeção em andamento. Clique em "Operar este cenário" na Leitura, ou ligue o Cérebro para rastrear o cenário favorecido.</p>'}</div>
    <div class="ph wide"><h2>Encerradas</h2>${hist.length ? `<div class="tbl-wrap" tabindex="0" role="region" aria-label="Tabela (role para os lados se precisar)"><table class="tbl"><thead><tr><th>Ativo</th><th>Plano</th><th>Desfecho</th><th class="num">Resultado</th><th></th></tr></thead><tbody>${hist.map((h) => `<tr><td>${esc(h.symbol)}</td><td>${LADO[h.lado]} · ${esc(h.projecao?.cenario || '')}</td><td><span class="pill ${h.motivo === 'alvo' ? 'ok' : h.motivo === 'stop' ? 'erro' : ''}">${esc(h.desfecho)}</span></td><td class="num ${h.resultado >= 0 ? 'up' : 'down'}">${money(h.resultado, h.moeda)}${h.r != null ? ` · ${String(h.r).replace('.', ',')} R` : ''}</td><td><button class="mini" data-ver="${h.id}" data-sym="${esc(h.symbol)}" data-tf="${esc(h.tf || '')}">Rever no gráfico</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">Nenhuma projeção encerrada ainda.</p>'}</div>`;
  el.querySelectorAll('[data-ver]').forEach((b) => (b.onclick = () => {
    S.review = b.dataset.ver;
    location.hash = '#/mercado';
    if (b.dataset.sym !== st.symbol || (b.dataset.tf && b.dataset.tf !== st.tf)) C.switchTo(b.dataset.sym, b.dataset.tf || st.tf);
    setTimeout(updateChart, 50);
  }));
}

const BOT_CAMPOS = [
  ['pontuacaoMin', 'Força do sinal mínima (0 a 100; 25 = moderada, 50 = forte)', 'number', '1'],
  ['rrMin', 'Alvo mínimo em vezes o risco (1,5 = ganhar R$ 1,50 para cada R$ 1 arriscado)', 'number', '0.1'],
  ['riscoPct', 'Risco por operação (%)', 'number', '0.1'],
  ['maxPosicoes', 'Máximo de posições e ordens', 'number', '1'],
  ['horaInicio', 'Começa às (Brasília)', 'time', null],
  ['horaFim', 'Para às (Brasília)', 'time', null],
  ['pausaAposPerdas', 'Pausar após N perdas seguidas', 'number', '1'],
  ['perdaDiariaMaxPct', 'Perda diária máxima (%)', 'number', '0.1'],
];
function renderBot() {
  const el = $('botView');
  if (!el) return;
  const cfg = normalizeBot(S.bot.cfg);
  el.innerHTML = `${!on('conta') ? '<p class="warn-box">O bot precisa da Conta demo ligada.</p>' : ''}
    <div class="ph-grid">
      <form id="botCfg" class="ph" novalidate><h2>Regras do bot</h2>
        <div class="risk-grid">${BOT_CAMPOS.map(([k, label, type, step]) => `<label>${label}<input name="${k}" type="${type}" ${step ? `step="${step}"` : ''} value="${esc(cfg[k])}" /></label>`).join('')}</div>
        <label class="tg" style="margin-top:8px"><input type="checkbox" name="soRegrasAtivas" ${cfg.soRegrasAtivas ? 'checked' : ''} /> Só entra se uma regra de estudo ativa confirmar</label>
        <p class="muted small">Entra só no cenário favorecido e não bloqueado. Funciona apenas com esta página aberta, no ativo que está na tela.</p>
        <button class="btn" type="submit" style="margin-top:8px">Salvar regras</button>
      </form>
      <div class="ph"><h2>Estado</h2><dl class="ph-dl"><div><dt>Modo</dt><dd>Somente conta demo, nunca ordem real</dd></div><div><dt>Agora</dt><dd>${on('bot') ? (on('conta') ? 'Ligado e observando' : 'Ligado, mas a conta demo está desligada') : 'Desligado'}</dd></div><div><dt>Última decisão</dt><dd>${esc(S.bot.log[0]?.texto || '—')}</dd></div></dl></div>
    </div>
    <div class="ph wide"><h2>Registro de decisões</h2>${S.bot.log.length ? `<div class="tbl-wrap" tabindex="0" role="region" aria-label="Tabela (role para os lados se precisar)"><table class="tbl"><thead><tr><th>Quando</th><th>Ativo</th><th>Decisão e porquê</th></tr></thead><tbody>${S.bot.log.slice(0, 100).map((l) => `<tr><td>${new Intl.DateTimeFormat('pt-BR', { timeZone: BRT, dateStyle: 'short', timeStyle: 'short' }).format(new Date(l.t))}</td><td>${esc(l.symbol)} ${esc(l.tf)}</td><td class="${l.entrou ? 'up' : ''}">${esc(l.texto)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">O bot ainda não registrou nenhuma decisão.</p>'}</div>`;
  $('botCfg').onsubmit = (e) => {
    e.preventDefault();
    const f = e.target;
    S.bot.cfg = normalizeBot({ ...Object.fromEntries(BOT_CAMPOS.map(([k]) => [k, f[k].value])), soRegrasAtivas: f.soRegrasAtivas.checked });
    save('bot');
    renderBot();
  };
}

function renderCerebro() {
  const el = $('cerebroView');
  if (!el) return;
  const min = C.state.pub?.motores?.cerebro?.params?.amostraMinima || 30;
  const s = stats(S.brain, { amostraMinima: min });
  const sug = suggestions(S.brain, { amostraMinima: min });
  el.innerHTML = `${!on('cerebro') ? '<p class="warn-box">O cérebro está desligado: ele não registra novos resultados nem rastreia cenários.</p>' : ''}
    <dl class="cards">
      <div class="kpi"><dt>Projeções registradas</dt><dd>${s.total}</dd></div>
      <div class="kpi"><dt>Acertos</dt><dd>${s.acertos}</dd></div>
      <div class="kpi"><dt>Erros</dt><dd>${s.erros}</dd></div>
      <div class="kpi"><dt>Taxa geral</dt><dd>${pct(s.taxa)}</dd></div>
      <div class="kpi"><dt>Rastreando agora</dt><dd>${S.brain.virtuais.length}</dd></div>
    </dl>
    <div class="ph wide"><h2>O que o histórico mostra</h2>${sug.length ? `<ul class="ph-list">${sug.map((x) => `<li class="${x.tipo === 'filtrar' ? 'down' : 'up'}">${esc(x.texto)}</li>`).join('')}</ul><p class="muted small" style="margin-top:8px">São sugestões. Nada é aplicado sozinho: para filtrar, crie ou ajuste uma regra em Estudos.</p>` : `<p class="empty">Ainda sem sugestões. Elas aparecem quando um contexto junta pelo menos ${min} resultados e o resultado médio é claramente positivo ou negativo.</p>`}</div>
    <div class="ph wide"><h2>Por contexto</h2>${s.porContexto.length ? `<div class="tbl-wrap" tabindex="0" role="region" aria-label="Tabela (role para os lados se precisar)"><table class="tbl"><thead><tr><th>Contexto</th><th class="num">Amostra</th><th class="num">Acertos</th><th class="num">Erros</th><th class="num">Taxa</th><th class="num">R médio</th></tr></thead><tbody>${s.porContexto.slice(0, 60).map((g) => `<tr><td>${esc(g.nome)}: <b>${esc(g.valor)}</b></td><td class="num">${g.amostra}${g.amostraPequena ? ' <small class="muted">pequena</small>' : ''}</td><td class="num">${g.acertos}</td><td class="num">${g.erros}</td><td class="num">${pct(g.taxa)}</td><td class="num ${g.mediaR > 0 ? 'up' : g.mediaR < 0 ? 'down' : ''}">${g.mediaR == null ? '—' : String(g.mediaR).replace('.', ',')}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">Nenhum resultado ainda. Ligue o cérebro e deixe o Painel aberto: ele rastreia o cenário favorecido sozinho.</p>'}</div>
    ${pareceresHtml()}
    <div class="ph wide"><h2>Limitações</h2><ul class="ph-list">
      <li>É estatística do seu próprio histórico: conta quantas vezes cada contexto deu certo ou errado. Não é uma IA aprendendo sozinha.</li>
      <li>Amostra pequena engana. Com menos de ${min} resultados, trate qualquer taxa como ruído.</li>
      <li>Resultado passado não garante resultado futuro. O mercado muda.</li>
      <li>Stop e alvo na mesma vela contam como erro (pior caso). Dados simulados não entram.</li>
    </ul></div>`;
}

const DESFECHO = { alvo: ['up', 'Alvo'], stop: ['down', 'Stop'], 'não entrou': ['muted', 'Não entrou'] };
function pareceresHtml() {
  const lista = S.brain.pareceres || [];
  if (!lista.length) return '<div class="ph wide"><h2>Pareceres da sua análise</h2><p class="empty">Nenhum parecer ainda. No gráfico, use "Minha análise", marque entrada, stop e alvo e peça o parecer.</p></div>';
  const porV = {};
  for (const p of lista.filter((x) => x.desfecho === 'alvo' || x.desfecho === 'stop')) {
    const g = (porV[p.veredito] ||= { alvo: 0, stop: 0 });
    g[p.desfecho]++;
  }
  const resumo = Object.entries(porV).map(([v, g]) => `${v}: ${g.alvo} no alvo e ${g.stop} no stop`).join(' · ');
  return `<div class="ph wide"><h2>Pareceres da sua análise</h2>${resumo ? `<p class="small">${esc(resumo)}</p>` : ''}
    <div class="tbl-wrap" tabindex="0" role="region" aria-label="Tabela (role para os lados se precisar)"><table class="tbl"><thead><tr><th>Quando</th><th>Ativo</th><th>Lado</th><th class="num">Entrada</th><th class="num">Stop</th><th class="num">Alvo</th><th>Parecer</th><th>Desfecho</th></tr></thead><tbody>
    ${lista.slice(0, 30).map((p) => { const [cls, txt] = DESFECHO[p.desfecho] || ['muted', 'Em andamento']; return `<tr><td>${quando(p.criado)}</td><td translate="no">${esc(p.symbol)} · ${esc(p.tf)}</td><td>${LADO[p.lado]}</td><td class="num">${fmtPx(p.symbol, p.entrada)}</td><td class="num">${fmtPx(p.symbol, p.stop)}</td><td class="num">${fmtPx(p.symbol, p.alvo)}</td><td><span class="verdict-tag" data-v="${esc(p.veredito)}">${esc(p.veredito)}</span></td><td class="${cls}">${txt}${p.r != null && p.desfecho !== 'não entrou' ? ` · ${String(p.r).replace('.', ',')} R` : ''}</td></tr>`; }).join('')}
    </tbody></table></div></div>`;
}

// botão "Operar este cenário" nos cartões
export function bindScenarioButtons(container, analysis) {
  if (!container) return;
  container.querySelectorAll('[data-operar]').forEach((b) => (b.onclick = () => {
    try {
      operarCenario(analysis.cenarios[+b.dataset.operar]);
    } catch (e) {
      C.addMsg(e.message, 'ia', Date.now(), false);
    }
  }));
}

// ---------- metas e disciplina ----------
function disciplinaAgora() {
  const acc = conta();
  const trades = acc.historico.filter((h) => h.origem !== 'replay');
  const hojeAbertas = acc.posicoes.filter((p) => Date.now() / 1000 - p.aberta < 86400 && new Intl.DateTimeFormat('en-CA', { timeZone: BRT }).format(new Date(p.aberta * 1000)) === hoje()).length;
  return resumoDisciplina(trades, S.metas, { saldoRef: acc.saldoInicial, abertasHoje: hojeAbertas });
}
export function avisosDisciplina(riscoPct) {
  if (!S.metas) return [];
  return avisoBoleta({ riscoPct, metas: S.metas, hoje: disciplinaAgora().hoje });
}
export const metasAtuais = () => S.metas;
export function renderMetas() {
  const el = $('metasView');
  if (!el || !S.metas) return;
  const r = disciplinaAgora();
  const m = r.metas;
  const pct = (x) => (x == null ? '—' : `${Math.round(x * 100)}%`);
  const nf = (x) => String(x).replace('.', ',');
  el.innerHTML = `<div class="ph wide metas">
    <div class="block-head"><h2>Metas e disciplina</h2><small>mede se você seguiu o plano, não o lucro</small></div>
    <form id="metasForm" class="metas-form">
      <label>Risco máximo por operação (%)<input name="riscoMaxPct" type="number" step="0.1" min="0.1" max="5" value="${m.riscoMaxPct}" inputmode="decimal" /></label>
      <label>Operações por dia, no máximo<input name="opsMaxDia" type="number" step="1" min="1" max="50" value="${m.opsMaxDia}" inputmode="numeric" /></label>
      <label>Perda máxima do dia (%)<input name="perdaDiaMaxPct" type="number" step="0.5" min="0.5" max="20" value="${m.perdaDiaMaxPct}" inputmode="decimal" /></label>
      <button class="btn" type="submit">Salvar metas</button>
    </form>
    <dl class="cards">
      <div class="kpi"><dt>Operações hoje</dt><dd>${r.hoje.ops} <small>de ${m.opsMaxDia}</small></dd></div>
      <div class="kpi"><dt>Perda do dia</dt><dd class="${r.hoje.perdaPct >= m.perdaDiaMaxPct ? 'down' : ''}">${nf(r.hoje.perdaPct)}% <small>meta ${nf(m.perdaDiaMaxPct)}%</small></dd></div>
      <div class="kpi"><dt>Hoje</dt><dd>${r.hoje.parar ? '<span class="down">Meta diz: parar</span>' : '<span class="up">Dentro das metas</span>'}</dd></div>
    </dl>
    ${r.semanas.length ? `<div class="tbl-wrap" tabindex="0" role="region" aria-label="Tabela (role para os lados se precisar)"><table class="tbl"><thead><tr><th>Semana</th><th class="num">Operações</th><th class="num">Seguiram o plano</th><th class="num">Dias acima do limite</th><th>O que escapou</th></tr></thead><tbody>${r.semanas.slice(0, 12).map((w) => `<tr><td><b>${esc(w.semana)}</b></td><td class="num">${w.ops}</td><td class="num">${w.respeitadas} <small>(${pct(w.pct)})</small></td><td class="num">${w.diasAcimaDoLimite}</td><td class="small">${w.violacoes.map((v) => `${esc(v.texto)} ×${v.n}`).join('; ') || '—'}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">As semanas aparecem quando houver operações fechadas na conta demo.</p>'}
    ${r.ranking.length ? `<h3>Suas semanas mais disciplinadas</h3><ol class="rank">${r.ranking.slice(0, 5).map((w) => `<li><b>${esc(w.semana)}</b>: ${pct(w.pct)} das ${w.ops} operações seguiram o plano${w.diasAcimaDoLimite ? `, ${w.diasAcimaDoLimite} dia(s) acima do limite de operações` : ''}</li>`).join('')}</ol>` : ''}
    <p class="muted small">Seguir o plano = stop desde a entrada, risco dentro da meta e stop nunca afastado depois de abrir. O ranking compara só as suas semanas (com pelo menos 3 operações) e nunca usa o lucro: arriscar mais ou operar mais não sobe a pontuação.</p>
  </div>`;
  $('metasForm').onsubmit = (e) => {
    e.preventDefault();
    const f = e.target;
    S.metas = { ...normalizarMetas({ riscoMaxPct: f.riscoMaxPct.value, opsMaxDia: f.opsMaxDia.value, perdaDiaMaxPct: f.perdaDiaMaxPct.value }) };
    save('metas');
    renderMetas();
    C.toast?.('Metas salvas.', 'info');
  };
}
export const avaliarTrade = (t) => avaliarOperacao(t, S.metas, { saldoRef: conta().saldoInicial });

// ---------- Mesa: boleta e ações direto no gráfico ----------
export function mesaDados() {
  const acc = conta();
  return { acc, moeda: acc.moeda, posicoes: acc.posicoes, ordens: acc.ordens, historico: acc.historico, botLog: S.bot.log, pareceres: S.brain.pareceres || [], precoAtual: precoAtual };
}
export function resultadoPos(p) {
  const px = precoAtual(p.symbol);
  return px == null ? null : openResult(p, px);
}

// Prévia da boleta: lote pelo risco, risco e ganho em moeda e em R
export function previaOrdem({ lado, tipo, preco, stop, alvo, riscoPct }) {
  const st = C.state;
  const acc = conta();
  const contrato = contratoDe(st.symbol);
  const atual = st.snap?.candles?.at(-1)?.c;
  const entrada = tipo === 'mercado' ? atual : preco;
  if (!(entrada > 0) || !(stop > 0)) return { erro: 'Informe o stop (e o preço da ordem pendente).' };
  if ((stop - entrada) * (lado === 'compra' ? 1 : -1) >= 0) return { erro: lado === 'compra' ? 'Na compra, o stop fica abaixo da entrada.' : 'Na venda, o stop fica acima da entrada.' };
  try {
    const lotes = sizeByRisk({ saldo: acc.saldo, riscoPct, entrada, stop, contrato });
    const risco = Math.abs(entrada - stop) * lotes * contrato.valorPorPontoPorLote;
    const ganho = alvo ? Math.abs(alvo - entrada) * lotes * contrato.valorPorPontoPorLote : null;
    return { entrada, lotes, unidade: lotes === 1 ? contrato.unidade : { lote: 'lotes', contrato: 'contratos', 'ação': 'ações', cota: 'cotas' }[contrato.unidade] || contrato.unidade, risco, ganho, rr: ganho ? ganho / risco : null, moeda: acc.moeda, riscoTxt: money(risco, acc.moeda), ganhoTxt: ganho != null ? money(ganho, acc.moeda) : null, lotesTxt: qty(lotes), forca: st.snap?.analysis?.pronto ? forcaSinal(st.snap.analysis.confluencia.score).nivel : null };
  } catch (e) {
    return { erro: e.message };
  }
}

export function enviarOrdem({ lado, tipo, preco, stop, alvo, riscoPct, parecer = null }) {
  const st = C.state;
  if (!on('conta')) throw new Error('Ligue a Conta demo para operar (interruptor na boleta).');
  if (st.snap?.status?.simulado) throw new Error('Os dados estão simulados: a conta demo só opera com cotação real.');
  const pv = previaOrdem({ lado, tipo, preco, stop, alvo, riscoPct });
  if (pv.erro) throw new Error(pv.erro);
  const acc = conta();
  const contrato = contratoDe(st.symbol);
  const a = st.snap.analysis;
  const lastT = st.snap.candles.at(-2)?.t;
  const bot = contextoBot(a, lado, { parecer });
  const projecao = { riscoPct, saldo: acc.saldo, entrada: pv.entrada, stop, alvo: alvo || null, t: lastT, tf: st.tf, vies: a?.confluencia?.vies, cenario: 'Boleta da Mesa', regras: (a?.regras?.disparadas || []).filter((r) => r.status === 'ativa').map((r) => r.id), contexto: ctxAgora(lado, parecer), bot };
  const item = tipo === 'mercado'
    ? openPosition(acc, { symbol: st.symbol, lado, lotes: pv.lotes, preco: pv.entrada, stop, alvo: alvo || null, t: Math.floor(Date.now() / 1000), contrato, origem: 'mesa', projecao, tf: st.tf })
    : placeOrder(acc, { symbol: st.symbol, lado, tipo, preco, lotes: pv.lotes, stop, alvo: alvo || null, t: lastT, contrato, origem: 'mesa', projecao, tf: st.tf });
  save('demo');
  C.addMsg(`Conta demo: ${tipo === 'mercado' ? 'posição aberta' : `ordem ${tipo} criada`} (${LADO[lado].toLowerCase()} ${qty(pv.lotes)} ${contrato.unidade} de ${st.symbol}, stop ${fmtPx(st.symbol, stop)}${alvo ? `, alvo ${fmtPx(st.symbol, alvo)}` : ''}). ${bot.seguiu === 'seguiu' ? 'A favor do bot.' : bot.seguiu === 'contrariou' ? 'Contra o bot.' : 'O bot estava sem sinal.'}`, 'ia', Date.now(), false);
  updateChart();
  renderAll();
  return { item, bot };
}

function agoraT() {
  return Math.floor(Date.now() / 1000);
}
export function fecharPos(id) {
  const acc = conta();
  const p = acc.posicoes.find((x) => x.id === id);
  const px = precoAtual(p?.symbol);
  if (px == null) throw new Error('Sem preço atual deste ativo: abra o gráfico dele para fechar.');
  handleEvents([{ tipo: 'fechada', ...closePosition(acc, id, px, agoraT(), 'manual') }], acc, C.state.platform);
  save('demo');
  updateChart();
}
export function zeroAZero(id) {
  breakeven(conta(), id);
  save('demo');
  updateChart();
  renderAll();
}
export function cancelarOrdem(id) {
  cancelOrder(conta(), id);
  save('demo');
  updateChart();
  renderAll();
}
// arrastar linhas no gráfico
export function moverLinha(item, campo, preco) {
  const acc = conta();
  if (item.tipo === 'posicao') moverNiveis(acc, item.id, { [campo]: preco });
  else moverOrdem(acc, item.id, { [campo === 'entrada' ? 'preco' : campo]: preco });
  save('demo');
  updateChart();
  renderAll();
}

// ---------- Minha análise ----------
// Guarda o parecer no cérebro (o desfecho entra na estatística por veredito)
export function registrarParecer(parecer) {
  if (!S.brain || !C.state.snap?.candles?.length) return null;
  if (C.state.snap.status?.simulado) return null; // dado simulado não conta resultado
  const t = C.state.snap.candles.at(-2)?.t;
  const item = trackParecer(S.brain, { parecer, contexto: ctxAgora(), t });
  if (item) save('cerebro');
  return item;
}
export function testarPlano(plano) {
  return operarCenario({ ...plano, titulo: 'Minha análise', favorecido: false }, { origem: 'minha-analise' });
}
export const pareceres = () => S.brain?.pareceres || [];

// Resumo para os balões ⓘ
export function resumoModulos() {
  if (!S.demo) return {};
  const acc = conta();
  const sym = C.state.symbol;
  return {
    conta: { ligada: on('conta'), saldo: money(acc.saldo, acc.moeda), abertas: acc.posicoes.length, dia: money(resultadoDoDia(acc, hojeInicioMs()), acc.moeda) },
    projecoes: { ligado: on('projecoes'), abertas: acc.posicoes.filter((p) => p.symbol === sym).length + acc.ordens.filter((o) => o.symbol === sym).length },
    bot: { ligado: on('bot'), ultimo: S.bot.log[0]?.texto || null },
    cerebro: (() => { const s = stats(S.brain); return { total: s.total, taxa: s.taxa }; })(),
  };
}

// operações fechadas de todas as contas (para o diário)
export function allTrades() {
  if (!S.demo) return [];
  return Object.values(S.demo.contas).flatMap((acc) => acc.historico.map((h) => ({ ...h, moeda: acc.moeda })));
}

export const _state = S;
