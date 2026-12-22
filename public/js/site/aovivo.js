// Dados ao vivo. Ordem: switchTo() escolhe o ativo → chega o snapshot (SSE local ou consulta na Vercel)
// → gráfico → leitura → conta demo → alertas → resumo falado.
import { $, esc } from '../comum/util.js';
import { checkAlerts } from '../ferramentas/alertas.js';
import { onSymbolChange } from '../ferramentas/index.js';
import { renderRiskSpec } from './calculadora.js';
import { loadCalendario } from './calendario.js';
import { addMsg } from './chat.js';
import { state, store, asset, chart } from './estado.js';
import { renderAnalysis, renderPrice } from './leitura.js';
import { mesaMod, onAnalysis, onTick } from './modulos.js';
import { loadNews } from './noticias.js';
import { hermes, checkSessoes } from './resumo-falado.js';
import { renderClock } from './sessoes.js';

export function stopLive() {
  state.es?.close();
  state.es = null;
  clearTimeout(state.pollTimer);
  state.pollTimer = null;
  state.pollGen = (state.pollGen || 0) + 1; // invalida consultas em andamento
}

export function switchTo(symbol, tf, { jumpT = null } = {}) {
  if (!state.power) return;
  if (state.replayOn) mesaMod?.sairReplay({ retomar: false }); // trocar de ativo encerra o replay
  if (jumpT) state.jumpT = jumpT;
  state.symbol = symbol;
  state.tf = tf;
  store.setItem(`npt-symbol-${state.platform}`, symbol);
  store.setItem('npt-tf', tf);
  store.setItem(`npt-tf-${state.platform}`, tf);
  document.querySelectorAll('#assets [data-sym]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.sym === symbol)));
  document.querySelectorAll('#tfs [data-tf]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tf === tf)));
  const a = asset(symbol);
  $('symName').innerHTML = `<span translate="no" class="sym">${esc(symbol)}</span><span>${esc(a.curto)} · ${tf}</span>`;
  $('refNote').hidden = !a.referencia;
  $('refNote').textContent = a.referencia || '';
  $('ajusteNote').hidden = true;
  $('chatLog').innerHTML = '<p class="empty">As mudanças do gráfico aparecem aqui assim que a vela fecha.</p>';
  renderRiskSpec();
  document.title = `${symbol} · newpurotrader`;
  stopLive();
  state.snap = null;
  state.lastPrice = null;
  state.seen = new Set();
  state.hermesPrev = null;
  state.hermesVela = null;
  state.lastHermesTexto = null;
  state.sessoesAntes = null;
  document.body.classList.add('loading-data');
  setFeed('wait', 'Conectando…');
  onSymbolChange();
  mesaMod?.onSymbolChange();
  loadNews();
  loadCalendario();
  clearInterval(state.calTimer);
  state.calTimer = setInterval(loadCalendario, 10 * 60e3);
  clearInterval(state.newsTimer);
  state.newsTimer = setInterval(loadNews, (state.pub?.motores?.noticias?.params?.atualizarMin || 3) * 60 * 1000);
  if (state.cfg.modo === 'polling') return poll(symbol, tf);

  const es = new EventSource(`/api/stream?symbol=${encodeURIComponent(symbol)}&tf=${tf}`);
  state.es = es;
  es.addEventListener('snapshot', (e) => {
    const s = JSON.parse(e.data);
    state.snap = s;
    chart.setData(s.candles, s.analysis, s.spec.decimals);
    renderAnalysis(s.analysis);
    renderStatus(s.status);
    onAnalysis();
    s.narration.forEach((m) => addMsg(m.texto, 'ia', m.t, false));
    hermes();
  });
  es.addEventListener('tick', (e) => {
    const { candle } = JSON.parse(e.data);
    if (!state.snap || !candle) return;
    const cs = state.snap.candles;
    if (cs.at(-1)?.t === candle.t) cs[cs.length - 1] = candle;
    else cs.push(candle);
    chart.setData(cs);
    renderPrice();
    onTick(candle);
    checkAlerts(candle.c);
  });
  es.addEventListener('analysis', (e) => {
    if (!state.snap) return;
    state.snap.analysis = JSON.parse(e.data);
    chart.setData(state.snap.candles, state.snap.analysis);
    renderAnalysis(state.snap.analysis);
    onAnalysis();
    hermes();
  });
  es.addEventListener('narration', (e) => {
    const m = JSON.parse(e.data);
    addMsg(m.texto, 'ia', m.t);
  });
  es.addEventListener('status', (e) => renderStatus(JSON.parse(e.data)));
  es.onerror = () => state.power && setFeed('wait', 'Reconectando…');
}

// Modo Vercel: sem processo contínuo no servidor, o navegador pede um snapshot a cada pollMs.
async function poll(symbol, tf, gen = state.pollGen) {
  let wait = 30000;
  try {
    // o primeiro snapshot pode já ter sido pedido no boot (em paralelo com a configuração)
    const pre = state.preSnap && state.preSnap.key === `${symbol}|${tf}` ? state.preSnap.p : null;
    state.preSnap = null;
    const r = (await pre) || (await fetch(`/api/snapshot?symbol=${encodeURIComponent(symbol)}&tf=${tf}`));
    if (handleUnauthorized(r.status)) return;
    const s = await r.json();
    if (!state.power || symbol !== state.symbol || tf !== state.tf || gen !== state.pollGen) return;
    if (s.erro) throw new Error(s.erro);
    state.snap = s;
    chart.setData(s.candles, s.analysis, s.spec.decimals);
    renderAnalysis(s.analysis);
    renderStatus(s.status, s.pollMs);
    onAnalysis();
    onTick(s.candles.at(-1));
    checkAlerts(s.candles.at(-1)?.c);
    const first = state.seen.size === 0;
    for (const m of s.narration) {
      if (state.seen.has(m.id)) continue;
      state.seen.add(m.id);
      if (m.tipo === 'resumo' && !first) continue; // o resumo só aparece ao abrir o ativo
      addMsg(m.texto, 'ia', Date.now(), m.tipo !== 'resumo'); // ao abrir, quem fala é o resumo Hermes
    }
    hermes();
    wait = Math.max(5000, Number(s.pollMs) || 30000);
  } catch (err) {
    if (!state.power) return;
    setFeed('sim', `Sem conexão com os dados: ${err.message}. Nova tentativa em 30 s.`);
  }
  if (state.power && symbol === state.symbol && tf === state.tf && gen === state.pollGen)
    state.pollTimer = setTimeout(() => poll(symbol, tf, gen), wait);
}

export function setFeed(kind, text, title = '') {
  for (const b of [$('feedBadge'), $('hudFeed')]) {
    b.dataset.state = kind;
    b.lastElementChild.textContent = text;
    b.title = title;
  }
}

function renderStatus(st, pollMs) {
  if (!state.power) return;
  if (state.snap) state.snap.status = st;
  const fonte = st.fonteNome || st.fonte;
  const atraso = st.atrasoMin ? ` · atraso de cerca de ${st.atrasoMin} min` : '';
  if (st.simulado)
    setFeed('sim', 'Simulado, sem dados reais', st.motivoFallback || 'A fonte de dados não respondeu ou não está configurada.');
  // o selo diz só a fonte e o atraso; o detalhe técnico (falha da fonte principal, intervalo) fica no tooltip
  else
    setFeed(
      'live',
      `Ao vivo, ${fonte}${st.atrasoMin ? `, atraso de cerca de ${st.atrasoMin} min` : ''}`,
      [
        atraso ? `${fonte} entrega a cotação com cerca de ${st.atrasoMin} minutos de atraso.` : '',
        pollMs ? `Atualiza a cada ${pollMs / 1000} s.` : '',
        st.aviso || '',
      ]
        .filter(Boolean)
        .join(' '),
    );
  const aj = st.ajuste;
  $('ajusteNote').hidden = !aj;
  if (aj)
    $('ajusteNote').textContent =
      `Ajuste oficial do último pregão (${aj.contrato}, vence ${new Date(`${aj.vencimento}T12:00:00Z`).toLocaleDateString('pt-BR')}): ${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(aj.ajuste)} · brapi.dev`;
  renderClock(st.mercado);
  const ref = st.referencia ? ` ${st.referencia}` : '';
  $('marketNote').textContent =
    [st.mercado.observacao, ...st.mercado.eventos].filter(Boolean).join(' ') +
    (st.atrasoMin && !st.simulado ? ` Cotação com atraso de cerca de ${st.atrasoMin} minutos.` : '') +
    ref;
  for (const ev of st.mercado.eventos) if (!state.lastEvents?.includes(ev)) addMsg(ev, 'ia');
  state.lastEvents = st.mercado.eventos;
  checkSessoes();
}

// sessão expirou ou foi bloqueada: volta para a tela de acesso
export function handleUnauthorized(status) {
  if (status === 401) {
    stopLive();
    location.reload();
    return true;
  }
  return false;
}
