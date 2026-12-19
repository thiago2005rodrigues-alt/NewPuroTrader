import { CandleChart } from './chart.js';
import { Narrator } from './voice.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : null);

const SHORT = { 'XAU/USD': 'Ouro', 'BTC/USD': 'Bitcoin', 'EUR/USD': 'Euro', NDX: 'Nasdaq 100', 'USD/BRL': 'Dólar x real' };
const BRT = 'America/Sao_Paulo';

const state = { symbol: localStorage.getItem('npt-symbol') || 'XAU/USD', tf: localStorage.getItem('npt-tf') || 'M5', cfg: null, snap: null, es: null, history: [], lastPrice: null };
const chart = new CandleChart($('chart'));
const narrator = new Narrator();

const timeFmt = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: BRT });
const timeSecFmt = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: BRT });
const dateTimeFmt = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: BRT });

async function init() {
  state.cfg = await (await fetch('/api/config')).json();
  if (!state.cfg.symbols[state.symbol]) state.symbol = 'XAU/USD';
  if (!state.cfg.timeframes.includes(state.tf)) state.tf = 'M5';

  $('assets').innerHTML = Object.keys(state.cfg.symbols)
    .map((k) => `<button type="button" data-sym="${esc(k)}" aria-pressed="false"><b translate="no">${esc(k)}</b><span>${esc(SHORT[k] || state.cfg.symbols[k].nome)}</span></button>`)
    .join('');
  $('assets').addEventListener('click', (e) => {
    const b = e.target.closest('[data-sym]');
    if (b && b.dataset.sym !== state.symbol) switchTo(b.dataset.sym, state.tf);
  });

  $('tfs').innerHTML = state.cfg.timeframes.map((tf) => `<button type="button" data-tf="${tf}" aria-pressed="false">${tf}</button>`).join('');
  $('tfs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tf]');
    if (b && b.dataset.tf !== state.tf) switchTo(state.symbol, b.dataset.tf);
  });

  renderVoiceBtn();
  $('voiceBtn').onclick = () => {
    narrator.toggle();
    renderVoiceBtn();
    addMsg(narrator.on ? 'Narração ligada. Vou falar cada mudança no gráfico, e o chat continua aberto.' : 'Narração desligada. As mudanças continuam aparecendo aqui no chat.', 'ia');
  };
  $('chatForm').onsubmit = onChat;
  $('riskForm').onsubmit = onRisk;
  switchTo(state.symbol, state.tf);
  setInterval(loadNews, 3 * 60 * 1000);
  setInterval(() => state.status && renderClock(state.status.mercado), 60 * 1000);
}

function renderVoiceBtn() {
  const b = $('voiceBtn');
  b.setAttribute('aria-pressed', String(narrator.on));
  $('voiceLabel').textContent = narrator.on ? 'Narração ligada' : 'Narração desligada';
  $('chatMode').textContent = narrator.on ? 'Voz e texto' : 'Só texto';
  if (!narrator.supported) {
    b.disabled = true;
    b.title = 'Este navegador não tem síntese de voz. O chat continua funcionando.';
  }
}

function switchTo(symbol, tf) {
  state.symbol = symbol;
  state.tf = tf;
  localStorage.setItem('npt-symbol', symbol);
  localStorage.setItem('npt-tf', tf);
  document.querySelectorAll('#assets [data-sym]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.sym === symbol)));
  document.querySelectorAll('#tfs [data-tf]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tf === tf)));
  $('symName').innerHTML = `<span translate="no" style="font-size:15px;color:var(--ink)">${esc(symbol)}</span><span>${esc(state.cfg.symbols[symbol].nome)} · ${tf}</span>`;
  $('chatLog').innerHTML = '<p class="empty">As mudanças do gráfico aparecem aqui assim que a vela fecha.</p>';
  document.title = `${symbol} · newpurotrader`;
  state.es?.close();
  clearTimeout(state.pollTimer);
  state.snap = null;
  state.lastPrice = null;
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
  es.onerror = () => setFeed('wait', 'Reconectando…');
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
    renderStatus(s.status, s.pollMs);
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
    setFeed('sim', `Sem conexão com os dados: ${err.message}. Nova tentativa em 30 s.`);
  }
  if (symbol === state.symbol && tf === state.tf) state.pollTimer = setTimeout(() => poll(symbol, tf), wait);
}

const decimals = () => state.snap?.spec?.decimals ?? 2;
const fmt = (n) => (n == null || Number.isNaN(n) ? '—' : new Intl.NumberFormat('pt-BR', { minimumFractionDigits: decimals(), maximumFractionDigits: decimals() }).format(n));
const raw = (n) => (n == null ? '' : Number(n).toFixed(decimals()));

function renderPrice() {
  const cs = state.snap.candles;
  const lastC = cs.at(-1);
  const el = $('price');
  el.textContent = fmt(lastC.c);
  if (state.lastPrice != null && lastC.c !== state.lastPrice) {
    el.classList.remove('tick-up', 'tick-down');
    void el.offsetWidth; // reinicia a animação
    el.classList.add(lastC.c > state.lastPrice ? 'tick-up' : 'tick-down');
  }
  state.lastPrice = lastC.c;
  const ref = cs.at(-2)?.c;
  if (ref) {
    const d = ((lastC.c - ref) / ref) * 100;
    $('change').textContent = `${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(2)}% na vela`;
    $('change').className = `chg ${d >= 0 ? 'up' : 'down'}`;
  }
}

function setFeed(kind, text, title = '') {
  const b = $('feedBadge');
  b.dataset.state = kind;
  $('feedText').textContent = text;
  b.title = title;
}

function renderStatus(st, pollMs) {
  state.status = st;
  const fonte = { binance: 'Binance', twelvedata: 'Twelve Data', simulado: 'simulador' }[st.fonte] || st.fonte;
  if (st.simulado) setFeed('sim', 'Simulado, sem dados reais', st.motivoFallback || 'Configure as chaves de dados no servidor.');
  else setFeed('live', pollMs ? `Ao vivo · ${fonte} · a cada ${pollMs / 1000} s` : `Ao vivo · ${fonte}`);
  renderClock(st.mercado);
  $('marketNote').textContent = [st.mercado.observacao, ...st.mercado.eventos].join(' ');
  for (const ev of st.mercado.eventos) if (!state.lastEvents?.includes(ev)) addMsg(ev, 'ia');
  state.lastEvents = st.mercado.eventos;
}

// ---------- relógio de sessões (horário de Brasília) ----------
function tzOffsetMin(tz, date) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(date).map((x) => [x.type, x.value]));
  const asUTC = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
  return Math.round((asUTC - date.getTime()) / 60000);
}
const SESS = [
  { id: 'asia', nome: 'Ásia', tz: 'Asia/Tokyo', abre: 9 * 60, fecha: 18 * 60 },
  { id: 'londres', nome: 'Londres', tz: 'Europe/London', abre: 8 * 60, fecha: 17 * 60 },
  { id: 'novayork', nome: 'Nova York', tz: 'America/New_York', abre: 8 * 60, fecha: 17 * 60 },
];
function renderClock(mercado) {
  const now = new Date();
  const brt = tzOffsetMin(BRT, now);
  const pct = (m) => `${(((m % 1440) + 1440) % 1440) / 14.4}%`;
  const parts = [];
  for (const s of SESS) {
    const start = (((s.abre - tzOffsetMin(s.tz, now) + brt) % 1440) + 1440) % 1440;
    const len = s.fecha - s.abre;
    const on = mercado.sessions.find((x) => x.id === s.id)?.ativa ? ' on' : '';
    const lane = SESS.indexOf(s);
    const top = lane * 11 + 3;
    const pieces = start + len > 1440 ? [[start, 1440 - start], [0, start + len - 1440]] : [[start, len]];
    parts.push(`<span class="track" style="top:${top}px"></span>`);
    pieces.forEach(([a, l]) => parts.push(`<span class="seg-s${on}" style="top:${top}px;left:${pct(a)};width:${l / 14.4}%"></span>`));
    const hh = (m) => `${Math.floor(m / 60) % 24}h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`;
    // rótulo fora da barra, do lado com mais espaço
    const center = (start + len / 2) % 1440;
    const lblLeft = start + len <= 1440 && center < 720 ? `left:calc(${pct(start + len)} + 4px)` : `right:calc(${100 - start / 14.4}% + 4px)`;
    parts.push(`<span class="lbl${on}" style="top:${top - 2}px;${lblLeft}">${s.nome} ${hh(start)}–${hh(start + len)}</span>`);
  }
  const nowMin = (((now.getUTCHours() * 60 + now.getUTCMinutes() + brt) % 1440) + 1440) % 1440;
  const ativas = mercado.sessions.filter((s) => s.ativa).map((s) => s.nome);
  $('clock').setAttribute('aria-label', `Sessões em horário de Brasília. Agora ${timeFmt.format(now)}. ${ativas.length ? `Abertas: ${ativas.join(', ')}.` : 'Nenhuma sessão principal aberta.'}`);
  $('clock').innerHTML = `${parts.join('')}<span class="now" style="left:${pct(nowMin)}"></span><span class="hours" aria-hidden="true"><span>0h</span><span>6h</span><span>12h</span><span>18h</span><span>24h</span></span>`;
}

// ---------- leitura ----------
const VIES = { comprador: 'Viés comprador', vendedor: 'Viés vendedor', neutro: 'Sem viés claro' };
const LADO = { compra: 'Compra', venda: 'Venda', aguardar: 'Aguardar' };

function renderAnalysis(a) {
  renderPrice();
  if (!a?.pronto) { $('biasLabel').textContent = a?.motivo || 'Carregando…'; return; }
  const { score, vies, fatores } = a.confluencia;
  $('biasLabel').textContent = VIES[vies];
  $('biasLabel').className = `bias-label ${vies === 'comprador' ? 'up' : vies === 'vendedor' ? 'down' : ''}`;
  $('biasScore').textContent = `${score > 0 ? '+' : score < 0 ? '−' : ''}${Math.abs(score)} de 100`;
  $('biasBar').style.left = `calc(${(score + 100) / 2}% - 1.5px)`;
  const lastClosed = state.snap.candles.at(-2);
  $('readWhen').textContent = lastClosed ? `vela das ${timeFmt.format(new Date(lastClosed.t * 1000))}` : '';
  const facts = [
    ['Estrutura', a.estrutura.tendencia],
    ['RSI 14', a.rsi?.toFixed(1)],
    ['Variação média (ATR)', fmt(a.atr)],
    ['Médias 20 / 50', `${fmt(a.ema20)} / ${fmt(a.ema50)}`],
    ['Padrão de vela', a.padroes.map((p) => p.nome).join(', ') || 'nenhum'],
    ['Divergência', a.divergencia ? `de ${a.divergencia.tipo}` : 'nenhuma'],
  ];
  $('facts').innerHTML = facts.map(([k, v]) => `<div><dt>${k}</dt><dd title="${esc(v)}">${esc(v)}</dd></div>`).join('');
  $('biasWhy').textContent = `${fatores.length} sinais considerados. A pontuação mostra quantos concordam, não a chance de acerto.`;
  $('biasWhy').title = fatores.map((f) => `${f.peso > 0 ? '+' : ''}${f.peso} ${f.texto}`).join('\n');

  $('scenarios').innerHTML = a.cenarios.map((c, i) => `
    <article class="scn${c.favorecido ? ' fav' : ''}" data-lado="${c.lado}">
      <div class="t"><span>${esc(c.titulo)}</span><span class="tag">${c.favorecido ? 'Favorecido · ' : ''}${LADO[c.lado]}</span></div>
      <p>${esc(c.gatilho)}</p>
      ${c.entrada ? `<div class="lv"><span>Entrada<b>${fmt(c.entrada)}</b></span><span>Stop<b>${fmt(c.stop)}</b></span><span>Alvo<b>${fmt(c.alvo)}</b></span><span>Risco:retorno<b>1:${String(c.rr).replace('.', ',')}</b></span></div>
      <p>${esc(c.invalidacao)}</p>
      <button type="button" class="link-btn" data-use="${i}">Levar para a calculadora</button>` : ''}
    </article>`).join('');
  $('scenarios').querySelectorAll('[data-use]').forEach((b) => (b.onclick = () => {
    const c = a.cenarios[+b.dataset.use];
    const f = $('riskForm');
    f.entrada.value = raw(c.entrada); f.stop.value = raw(c.stop); f.alvo.value = raw(c.alvo);
    f.closest('details').open = true;
    f.saldo.focus();
  }));
}

function addMsg(texto, who = 'ia', t = Date.now(), speak = true) {
  const log = $('chatLog');
  log.querySelector('.empty')?.remove();
  const d = document.createElement('div');
  d.className = `msg ${who}`;
  d.innerHTML = `<time datetime="${new Date(t).toISOString()}">${who === 'user' ? 'Você · ' : ''}${timeSecFmt.format(new Date(t))}</time>${esc(texto)}`;
  log.append(d);
  while (log.children.length > 120) log.firstChild.remove();
  log.scrollTop = log.scrollHeight;
  if (who === 'ia' && speak) narrator.speak(texto);
}

async function onChat(e) {
  e.preventDefault();
  const input = $('chatInput');
  const q = input.value.trim();
  if (!q) return input.focus();
  input.value = '';
  addMsg(q, 'user');
  state.history.push({ role: 'user', texto: q });
  try {
    const r = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pergunta: q, symbol: state.symbol, tf: state.tf, historico: state.history.slice(-6) }) });
    const d = await r.json();
    const txt = d.texto || d.erro;
    addMsg(txt, 'ia');
    state.history.push({ role: 'assistant', texto: txt });
  } catch (err) {
    addMsg(`A pergunta não chegou ao servidor (${err.message}). Verifique a conexão e envie de novo.`, 'ia', Date.now(), false);
  }
}

async function onRisk(e) {
  e.preventDefault();
  const f = new FormData(e.target);
  const body = Object.fromEntries(f.entries());
  body.symbol = state.symbol;
  const out = $('riskOut');
  out.textContent = 'Calculando…';
  const r = await fetch('/api/risk', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json();
  const money = (v) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: d.moeda || 'USD' }).format(v);
  out.innerHTML = d.erro
    ? `<span class="warn">${esc(d.erro)}</span>`
    : `<div class="big">${String(d.lotes).replace('.', ',')} lote${d.lotes === 1 ? '' : 's'}</div>
       <div class="muted">Risco de ${money(d.riscoReal)} (limite ${money(d.riscoValor)})${d.rr ? `, risco:retorno 1:${String(d.rr).replace('.', ',')}, ganho no alvo ${money(d.ganhoPotencial)}` : ''}.</div>
       ${d.aviso ? `<p class="warn">${esc(d.aviso)}</p>` : ''}
       <p class="muted" style="font-size:12px;margin-top:4px">1 lote = ${esc(d.lote)}. O tamanho do contrato muda entre corretoras.</p>`;
}

// ---------- notícias ----------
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
  return { porHorizonte, geral, leitura: geral > 0.15 ? 'O noticiário pressiona para alta' : geral < -0.15 ? 'O noticiário pressiona para baixa' : 'O noticiário está dividido' };
}

// Cada horizonte é uma requisição separada: assim cada um fica no cache pelo tempo certo (ao vivo 3 min, 1 ano 24 h).
async function loadNews() {
  const symbol = state.symbol;
  $('newsInfo').textContent = 'Atualizando…';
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
    $('newsInfo').textContent = `As notícias não carregaram (${err.message}). Nova tentativa em 3 minutos.`;
  }
}

const DIR = { alta: ['up', 'Pressiona alta'], baixa: ['down', 'Pressiona baixa'], neutro: ['muted', 'Sem direção'] };

function renderNews({ horizontes, termometro }) {
  const anyExample = HORIZ.some((k) => horizontes[k].exemplo);
  $('newsInfo').textContent = `${anyExample ? 'Quadros marcados como exemplo ainda não têm fonte de notícia configurada. ' : ''}Atualizado às ${timeFmt.format(new Date())}.`;
  const panel = (h) => `
    <section class="np" aria-label="Notícias: ${esc(h.nome)}">
      <div class="np-head"><h3 style="color:var(--ink);font-size:13.5px">${esc(h.nome)}</h3><small>${h.exemplo ? 'exemplo' : `${h.itens.length} notícias`}</small></div>
      <ul class="np-list">${h.itens.map((n) => {
        const [cls, label] = DIR[n.direcao];
        const title = safeUrl(n.url) ? `<a href="${esc(safeUrl(n.url))}" target="_blank" rel="noopener noreferrer">${esc(n.titulo)}</a>` : `<strong>${esc(n.titulo)}</strong>`;
        return `<li class="ni">${title}
          <div class="meta">
            <span class="impact" data-n="${n.nivel}" title="Impacto ${n.nivel.toLowerCase()} (${n.impacto} de 100)"><i style="--w:${n.impacto}%"></i>${n.impacto}</span>
            <span class="dir ${cls}">${label}</span>
            <span>${esc(n.fonte)}</span>
            <time datetime="${new Date(n.t).toISOString()}">${dateTimeFmt.format(new Date(n.t))}</time>
          </div>
          <p class="why">${esc(n.porque)}</p></li>`;
      }).join('') || '<li class="empty">Nenhuma notícia relevante neste período.</li>'}</ul>
    </section>`;
  const bar = (v) => {
    const w = Math.min(50, Math.abs(v) * 50);
    return `<span class="dbar"><i style="${v >= 0 ? `left:50%;width:${w}%;background:var(--up)` : `right:50%;width:${w}%;background:var(--down)`}"></i></span>`;
  };
  const sign = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(2).replace('.', ',')}`;
  const thermo = `
    <section class="np thermo" aria-label="Termômetro do noticiário">
      <div class="np-head"><h3 style="color:var(--ink);font-size:13.5px">Termômetro</h3></div>
      <p class="verdict ${termometro.geral > 0.15 ? 'up' : termometro.geral < -0.15 ? 'down' : ''}">${esc(termometro.leitura)}</p>
      ${HORIZ.map((k) => `<div class="trow"><span>${esc(horizontes[k].nome.replace(/ \(.*\)/, ''))}</span>${bar(termometro.porHorizonte[k])}<b>${sign(termometro.porHorizonte[k])}</b></div>`).join('')}
      <p>De −1 (pressão de baixa) a +1 (pressão de alta), ponderado pelo impacto. Notícia recente pesa mais. Quando o termômetro e o viés do gráfico concordam, o cenário fica mais forte.</p>
    </section>`;
  $('newsGrid').innerHTML = HORIZ.map((k) => panel(horizontes[k])).join('') + thermo;
}

init();
document.fonts?.ready.then(() => chart.draw());
