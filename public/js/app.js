import { CandleChart } from './chart.js';
import { Narrator } from './voice.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : null);

const state = { symbol: localStorage.getItem('npt-symbol') || 'XAU/USD', tf: localStorage.getItem('npt-tf') || 'M5', cfg: null, snap: null, es: null, history: [] };
const chart = new CandleChart($('chart'));
const narrator = new Narrator();

async function init() {
  state.cfg = await (await fetch('/api/config')).json();
  const sel = $('symbol');
  for (const [k, v] of Object.entries(state.cfg.symbols)) sel.add(new Option(`${k} · ${v.nome}`, k));
  if (!state.cfg.symbols[state.symbol]) state.symbol = 'XAU/USD';
  sel.value = state.symbol;
  sel.onchange = () => switchTo(sel.value, state.tf);

  const tfs = $('tfs');
  for (const tf of state.cfg.timeframes) {
    const b = document.createElement('button');
    b.textContent = tf;
    b.onclick = () => switchTo(state.symbol, tf);
    b.dataset.tf = tf;
    tfs.append(b);
  }
  renderVoiceBtn();
  $('voiceBtn').onclick = () => { narrator.toggle(); renderVoiceBtn(); addMsg(narrator.on ? 'Voz ligada: vou narrar o que acontecer no gráfico. O chat continua funcionando.' : 'Voz desligada: modo chat ao vivo.', 'ia'); };
  $('chatForm').onsubmit = onChat;
  $('riskForm').onsubmit = onRisk;
  switchTo(state.symbol, state.tf);
  setInterval(loadNews, 3 * 60 * 1000);
}

function renderVoiceBtn() {
  $('voiceBtn').textContent = narrator.on ? '🔊 Voz ligada' : '🔇 Modo chat';
  $('voiceBtn').setAttribute('aria-pressed', String(narrator.on));
  $('chatMode').textContent = narrator.on ? '(voz + chat)' : '(chat)';
  if (!narrator.supported) $('voiceBtn').title = 'Seu navegador não tem síntese de voz';
}

function switchTo(symbol, tf) {
  state.symbol = symbol;
  state.tf = tf;
  localStorage.setItem('npt-symbol', symbol);
  localStorage.setItem('npt-tf', tf);
  document.querySelectorAll('#tfs button').forEach((b) => b.classList.toggle('on', b.dataset.tf === tf));
  $('symName').textContent = `${symbol} · ${tf}`;
  $('chatLog').innerHTML = '';
  state.es?.close();
  clearTimeout(state.pollTimer);
  state.snap = null;
  state.seen = new Set();
  loadNews();
  if (state.cfg.modo === 'polling') return poll(symbol, tf);
  const es = new EventSource(`/api/stream?symbol=${encodeURIComponent(symbol)}&tf=${tf}`);
  state.es = es;
  es.addEventListener('snapshot', (e) => {
    const s = JSON.parse(e.data);
    state.snap = s;
    chart.setData(s.candles, s.analysis, s.spec.decimals);
    renderAnalysis(s.analysis);
    renderStatus(s.status);
    s.narration.forEach((m) => addMsg(m.texto, 'ia', m.t, false));
  });
  es.addEventListener('tick', (e) => {
    const { candle } = JSON.parse(e.data);
    if (!state.snap || !candle) return;
    const cs = state.snap.candles;
    if (cs.at(-1)?.t === candle.t) cs[cs.length - 1] = candle;
    else cs.push(candle);
    chart.setData(cs);
    renderPrice();
  });
  es.addEventListener('analysis', (e) => {
    if (!state.snap) return;
    state.snap.analysis = JSON.parse(e.data);
    chart.setData(state.snap.candles, state.snap.analysis);
    renderAnalysis(state.snap.analysis);
  });
  es.addEventListener('narration', (e) => {
    const m = JSON.parse(e.data);
    addMsg(m.texto, 'ia', m.t);
  });
  es.addEventListener('status', (e) => renderStatus(JSON.parse(e.data)));
  es.onerror = () => { $('feedBadge').textContent = 'reconectando…'; $('feedBadge').className = 'badge'; };
}

// Modo Vercel: sem processo contínuo no servidor, o navegador pede um snapshot a cada pollMs.
async function poll(symbol, tf) {
  let wait = 30000;
  try {
    const r = await fetch(`/api/snapshot?symbol=${encodeURIComponent(symbol)}&tf=${tf}`);
    const s = await r.json();
    if (symbol !== state.symbol || tf !== state.tf) return;
    if (s.erro) throw new Error(s.erro);
    state.snap = s;
    chart.setData(s.candles, s.analysis, s.spec.decimals);
    renderAnalysis(s.analysis);
    renderStatus(s.status);
    $('feedBadge').title = `${s.status.motivoFallback || ''} Atualiza a cada ${s.pollMs / 1000}s.`.trim();
    const first = state.seen.size === 0;
    for (const m of s.narration) {
      if (state.seen.has(m.id)) continue;
      state.seen.add(m.id);
      // o resumo só é falado ao abrir o ativo; depois, só o que mudou
      if (m.tipo === 'resumo' && !first) continue;
      addMsg(m.texto, 'ia', Date.now());
    }
    wait = s.pollMs;
  } catch (err) {
    $('feedBadge').textContent = `erro: ${err.message}`;
    $('feedBadge').className = 'badge sim';
  }
  if (symbol === state.symbol && tf === state.tf) state.pollTimer = setTimeout(() => poll(symbol, tf), wait);
}

const fmt = (n) => (n == null ? '-' : Number(n).toFixed(state.snap?.spec?.decimals ?? 2));

function renderPrice() {
  const cs = state.snap.candles;
  const lastC = cs.at(-1);
  $('price').textContent = fmt(lastC.c);
  const ref = cs.at(-2)?.c;
  if (ref) {
    const d = ((lastC.c - ref) / ref) * 100;
    $('change').textContent = `${d >= 0 ? '+' : ''}${d.toFixed(2)}% na vela`;
    $('change').className = `chg ${d >= 0 ? 'up' : 'down'}`;
  }
}

function renderStatus(st) {
  const b = $('feedBadge');
  b.textContent = st.simulado ? 'SIMULADO · sem dados reais' : `AO VIVO · ${st.fonte}`;
  b.className = `badge ${st.simulado ? 'sim' : 'live'}`;
  b.title = st.motivoFallback || '';
  $('sessions').innerHTML = st.mercado.sessions.map((s) => `<span class="${s.ativa ? 'on' : ''}" title="${s.ativa ? `fecha em ${s.minAteFechar} min` : s.minAteAbrir ? `abre em ${s.minAteAbrir} min` : 'fechada'}">${esc(s.nome)}</span>`).join('');
  $('marketNote').textContent = [st.mercado.observacao, ...st.mercado.eventos].join(' · ');
  for (const ev of st.mercado.eventos) if (!state.lastEvents?.includes(ev)) addMsg(ev, 'ia');
  state.lastEvents = st.mercado.eventos;
}

function renderAnalysis(a) {
  renderPrice();
  if (!a?.pronto) { $('biasLabel').textContent = a?.motivo || 'Carregando…'; return; }
  const { score, vies, fatores } = a.confluencia;
  $('biasLabel').textContent = `Viés ${vies}`;
  $('biasLabel').className = `bias-label ${vies === 'comprador' ? 'up' : vies === 'vendedor' ? 'down' : ''}`;
  $('biasBar').style.left = `calc(${(score + 100) / 2}% - 2px)`;
  $('biasWhy').textContent = `Confluência ${score} (−100 a +100). Mede quantos fatores concordam; não é probabilidade.`;
  $('facts').innerHTML = [
    ['Estrutura', a.estrutura.tendencia], ['RSI(14)', a.rsi?.toFixed(1)], ['ATR(14)', fmt(a.atr)], ['EMA20 / 50', `${fmt(a.ema20)} / ${fmt(a.ema50)}`],
    ['Padrão', a.padroes.map((p) => p.nome).join(', ') || '—'], ['Divergência', a.divergencia?.tipo || '—'],
  ].map(([k, v]) => `<div>${k}: <b>${esc(v)}</b></div>`).join('') + `<div style="grid-column:span 2" title="${esc(fatores.map((f) => `${f.peso > 0 ? '+' : ''}${f.peso} ${f.texto}`).join('\n'))}">Fatores: <b>${fatores.length}</b> (passe o mouse)</div>`;
  $('scenarios').innerHTML = a.cenarios.map((c) => `
    <div class="scn ${c.favorecido ? 'fav' : ''}">
      <div class="t"><span>${esc(c.titulo)}</span><span class="tag ${c.lado}">${c.favorecido ? '★ ' : ''}${c.lado}</span></div>
      <div>${esc(c.gatilho)}</div>
      ${c.entrada ? `<div class="lv">Entrada ${fmt(c.entrada)} · Stop ${fmt(c.stop)} · Alvo ${fmt(c.alvo)} · R:R ${c.rr}</div><div class="lv">${esc(c.invalidacao)}</div>
      <button class="btn ghost" data-use='${JSON.stringify({ e: c.entrada, s: c.stop, a: c.alvo })}' style="margin-top:6px;padding:3px 8px;font-size:11px">Usar na calculadora</button>` : ''}
    </div>`).join('');
  $('scenarios').querySelectorAll('[data-use]').forEach((b) => (b.onclick = () => {
    const v = JSON.parse(b.dataset.use);
    const f = $('riskForm');
    f.entrada.value = fmt(v.e); f.stop.value = fmt(v.s); f.alvo.value = fmt(v.a);
  }));
}

function addMsg(texto, who = 'ia', t = Date.now(), speak = true) {
  const log = $('chatLog');
  const d = document.createElement('div');
  d.className = `msg ${who}`;
  const time = new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  d.innerHTML = `<time>${time}</time>${esc(texto)}`;
  log.append(d);
  while (log.children.length > 120) log.firstChild.remove();
  log.scrollTop = log.scrollHeight;
  if (who === 'ia' && speak) narrator.speak(texto);
}

async function onChat(e) {
  e.preventDefault();
  const q = $('chatInput').value.trim();
  if (!q) return;
  $('chatInput').value = '';
  addMsg(q, 'user');
  state.history.push({ role: 'user', texto: q });
  try {
    const r = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pergunta: q, symbol: state.symbol, tf: state.tf, historico: state.history.slice(-6) }) });
    const d = await r.json();
    const txt = d.texto || d.erro;
    addMsg(txt, 'ia');
    state.history.push({ role: 'assistant', texto: txt });
  } catch (err) {
    addMsg(`Erro no chat: ${err.message}`, 'ia');
  }
}

async function onRisk(e) {
  e.preventDefault();
  const f = new FormData(e.target);
  const body = Object.fromEntries(f.entries());
  body.symbol = state.symbol;
  const r = await fetch('/api/risk', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json();
  $('riskOut').innerHTML = d.erro
    ? `<span class="warn">${esc(d.erro)}</span>`
    : `<b>${d.lotes} lote(s)</b> (${esc(d.lote)}) · risco ${d.riscoReal} ${d.moeda} de ${d.riscoValor} permitidos${d.rr ? ` · R:R ${d.rr} · ganho potencial ${d.ganhoPotencial} ${d.moeda}` : ''}${d.aviso ? `<div class="warn">${esc(d.aviso)}</div>` : ''}<div style="color:var(--mut);font-size:11px">Valor do contrato varia por corretora. Confira na sua plataforma.</div>`;
}

const HORIZ = ['aovivo', '7d', '1m', '6m', '1a'];
const PESO_H = { aovivo: 1, '7d': 0.8, '1m': 0.6, '6m': 0.4, '1a': 0.3 };

// mesma conta de server/news/impact.js → consolidate()
function consolidate(horizontes) {
  const porHorizonte = {};
  let total = 0;
  let peso = 0;
  for (const k of HORIZ) {
    const items = horizontes[k].itens;
    const s = items.reduce((a, n) => a + (n.direcao === 'alta' ? 1 : n.direcao === 'baixa' ? -1 : 0) * n.impacto, 0);
    const w = items.reduce((a, n) => a + n.impacto, 0) || 1;
    porHorizonte[k] = Number((s / w).toFixed(2));
    total += porHorizonte[k] * PESO_H[k];
    peso += PESO_H[k];
  }
  const geral = Number((total / peso).toFixed(2));
  return { porHorizonte, geral, leitura: geral > 0.15 ? 'Noticiário pressiona para ALTA' : geral < -0.15 ? 'Noticiário pressiona para BAIXA' : 'Noticiário misto / sem direção' };
}

// Cada horizonte é uma requisição separada: assim cada um fica no cache pelo tempo certo (ao vivo 3 min, 1 ano 24 h).
async function loadNews() {
  const symbol = state.symbol;
  $('newsInfo').textContent = 'atualizando…';
  try {
    const list = await Promise.all(HORIZ.map(async (h) => {
      const d = await (await fetch(`/api/news?symbol=${encodeURIComponent(symbol)}&h=${h}`)).json();
      if (d.erro) throw new Error(d.erro);
      return [h, d];
    }));
    if (symbol !== state.symbol) return;
    const horizontes = Object.fromEntries(list);
    renderNews({ horizontes, termometro: consolidate(horizontes) });
  } catch (err) {
    $('newsInfo').textContent = `erro: ${err.message}`;
  }
}

function renderNews({ horizontes, termometro }) {
  const order = ['aovivo', '7d', '1m', '6m', '1a'];
  const anyExample = order.some((k) => horizontes[k].exemplo);
  $('newsInfo').textContent = `${anyExample ? 'Alguns quadros usam EXEMPLOS (faltam chaves de notícia). ' : ''}Atualizado ${new Date().toLocaleTimeString('pt-BR')}`;
  const panel = (h) => `
    <div class="card np">
      <div class="np-head"><h2>${esc(h.nome)}</h2><small>${h.itens.length} itens${h.exemplo ? ' · exemplo' : ''}</small></div>
      <div class="np-list">${h.itens.map((n) => `
        <div class="ni">
          ${safeUrl(n.url) ? `<a href="${esc(safeUrl(n.url))}" target="_blank" rel="noopener noreferrer">${esc(n.titulo)}</a>` : `<b>${esc(n.titulo)}</b>`}
          <div class="meta"><span class="imp ${n.nivel}">${n.nivel} ${n.impacto}</span><span class="${n.direcao === 'alta' ? 'up' : n.direcao === 'baixa' ? 'down' : ''}">${n.direcao === 'alta' ? '▲ alta' : n.direcao === 'baixa' ? '▼ baixa' : '• neutro'}</span><span>${esc(n.fonte)}</span><span>${new Date(n.t).toLocaleString('pt-BR')}</span></div>
          ${n.resumo ? `<div class="why">${esc(n.resumo.slice(0, 220))}${n.resumo.length > 220 ? '…' : ''}</div>` : ''}
          <div class="why">${esc(n.porque)}</div>
        </div>`).join('') || '<small>Nenhuma notícia relevante.</small>'}
      </div>
    </div>`;
  const thermo = `
    <div class="card np thermo">
      <div class="np-head"><h2>Termômetro consolidado</h2></div>
      <div class="big ${termometro.geral > 0.15 ? 'up' : termometro.geral < -0.15 ? 'down' : ''}">${esc(termometro.leitura)}</div>
      ${order.map((k) => `<div class="row"><span>${esc(horizontes[k].nome)}</span><b class="${termometro.porHorizonte[k] > 0.15 ? 'up' : termometro.porHorizonte[k] < -0.15 ? 'down' : ''}">${termometro.porHorizonte[k] > 0 ? '+' : ''}${termometro.porHorizonte[k]}</b></div>`).join('')}
      <p style="color:var(--mut);font-size:12px">Escala −1 (pressão de baixa) a +1 (pressão de alta), ponderada pelo impacto. Notícia recente pesa mais. Compare com o viés técnico: quando os dois concordam, o cenário tem mais confluência.</p>
    </div>`;
  $('newsGrid').innerHTML = order.map((k) => panel(horizontes[k])).join('') + thermo;
}

init();
