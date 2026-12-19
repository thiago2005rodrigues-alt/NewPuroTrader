// Fase 4: barra Operar agora (favoritos e atalhos), mercados abertos, ferramentas do gráfico, alertas,
// visão multi-tempo, tela cheia, PNG, diário e texto maior.
import { normalizeFavs, toggleFav, humanMinutes, deepLink } from './prefs.js';
import { forcaSinal } from './explica.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const store = window.localStorage;
const HIGHER = { M1: 'M15', M5: 'H1', M15: 'H4', H1: 'D1', H4: 'D1', D1: null };
const VIES = { comprador: ['up', 'comprador'], vendedor: ['down', 'vendedor'], neutro: ['', 'sem viés'] };

let C = null;
const T = { favs: [], mercados: null, alerts: {}, mtfTimer: null, diario: null, usuario: 'local' };
const key = (k) => `npt-${T.usuario}-${k}`;
const load = (k, d) => {
  try {
    return JSON.parse(store.getItem(key(k)) || 'null') ?? d;
  } catch {
    return d;
  }
};
const syncTimers = {};
function save(k, v) {
  store.setItem(key(k), JSON.stringify(v));
  clearTimeout(syncTimers[k]);
  syncTimers[k] = setTimeout(() => C.api(`/api/dados/${k}`, { method: 'POST', body: { valor: v } }).catch(() => {}), 3000);
}

export function initTools(ctx) {
  C = ctx;
  T.usuario = ctx.usuario || 'local';
  T.favs = normalizeFavs(load('favoritos', null), C.state.cfg.plataformas);
  T.alerts = load('alertas', {});
  T.diario = load('diario', { versao: 1, notas: {} });
  setupFavs();
  setupShortcuts();
  setupChartTools();
  setupFont();
  $('openNowBtn').onclick = openNowDialog;
  $('shortcutsBtn').onclick = () => $('shortcutsDlg').showModal();
  refreshMarkets();
  setInterval(refreshMarkets, 60e3);
  C.chart.onHover = renderOhlc;
  C.chart.onDrawingsChange = (list) => {
    const all = load('desenhos', {});
    all[C.state.symbol] = list;
    save('desenhos', all);
  };
}

// ---------- favoritos ----------
function setupFavs() {
  $('favToggle').onclick = () => {
    T.favs = toggleFav(T.favs, { p: C.state.platform, s: C.state.symbol, tf: C.state.tf });
    save('favoritos', T.favs);
    renderFavs();
  };
  renderFavs();
}
// favorito abre na tela de gráfico atual (Painel, Mercado ou Mesa); nas outras, na Mesa
const telaGrafico = () => (['painel', 'mercado', 'mesa'].includes(C?.state?.view) ? C.state.view : 'mesa');
export function renderFavs() {
  if (!C) return;
  const st = C.state;
  $('favBar').innerHTML = T.favs.length
    ? T.favs.map((f, i) => `<a class="fav-chip" href="${esc(deepLink({ p: f.p, s: f.s, tf: f.tf, view: telaGrafico() }))}" ${f.p === st.platform && f.s === st.symbol && f.tf === st.tf ? 'aria-current="true"' : ''}><kbd>${i + 1}</kbd><span translate="no">${esc(f.s)}</span><small>${esc(f.tf)}</small></a>`).join('')
    : '<span class="muted small">Sem favoritos. Use Favoritar para fixar o ativo e o tempo gráfico atuais.</span>';
  const fav = T.favs.some((f) => f.p === st.platform && f.s === st.symbol && f.tf === st.tf);
  $('favToggle').setAttribute('aria-pressed', String(fav));
  $('favToggle').lastElementChild.textContent = fav ? 'Favorito' : 'Favoritar';
  $('favToggle').setAttribute('aria-label', fav ? `Remover ${st.symbol} ${st.tf} dos favoritos` : `Favoritar ${st.symbol} ${st.tf}`);
}

// ---------- atalhos ----------
function setupShortcuts() {
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = document.activeElement?.tagName;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) || document.activeElement?.isContentEditable) return;
    if (document.querySelector('dialog[open]') && e.key !== 'Escape') return;
    const k = e.key;
    if (/^[1-9]$/.test(k) && T.favs[+k - 1]) {
      location.hash = deepLink({ ...T.favs[+k - 1], view: telaGrafico() });
      e.preventDefault();
    } else if (k === '?') {
      $('shortcutsDlg').showModal();
      e.preventDefault();
    } else if (k === 'p' || k === 'P') location.hash = '#/painel';
    else if (k === 'm' || k === 'M') location.hash = '#/mercado';
    else if (k === 'n' || k === 'N') location.hash = '#/noticias';
    else if (k === 'f' || k === 'F') toggleFullscreen();
    else if ('hHtTrRuUaA'.includes(k) && k.length === 1) setTool({ h: 'hline', t: 'trend', r: 'rect', u: 'ruler', a: 'analise' }[k.toLowerCase()]);
    else if (k === 'Escape' && C.chart.tool) setTool(null);
  });
}

// ---------- mercados abertos ----------
async function refreshMarkets() {
  const r = await fetch('/api/mercados').then((x) => x.json()).catch(() => null);
  if (!r?.ativos) return;
  T.mercados = r;
  // B3: preço de todos os chips numa chamada só ao servidor (que faz uma única consulta à brapi por minuto)
  if (C.state.platform === 'b3' && C.state.power) {
    const q = await fetch('/api/cotacoes').then((x) => (x.ok ? x.json() : null)).catch(() => null);
    T.cotacoes = q?.itens || {};
  } else T.cotacoes = {};
  decorateAssets();
}
export const refreshChips = () => refreshMarkets();
export const getMercados = () => T.mercados;
export const isFav = (p, s) => T.favs.some((f) => f.p === p && f.s === s);
export function toggleFavorito(p, s, tf) {
  const ja = T.favs.find((f) => f.p === p && f.s === s);
  T.favs = ja ? T.favs.filter((f) => f !== ja) : toggleFav(T.favs, { p, s, tf });
  save('favoritos', T.favs);
  renderFavs();
}
export const notasDiario = () => T.diario?.notas || {};
export function decorateAssets() {
  if (!T.mercados) return;
  const plat = C.state.platform;
  for (const b of document.querySelectorAll('#assets [data-sym]')) {
    const m = T.mercados.ativos.find((a) => a.plataforma === plat && a.symbol === b.dataset.sym);
    if (!m) continue;
    b.querySelector('.mk')?.remove();
    b.querySelector('small')?.remove();
    b.querySelector('.qt')?.remove();
    const q = T.cotacoes?.[b.dataset.sym];
    if (q) {
      const qt = document.createElement('span');
      qt.className = `qt num ${q.varPct > 0 ? 'up' : q.varPct < 0 ? 'down' : ''}`;
      qt.textContent = `${C.fmtPrice(b.dataset.sym, q.preco)}${q.varPct == null ? '' : ` ${q.varPct >= 0 ? '+' : '−'}${Math.abs(q.varPct).toFixed(2).replace('.', ',')}%`}`;
      if (q.referencia) qt.title = 'Referência à vista, não é a cotação do contrato futuro.';
      b.append(qt);
    }
    const dot = document.createElement('span');
    dot.className = `mk${m.aberto ? ' on' : ''}`;
    dot.setAttribute('aria-hidden', 'true');
    b.querySelector('b').after(dot);
    const sm = document.createElement('small');
    sm.textContent = m.minutosAteMudar == null ? 'aberto 24 h' : `${m.aberto ? 'fecha' : 'abre'} em ${humanMinutes(m.minutosAteMudar)}`;
    b.append(sm);
    b.setAttribute('aria-label', `${b.dataset.sym}, ${m.aberto ? 'aberto' : 'fechado'}${m.sessoes.length ? `, sessão ${m.sessoes.join(' e ')}` : ''}, ${sm.textContent}`);
  }
}
function openNowDialog() {
  const list = $('openNowList');
  const abertos = (T.mercados?.ativos || []).filter((a) => a.aberto && C.state.cfg.plataformas.some((p) => p.id === a.plataforma && p.ativos.some((x) => x.symbol === a.symbol)));
  abertos.sort((a, b) => b.liquidez - a.liquidez);
  const nomeP = (id) => C.state.cfg.plataformas.find((p) => p.id === id)?.nome || id;
  list.innerHTML = abertos.length
    ? abertos.map((a) => `<li class="${a.destaque ? 'hot' : ''}"><button type="button" data-p="${esc(a.plataforma)}" data-s="${esc(a.symbol)}"><b>${esc(a.symbol)} · ${esc(a.nome)}</b><span>${a.destaque ? 'Mais liquidez agora' : ''}</span><small>${esc(nomeP(a.plataforma))} · ${a.sessoes.length ? `sessão ${esc(a.sessoes.join(' e '))}` : 'sem sessão principal'} · ${a.minutosAteMudar == null ? 'aberto 24 h' : `fecha em ${humanMinutes(a.minutosAteMudar)}`}</small></button></li>`).join('')
    : '<li class="muted">Nada aberto agora. Cripto abre 24 horas.</li>';
  list.querySelectorAll('button').forEach((b) => (b.onclick = () => {
    $('openNowDlg').close();
    location.hash = deepLink({ p: b.dataset.p, s: b.dataset.s, tf: C.state.tf, view: telaGrafico() });
  }));
  $('openNowDlg').showModal();
}

// ---------- ferramentas do gráfico ----------
let parecerMod = null;
// "Minha análise" carrega o módulo do parecer só quando é aberta
export async function abrirAnalise() {
  parecerMod ||= await import('./parecer.js');
  parecerMod.init(C);
  $('parecerCard').hidden = false;
  requestAnimationFrame(() => C.chart.resize());
  return parecerMod;
}
export const resumoParecer = () => parecerMod?.resumoParecer() || null;

function setTool(tool) {
  const next = C.chart.tool === tool ? null : tool;
  C.chart.setTool(next);
  document.querySelectorAll('[data-tool]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tool === next)));
  // na Mesa, "Minha análise" marca os níveis da boleta (o parecer sai pela própria boleta)
  if (next === 'analise' && C.state.view !== 'mesa') abrirAnalise();
}
function setupChartTools() {
  document.querySelectorAll('[data-tool]').forEach((b) => (b.onclick = () => setTool(b.dataset.tool)));
  $('clearDraw').onclick = () => {
    if (C.chart.drawings.length && !confirm(`Apagar os desenhos de ${C.state.symbol}?`)) return;
    C.chart.clearDrawings();
  };
  const alertPop = (open) => {
    $('alertForm').hidden = !open;
    $('alertBtn').setAttribute('aria-expanded', String(open));
    if (open) $('alertPrice').focus();
  };
  $('alertBtn').onclick = () => alertPop($('alertForm').hidden);
  $('alertForm').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      alertPop(false);
      $('alertBtn').focus();
    }
  });
  document.addEventListener('pointerdown', (e) => {
    if (!$('alertForm').hidden && !e.target.closest('#alertForm, #alertBtn')) alertPop(false);
  });
  $('alertForm').onsubmit = (e) => {
    e.preventDefault();
    const v = Number($('alertPrice').value);
    const preco = C.state.snap?.candles?.at(-1)?.c;
    if (!(v > 0) || preco == null) return;
    const list = T.alerts[C.state.symbol] || [];
    list.push({ preco: v, direcao: v >= preco ? 'acima' : 'abaixo', criado: Date.now() });
    T.alerts[C.state.symbol] = list.slice(-10);
    save('alertas', T.alerts);
    $('alertPrice').value = '';
    alertPop(false);
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
    renderAlerts();
  };
  $('fsBtn').onclick = toggleFullscreen;
  document.addEventListener('fullscreenchange', () => {
    $('fsBtn').setAttribute('aria-pressed', String(Boolean(document.fullscreenElement)));
    setTimeout(() => C.chart.resize(), 60);
  });
  C.chart.onToolEnd = () => setTool(null);
  $('pngBtn').onclick = () => {
    C.chart.drawNow();
    const a = document.createElement('a');
    a.href = $('chart').toDataURL('image/png');
    a.download = `newpurotrader-${C.state.symbol.replace('/', '')}-${C.state.tf}.png`;
    a.click();
  };
}
function toggleFullscreen() {
  const stage = document.querySelector('[data-block="grafico"]');
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else stage.requestFullscreen?.().catch(() => {});
}

function renderOhlc(c) {
  const el = $('ohlc');
  if (!c) return (el.textContent = '');
  const f = (n) => C.fmtPrice(C.state.symbol, n);
  const varp = c.prev ? ((c.c - c.prev) / c.prev) * 100 : null;
  const t = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(c.t * 1000));
  el.textContent = `${t} · A ${f(c.o)} · M ${f(c.h)} · m ${f(c.l)} · F ${f(c.c)}${varp == null ? '' : ` · ${varp >= 0 ? '+' : '−'}${Math.abs(varp).toFixed(2).replace('.', ',')}%`}`;
}

function renderAlerts() {
  const list = T.alerts[C.state.symbol] || [];
  C.chart.setAlerts(list.map((a) => a.preco));
  $('alertList').innerHTML = list.map((a, i) => `<span class="al">${a.direcao === 'acima' ? '▲' : '▼'} ${esc(C.fmtPrice(C.state.symbol, a.preco))}<button type="button" data-i="${i}" aria-label="Apagar alerta em ${esc(C.fmtPrice(C.state.symbol, a.preco))}">×</button></span>`).join('');
  $('alertList').querySelectorAll('button').forEach((b) => (b.onclick = () => {
    list.splice(+b.dataset.i, 1);
    save('alertas', T.alerts);
    renderAlerts();
  }));
}

// som curto sem arquivo (Web Audio)
function beep() {
  try {
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.25, ac.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.5);
    o.connect(g).connect(ac.destination);
    o.start();
    o.stop(ac.currentTime + 0.55);
  } catch {
    // sem áudio: segue só com a notificação
  }
}

// Confere os alertas a cada preço novo (só com cotação real)
export function checkAlerts(preco) {
  if (!C || preco == null || C.state.snap?.status?.simulado) return;
  const list = T.alerts[C.state.symbol];
  if (!list?.length) return;
  const disparados = list.filter((a) => (a.direcao === 'acima' ? preco >= a.preco : preco <= a.preco));
  if (!disparados.length) return;
  T.alerts[C.state.symbol] = list.filter((a) => !disparados.includes(a));
  save('alertas', T.alerts);
  for (const a of disparados) {
    const txt = `Alerta: ${C.state.symbol} chegou em ${C.fmtPrice(C.state.symbol, a.preco)}.`;
    C.addMsg(txt, 'ia');
    beep();
    if ('Notification' in window && Notification.permission === 'granted') new Notification('newpurotrader', { body: txt, icon: '/assets/icon-192.png' });
  }
  renderAlerts();
}

// ---------- visão multi-tempo ----------
async function loadMtf() {
  const st = C.state;
  const up = HIGHER[st.tf];
  const chip = $('mtfChip');
  if (!up) return (chip.textContent = '');
  const r = await fetch(`/api/snapshot?symbol=${encodeURIComponent(st.symbol)}&tf=${up}`).catch(() => null);
  if (!r?.ok) return (chip.textContent = '');
  const s = await r.json();
  const a = s.analysis;
  if (!a?.pronto) return (chip.textContent = '');
  const [cls, nome] = VIES[a.confluencia.vies];
  chip.innerHTML = `${esc(up)}: <b class="${cls}">${nome}</b> · força ${forcaSinal(a.confluencia.score).nivel.toLowerCase()} · estrutura ${esc(a.estrutura.tendencia)}${s.status?.simulado ? ' <small class="muted">simulado</small>' : ''}`;
}

// Chamado pelo app ao trocar de ativo ou tempo gráfico
export function onSymbolChange() {
  if (!C) return;
  C.chart.setDrawings(load('desenhos', {})[C.state.symbol] || []);
  setTool(null);
  parecerMod?.onSymbolChange();
  renderAlerts();
  renderFavs();
  decorateAssets();
  clearInterval(T.mtfTimer);
  $('mtfChip').textContent = '';
  setTimeout(loadMtf, 300);
  T.mtfTimer = setInterval(loadMtf, 120e3);
}

// ---------- texto maior ----------
function setupFont() {
  const on = store.getItem('npt-font-lg') === '1';
  document.body.classList.toggle('font-lg', on);
  $('fontToggle').checked = on;
  $('fontToggle').onchange = (e) => {
    store.setItem('npt-font-lg', e.target.checked ? '1' : '0');
    document.body.classList.toggle('font-lg', e.target.checked);
    setTimeout(() => C.chart.resize(), 60);
  };
}

// ---------- diário ----------
let journal = null;
export async function renderDiario(trades) {
  const el = $('diarioView');
  if (!el || !C) return;
  journal ||= await import('./journal.js');
  const { setNote, weeklyReport, parseTags } = journal;
  const rel = weeklyReport(trades, T.diario);
  const money = (v, m) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: m }).format(v);
  const pct = (x) => (x == null ? '—' : `${(x * 100).toFixed(0)}%`);
  const notas = T.diario.notas || {};
  const quando = (t) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).format(new Date(t * 1000));
  el.innerHTML = `
    <div class="ph wide"><h2>Relatório semanal</h2>${rel.length ? `<div class="tbl-wrap" tabindex="0" role="region" aria-label="Tabela (role para os lados se precisar)"><table class="tbl"><thead><tr><th>Semana</th><th class="num">Operações</th><th class="num">Acerto</th><th class="num">Resultado</th><th class="num">R médio</th><th>Melhor e pior</th><th>Etiquetas</th></tr></thead><tbody>${rel.map((w) => `<tr><td><b>${esc(w.semana)}</b></td><td class="num">${w.operacoes}</td><td class="num">${pct(w.acerto)}</td><td class="num">${Object.entries(w.resultado).map(([m, v]) => `<span class="${v >= 0 ? 'up' : 'down'}">${money(v, m)}</span>`).join('<br>')}</td><td class="num">${w.mediaR == null ? '—' : String(w.mediaR).replace('.', ',')}</td><td class="small">${w.melhor ? `▲ ${esc(w.melhor.symbol)} ${String(w.melhor.r).replace('.', ',')} R` : ''}${w.pior ? `<br>▼ ${esc(w.pior.symbol)} ${String(w.pior.r).replace('.', ',')} R` : ''}</td><td>${w.etiquetas.length ? w.etiquetas.slice(0, 5).map((e) => `<span class="tag-chip" title="R médio ${String(e.mediaR).replace('.', ',')}">${esc(e.nome)} ×${e.n}</span>`).join(' ') : '<small class="muted">—</small>'}</td></tr>`).join('')}</tbody></table></div>${rel.some((w) => w.operacoes < 10) ? '<p class="muted small" style="margin-top:6px">Semanas com poucas operações dizem pouco: olhe a tendência ao longo das semanas.</p>' : ''}` : '<p class="empty">O relatório aparece quando houver operações fechadas na conta demo.</p>'}</div>
    <div class="ph wide"><h2>Operações (${trades.length})</h2>${trades.length ? `<div class="tbl-wrap" tabindex="0" role="region" aria-label="Tabela (role para os lados se precisar)"><table class="tbl"><thead><tr><th>Operação</th><th class="num">Resultado</th><th style="min-width:280px">Nota e etiquetas</th></tr></thead><tbody>${[...trades].sort((a, b) => b.fechada - a.fechada).slice(0, 100).map((t) => {
      const n = notas[t.id] || {};
      return `<tr data-id="${esc(t.id)}"><td><b>${esc(t.symbol)}</b> ${t.lado === 'compra' ? 'Compra' : 'Venda'}<br><small class="muted">${quando(t.fechada)} · ${esc(t.desfecho)} · ${esc(t.origem)}</small></td><td class="num ${t.resultado >= 0 ? 'up' : 'down'}">${money(t.resultado, t.moeda)}<br><small>${t.r == null ? '' : `${String(t.r).replace('.', ',')} R`}</small></td>
        <td><form class="journal-note"><label class="sr-only" for="n-${esc(t.id)}">Nota da operação</label><textarea id="n-${esc(t.id)}" name="nota" maxlength="2000" placeholder="O que pensou, o que faria diferente…">${esc(n.nota || '')}</textarea><label class="sr-only" for="e-${esc(t.id)}">Etiquetas separadas por vírgula</label><input id="e-${esc(t.id)}" name="etiquetas" value="${esc((n.etiquetas || []).join(', '))}" placeholder="Etiquetas: plano seguido, pressa…" /><div class="row"><button class="mini" type="submit">Salvar nota</button>${(n.etiquetas || []).map((e) => `<span class="tag-chip">${esc(e)}</span>`).join('')}</div></form></td></tr>`;
    }).join('')}</tbody></table></div>` : '<p class="empty">Nenhuma operação fechada ainda. Opere na conta demo e volte aqui para anotar.</p>'}</div>`;
  el.querySelectorAll('.journal-note').forEach((f) => (f.onsubmit = (e) => {
    e.preventDefault();
    const id = f.closest('tr').dataset.id;
    T.diario = setNote(T.diario, id, { nota: f.nota.value, etiquetas: parseTags(f.etiquetas.value) });
    save('diario', T.diario);
    renderDiario(trades);
    C.addMsg('Nota salva no diário.', 'ia', Date.now(), false);
  }));
}
