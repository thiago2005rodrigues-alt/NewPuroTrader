// Mesa de operação: lista de ativos, gráfico grande (1, 2 ou 4), boleta ligada ao gráfico, painel do bot e gaveta
// com posições, ordens, histórico, diário, log do bot e pareceres. Tudo na conta demo: nenhuma ordem vai para corretora.
import { CandleChart } from './chart.js';
import { forcaSinal, viesFrase, riscoCenario, rrTexto, semaforo, proximosEventos, contextoBot, SEGUIU_TXT, fmtNum } from './explica.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const store = window.localStorage;
const LADO = { compra: 'Compra', venda: 'Venda' };
const BRT = 'America/Sao_Paulo';
const quando = (t) => (t ? new Intl.DateTimeFormat('pt-BR', { timeZone: BRT, day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(t * 1000)) : '—');

let C = null; // contexto do app
let T = null; // módulo trading (conta demo)
let RP = null; // replay (carregado só quando usado)
// conta em uso: a de replay durante o replay, a demo no resto do tempo
const TT = () => (RP?.ativo() ? RP.adaptador : T);
const M = {
  lado: 'compra',
  tipo: 'mercado',
  boleta: null, // { entrada, stop, alvo }
  parecer: null,
  confirmando: false,
  aba: 'posicoes',
  cotacoes: {},
  extras: [], // gráficos adicionais
  cfg: null,
};

// ---------- preferências da Mesa (também editadas em Personalizar) ----------
export const MESA_PADRAO = { lista: true, bot: true, gavetaAberta: true, graficos: 1, riscoPct: 1, confirmar: true };
export function loadMesaCfg() {
  try {
    return { ...MESA_PADRAO, ...JSON.parse(store.getItem('npt-mesa-cfg') || '{}') };
  } catch {
    return { ...MESA_PADRAO };
  }
}
export function saveMesaCfg(cfg) {
  store.setItem('npt-mesa-cfg', JSON.stringify(cfg));
  M.cfg = cfg;
  if (C) aplicarCfg();
}

export async function initMesa(ctx) {
  if (C) return;
  C = ctx;
  M.cfg = loadMesaCfg();
  // o casco da Mesa (lista, painel do bot, gaveta) aparece já; a conta demo chega em seguida
  setupResizers();
  setupLista();
  setupBoleta();
  setupGaveta();
  setupAtalhos();
  setupGraficos();
  setupReplay();
  aplicarCfg();
  renderLista();
  renderBotPanel();
  T = await C.ensureTrading();
  // linhas da boleta no gráfico: na Mesa o plano desenhado é o da boleta
  const antes = C.chart.onPlanoChange;
  C.chart.onPlanoChange = (p, o) => (C.state.view === 'mesa' ? daLinha(p, o) : antes?.(p, o));
  C.chart.onProjDrag = (item, campo, preco) => {
    try {
      TT().moverLinha(item, campo, preco);
      C.toast(`${campo === 'stop' ? 'Stop' : campo === 'alvo' ? 'Alvo' : 'Preço da ordem'} movido para ${C.fmtPrice(C.state.symbol, preco)}.`, 'info');
    } catch (e) {
      C.toast(e.message, 'down');
      C.chart.draw();
    }
  };
  C.chart.onDraw = posicionarAcoes;
  onEnter();
}

function aplicarCfg() {
  const m = $('mesa');
  m.classList.toggle('sem-lista', !M.cfg.lista);
  m.classList.toggle('sem-bot', !M.cfg.bot);
  $('riscoPct').value = $('riscoPct').value || M.cfg.riscoPct;
  setGraficos(M.cfg.graficos, false);
}

// chamado quando a rota vira #/mesa
export function onEnter() {
  if (!C) return;
  if (!M.boleta) resetBoleta();
  C.chart.setPlano(planoBoleta());
  renderLista();
  renderBotPanel();
  renderPrevia();
  renderGaveta();
  refreshCotacoes();
  // em telas baixas a gaveta começa recolhida para o gráfico ter a altura toda
  if (!M.gavetaTocada) abrirGaveta(M.cfg.gavetaAberta !== false && window.innerHeight >= 820);
  M.extras.forEach((x) => x.start());
}
export function onLeave() {
  M.extras.forEach((x) => x.stop());
  C?.chart.setPlano(null);
}

// ---------- colunas redimensionáveis ----------
function setupResizers() {
  const m = $('mesa');
  const salvo = JSON.parse(store.getItem('npt-mesa-cols') || '{}');
  if (salvo.left) m.style.setProperty('--ml-w', `${salvo.left}px`);
  if (salvo.right) m.style.setProperty('--mr-w', `${salvo.right}px`);
  const LIM = { left: [160, 380], right: [280, 560] };
  const salvar = () => store.setItem('npt-mesa-cols', JSON.stringify({ left: parseInt(getComputedStyle(m).getPropertyValue('--ml-w')) || 220, right: parseInt(getComputedStyle(m).getPropertyValue('--mr-w')) || 340 }));
  const aria = (lado, v) => {
    const r = m.querySelector(`[data-resize="${lado}"]`);
    const [a, b] = LIM[lado];
    r.setAttribute('aria-valuemin', String(a));
    r.setAttribute('aria-valuemax', String(b));
    r.setAttribute('aria-valuenow', String(Math.round(v)));
    r.setAttribute('aria-valuetext', `${Math.round(v)} pixels`);
  };
  const set = (lado, v) => {
    const [a, b] = LIM[lado];
    const px = Math.round(Math.max(a, Math.min(b, v)));
    m.style.setProperty(lado === 'left' ? '--ml-w' : '--mr-w', `${px}px`);
    aria(lado, px);
    requestAnimationFrame(() => C.chart.resize());
  };
  aria('left', salvo.left || 220);
  aria('right', salvo.right || 340);
  m.querySelectorAll('.mesa-resizer').forEach((r) => {
    const lado = r.dataset.resize;
    r.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      r.setPointerCapture(e.pointerId);
      const box = m.getBoundingClientRect();
      const mover = (ev) => set(lado, lado === 'left' ? ev.clientX - box.left : box.right - ev.clientX);
      const fim = () => {
        r.removeEventListener('pointermove', mover);
        r.removeEventListener('pointerup', fim);
        salvar();
      };
      r.addEventListener('pointermove', mover);
      r.addEventListener('pointerup', fim);
    });
    r.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      e.preventDefault();
      const atual = parseInt(getComputedStyle(m).getPropertyValue(lado === 'left' ? '--ml-w' : '--mr-w')) || (lado === 'left' ? 220 : 340);
      const delta = e.key === 'ArrowRight' ? 16 : -16;
      set(lado, atual + (lado === 'left' ? delta : -delta));
      salvar();
    });
  });
}

// ---------- lista de ativos ----------
function setupLista() {
  $('mesaBusca').addEventListener('input', renderLista);
  $('mesaLista').addEventListener('click', (e) => {
    const fav = e.target.closest('[data-fav]');
    if (fav) {
      C.toggleFav(C.state.platform, fav.dataset.fav, C.state.tf);
      renderLista();
      return;
    }
    const b = e.target.closest('[data-sym]');
    if (b && b.dataset.sym !== C.state.symbol) C.switchTo(b.dataset.sym, C.state.tf);
  });
  setInterval(() => C.state.view === 'mesa' && refreshCotacoes(), 60e3);
}

async function refreshCotacoes() {
  const p = C.state.platform;
  if (p === 'nasdaq' || (p === 'mt5' && !C.plat().ativos.some((a) => /BTC/.test(a.symbol)))) return; // Nasdaq: sem cotação em lote grátis (poupa a cota do Twelve Data)
  const r = await fetch(`/api/cotacoes?p=${p === 'b3' ? 'b3' : 'cripto'}`).then((x) => (x.ok ? x.json() : null)).catch(() => null);
  if (r?.itens) M.cotacoes = { ...M.cotacoes, ...r.itens };
  renderLista();
}

export function renderLista() {
  if (!C || !$('mesaLista')) return;
  const q = $('mesaBusca').value.trim().toLowerCase();
  const merc = C.mercados() || { ativos: [] };
  const atual = C.state.snap;
  const itens = C.plat().ativos.filter((a) => !q || a.symbol.toLowerCase().includes(q) || a.nome.toLowerCase().includes(q) || a.curto.toLowerCase().includes(q));
  $('mesaLista').innerHTML = itens.map((a) => {
    const m = merc.ativos.find((x) => x.plataforma === C.state.platform && x.symbol === a.symbol);
    let px = M.cotacoes[a.symbol];
    if (a.symbol === C.state.symbol && atual?.candles?.length) {
      const cs = atual.candles;
      px = { preco: cs.at(-1).c, varPct: atual.status?.simulado ? null : px?.varPct ?? null, sim: Boolean(atual.status?.simulado) };
    }
    for (const x of M.extras) if (x.snap?.symbol === a.symbol && !x.snap.status?.simulado) px = px || { preco: x.snap.candles.at(-1).c, varPct: null };
    const fav = C.isFav(C.state.platform, a.symbol);
    const cls = px?.varPct > 0 ? 'up' : px?.varPct < 0 ? 'down' : '';
    return `<li><button type="button" class="ml-item" data-sym="${esc(a.symbol)}" aria-pressed="${a.symbol === C.state.symbol}" aria-label="${esc(a.symbol)}, ${esc(a.nome)}${m ? `, ${m.aberto ? 'aberto' : 'fechado'}` : ''}${px ? `, ${C.fmtPrice(a.symbol, px.preco)}` : ''}">
        <span class="ml-top"><b translate="no">${esc(a.symbol)}</b>${m ? `<span class="mk${m.aberto ? ' on' : ''}" aria-hidden="true"></span>` : ''}<span class="ml-px num${px?.sim ? ' sim' : ''}"${px?.sim ? ' title="Simulado, sem cotação real"' : ''}>${px ? esc(C.fmtPrice(a.symbol, px.preco)) : '—'}${px?.sim ? '<span class="sr-only"> (simulado)</span>' : ''}</span></span>
        <span class="ml-bot"><span>${esc(a.curto)}</span><span class="num ${cls}">${px?.varPct != null ? `${px.varPct >= 0 ? '+' : '−'}${Math.abs(px.varPct).toFixed(2).replace('.', ',')}%` : m ? (m.aberto ? 'aberto' : 'fechado') : ''}</span></span>
      </button><button type="button" class="ml-fav" data-fav="${esc(a.symbol)}" aria-pressed="${fav}" aria-label="${fav ? 'Tirar dos favoritos' : 'Favoritar'} ${esc(a.symbol)}">${fav ? '★' : '☆'}</button></li>`;
  }).join('') || '<li class="empty">Nenhum ativo com esse nome.</li>';
}

// ---------- boleta ----------
function setupBoleta() {
  const f = $('boletaForm');
  f.querySelectorAll('[data-blado]').forEach((b) => (b.onclick = () => setLado(b.dataset.blado)));
  f.tipo.onchange = () => {
    M.tipo = f.tipo.value;
    $('bPrecoWrap').hidden = M.tipo === 'mercado';
    if (M.tipo !== 'mercado' && !(Number(f.preco.value) > 0)) f.preco.value = raw(M.boleta.entrada);
    lerForm();
  };
  f.addEventListener('input', (e) => {
    if (e.target.name === 'tipo') return;
    lerForm();
  });
  $('usarCenario').onclick = usarCenario;
  $('boletaParecer').onclick = pedirParecer;
  $('btnComprar').onclick = () => pedirConfirmacao('compra');
  $('btnVender').onclick = () => pedirConfirmacao('venda');
  $('dockComprar').onclick = () => pedirConfirmacao('compra');
  $('dockVender').onclick = () => pedirConfirmacao('venda');
  $('confOk').onclick = enviar;
  $('confCancel').onclick = cancelarConfirmacao;
  $('contaSwitch').onclick = () => {
    C.setModule('conta', !C.moduleOn('conta'));
    renderPrevia();
  };
}

const dec = () => C.state.snap?.spec?.decimals ?? 2;
const raw = (n) => (n == null || !Number.isFinite(n) ? '' : Number(n).toFixed(dec()));
const precoAgora = () => C.state.snap?.candles?.at(-1)?.c ?? null;

function resetBoleta() {
  const a = C.state.snap?.analysis;
  const px = precoAgora();
  if (px == null || !a?.pronto) {
    M.boleta = { entrada: null, stop: null, alvo: null };
    return preencher();
  }
  const d = M.lado === 'compra' ? 1 : -1;
  const atr = a.atr || px * 0.002;
  M.boleta = { entrada: px, stop: Number((px - d * atr).toFixed(dec())), alvo: Number((px + d * atr * 2).toFixed(dec())) };
  preencher();
}

function preencher() {
  const f = $('boletaForm');
  if (!f) return;
  f.stop.value = raw(M.boleta?.stop);
  f.alvo.value = raw(M.boleta?.alvo);
  if (M.tipo !== 'mercado') f.preco.value = raw(M.boleta?.entrada);
  f.querySelectorAll('[data-blado]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.blado === M.lado)));
  renderPrevia();
}

function lerForm() {
  const f = $('boletaForm');
  const n = (v) => (v === '' ? null : Number(v));
  M.boleta = { entrada: M.tipo === 'mercado' ? precoAgora() : n(f.preco.value), stop: n(f.stop.value), alvo: n(f.alvo.value) };
  M.parecer = null;
  M.desenhar = true;
  $('boletaParecerOut').innerHTML = '';
  C.chart.setPlano(planoBoleta());
  renderPrevia();
}

// as linhas da boleta só aparecem no gráfico depois que o usuário mexe nela (não poluem a leitura)
function planoBoleta() {
  if (!M.desenhar || !M.boleta || M.boleta.entrada == null) return null;
  return { lado: M.lado, entrada: M.tipo === 'mercado' ? precoAgora() : M.boleta.entrada, stop: M.boleta.stop, alvo: M.boleta.alvo };
}

// linha arrastada no gráfico → boleta
function daLinha(p, { fim } = {}) {
  if (!p) return;
  if (p.entrada != null && M.tipo === 'mercado' && Math.abs(p.entrada - (precoAgora() ?? p.entrada)) > 0) {
    // arrastar a linha de entrada transforma em ordem limite ou stop
    const px = precoAgora();
    const d = M.lado === 'compra' ? 1 : -1;
    M.tipo = (p.entrada - px) * d < 0 ? 'limite' : 'stop';
    $('boletaForm').tipo.value = M.tipo;
    $('bPrecoWrap').hidden = false;
  }
  M.boleta = { entrada: p.entrada, stop: p.stop, alvo: p.alvo };
  M.desenhar = true;
  if (fim) M.parecer = null;
  preencher();
}

function setLado(lado) {
  if (lado === M.lado) return;
  const e = M.boleta?.entrada ?? precoAgora();
  if (M.boleta && e != null) {
    const esp = (v) => (v == null ? null : Number((2 * e - v).toFixed(dec())));
    M.boleta = { entrada: M.boleta.entrada, stop: esp(M.boleta.stop), alvo: esp(M.boleta.alvo) };
  }
  M.lado = lado;
  M.parecer = null;
  M.desenhar = true;
  C.chart.setPlano(planoBoleta());
  preencher();
}

function usarCenario() {
  const fav = C.state.snap?.analysis?.cenarios?.find((c) => c.favorecido && c.entrada != null && !c.bloqueado);
  if (!fav) return C.toast('O bot não tem cenário favorecido com entrada agora.', 'info');
  M.lado = fav.lado;
  const px = precoAgora();
  const d = fav.lado === 'compra' ? 1 : -1;
  // entrada já passou a favor: a mercado; senão ordem limite (reteste) ou stop (rompimento) no preço do cenário
  M.tipo = (px - fav.entrada) * d <= 0 ? 'mercado' : fav.tipo === 'rompimento' ? 'stop' : 'limite';
  if (fav.tipo === 'rompimento' && (px - fav.entrada) * d < 0) M.tipo = 'stop';
  $('boletaForm').tipo.value = M.tipo;
  $('bPrecoWrap').hidden = M.tipo === 'mercado';
  M.boleta = { entrada: M.tipo === 'mercado' ? px : fav.entrada, stop: fav.stop, alvo: fav.alvo };
  M.parecer = null;
  M.desenhar = true;
  preencher();
  C.chart.setPlano(planoBoleta());
  C.toast(`Boleta com o cenário do bot: ${fav.titulo.toLowerCase()}.`, 'info');
}

async function pedirParecer() {
  const p = planoBoleta();
  const out = $('boletaParecerOut');
  if (!p || p.stop == null || p.alvo == null) {
    out.innerHTML = '<p class="warn small">Preencha stop e alvo para pedir o parecer.</p>';
    return;
  }
  out.innerHTML = '<div class="skel skel-line"></div><span class="sr-only">Pedindo o parecer…</span>';
  const r = await C.api('/api/parecer', { method: 'POST', body: { symbol: C.state.symbol, tf: C.state.tf, ...p } }).catch((e) => ({ ok: false, data: { erro: e.message } }));
  if (!r.ok) {
    out.innerHTML = `<p class="warn small">${esc(r.data?.erro || 'O parecer não veio.')}</p>`;
    return;
  }
  M.parecer = r.data.veredito;
  TT().registrarParecer?.(r.data);
  const ko = r.data.motivos.filter((m) => !m.ok).slice(0, 3);
  out.innerHTML = `<p class="verdict-line"><span class="verdict-tag" data-v="${esc(r.data.veredito)}">${esc(r.data.veredito)}</span><span class="small muted">${r.data.favor} a favor, ${r.data.contra} contra</span></p>${ko.length ? `<ul class="motivos">${ko.map((m) => `<li class="ko"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg><span><span class="sr-only">Contra:</span> ${esc(m.texto)}</span></li>`).join('')}</ul>` : ''}<p class="muted small">Avaliação das regras do motor, não é recomendação.</p>`;
  C.refreshInfo();
}

export function renderPrevia() {
  if (!C || !TT() || !$('boletaPrevia')) return;
  const f = $('boletaForm');
  const conta = C.moduleOn('conta');
  $('contaSwitch').setAttribute('aria-pressed', String(conta));
  $('contaSwitch').querySelector('.sw-label').textContent = conta ? 'Demo ligada' : 'Demo desligada';
  const pv = M.boleta ? TT().previaOrdem({ lado: M.lado, tipo: M.tipo, preco: M.boleta.entrada, stop: M.boleta.stop, alvo: M.boleta.alvo, riscoPct: Number(f.riscoPct.value) || 1 }) : { erro: 'Carregando…' };
  M.previa = pv;
  const a = C.state.snap?.analysis;
  const forca = a?.pronto ? forcaSinal(a.confluencia.score) : null;
  $('boletaPrevia').innerHTML = pv.erro
    ? `<p class="warn small">${esc(pv.erro)}</p>`
    : `<dl class="pv">
        <div><dt>Quantidade</dt><dd class="num">${esc(pv.lotesTxt)} <small>${esc(pv.unidade)}</small></dd></div>
        <div><dt>Risco (1 R)</dt><dd class="num down">${esc(pv.riscoTxt)}</dd></div>
        <div><dt>Ganho no alvo</dt><dd class="num up">${pv.ganhoTxt ? `${esc(pv.ganhoTxt)} <small>${fmtNum(pv.rr, 2)} R</small>` : '—'}</dd></div>
        <div><dt>Força do sinal</dt><dd>${forca ? `<span class="forca" data-n="${forca.nivel}">${forca.nivel}</span>` : '—'}</dd></div>
      </dl>${pv.rr != null && pv.rr < 1.5 ? `<p class="small muted">${esc(rrTexto(pv.rr, pv.moeda).replace(/^p/, 'P'))}: alvo curto.</p>` : ''}${(!RP?.ativo() && T.avisosDisciplina ? T.avisosDisciplina(Number(f.riscoPct.value) || 1) : []).map((a) => `<p class="warn small meta-aviso">${esc(a)}</p>`).join('')}`;
  const pode = !pv.erro && (RP?.ativo() ? !C.state.snap?.status?.simulado : conta && !C.state.snap?.status?.simulado);
  for (const id of ['btnComprar', 'btnVender', 'dockComprar', 'dockVender']) $(id).setAttribute('aria-disabled', String(!pode));
  $('dockInfo').textContent = pv.erro ? (conta ? pv.erro : 'Ligue a conta demo') : `${pv.lotesTxt} ${pv.unidade} · risco ${pv.riscoTxt}`;
  $('boletaTitulo').textContent = `${LADO[M.lado]} ${C.state.symbol || ''}`;
}

function pedirConfirmacao(lado) {
  if (lado !== M.lado) setLado(lado);
  renderPrevia();
  const pv = M.previa;
  if (!C.moduleOn('conta') && !RP?.ativo()) return C.toast('Ligue a conta demo na boleta para operar.', 'info');
  if (C.state.snap?.status?.simulado) return C.toast('Dados simulados: a conta demo só opera com cotação real.', 'down');
  if (!pv || pv.erro) return C.toast(pv?.erro || 'Boleta incompleta.', 'down');
  if (M.cfg.confirmar === false) return enviar();
  const bot = contextoBot(C.state.snap.analysis, M.lado);
  $('confTexto').textContent = `${LADO[M.lado]} ${pv.lotesTxt} ${pv.unidade} de ${C.state.symbol} ${M.tipo === 'mercado' ? 'a mercado' : `${M.tipo} em ${C.fmtPrice(C.state.symbol, M.boleta.entrada)}`}, stop ${C.fmtPrice(C.state.symbol, M.boleta.stop)}${M.boleta.alvo ? `, alvo ${C.fmtPrice(C.state.symbol, M.boleta.alvo)}` : ''}. Risco ${pv.riscoTxt}. ${bot.seguiu === 'seguiu' ? 'A favor do bot.' : bot.seguiu === 'contrariou' ? 'Contra o bot.' : 'Bot sem sinal.'}`;
  $('boletaConf').hidden = false;
  $('boletaConf').dataset.lado = M.lado;
  M.confirmando = true;
  $('confOk').focus();
}
function cancelarConfirmacao() {
  $('boletaConf').hidden = true;
  M.confirmando = false;
}
function enviar() {
  cancelarConfirmacao();
  try {
    const { bot } = TT().enviarOrdem({ lado: M.lado, tipo: M.tipo, preco: M.boleta.entrada, stop: M.boleta.stop, alvo: M.boleta.alvo, riscoPct: Number($('boletaForm').riscoPct.value) || 1, parecer: M.parecer });
    C.toast(`${M.tipo === 'mercado' ? 'Posição aberta' : 'Ordem criada'} na conta demo · ${SEGUIU_TXT[bot.seguiu].toLowerCase()}.`, 'up');
    // a posição passa a ser desenhada pela conta demo; a boleta volta ao estado inicial
    M.desenhar = false;
    M.tipo = 'mercado';
    $('boletaForm').tipo.value = 'mercado';
    $('bPrecoWrap').hidden = true;
    resetBoleta();
    C.chart.setPlano(null);
    M.aba = M.tipo === 'mercado' ? 'posicoes' : 'ordens';
    abrirGaveta(true);
    renderGaveta();
  } catch (e) {
    C.toast(e.message, 'down');
  }
}

function setupAtalhos() {
  document.addEventListener('keydown', (e) => {
    if (C.state.view !== 'mesa' || e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = document.activeElement?.tagName;
    if (e.key === 'Escape' && M.confirmando) {
      cancelarConfirmacao();
      e.preventDefault();
      return;
    }
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) || document.querySelector('dialog[open]')) return;
    if (e.key === 'b' || e.key === 'B') {
      pedirConfirmacao('compra');
      e.preventDefault();
    } else if (e.key === 's' || e.key === 'S') {
      pedirConfirmacao('venda');
      e.preventDefault();
    }
  });
}
export const comprar = () => pedirConfirmacao('compra');
export const vender = () => pedirConfirmacao('venda');

// ---------- painel do bot ----------
const SEMAFORO_ICON = { sim: '●', esperar: '●', nao: '●' };
export function renderBotPanel() {
  if (!C || !$('botPanelBody')) return;
  const s = C.state.snap;
  const a = s?.analysis;
  if (!a?.pronto) {
    $('botPanelBody').innerHTML = '<div class="skel skel-line"></div><div class="skel skel-block"></div>';
    return;
  }
  const classe = C.asset()?.classe || 'fx';
  // calendário econômico real quando a fonte respondeu; senão, as janelas fixas de horário
  const cal = C.state.calendario;
  const agora = Date.now();
  const eventos = cal?.fonte
    ? (cal.eventos || []).filter((e) => e.t >= agora && e.t <= agora + 24 * 3600e3).map((e) => ({ curto: `${e.pais} ${e.titulo}`, emMin: Math.round((e.t - agora) / 60e3), impacto: e.impacto, previsao: e.previsao }))
    : proximosEventos(new Date(), { horas: 6, classe });
  const eventosSem = eventos.filter((e) => !e.impacto || e.impacto === 'alto');
  const sem = semaforo({ analise: a, mercado: s.status?.mercado, eventos: eventosSem, simulado: s.status?.simulado });
  M.semaforo = sem;
  const forca = forcaSinal(a.confluencia.score);
  const fav = a.cenarios.find((c) => c.favorecido && c.entrada != null);
  const risco = fav ? riscoCenario(fav, a.atr) : null;
  const regras = (a.confluencia.fatores || []).filter((f) => f.regra);
  const obs = a.regras?.observacoes || [];
  const alto = (C.state.newsAlto || []).slice(0, 2);
  const bot = TT()?.mesaDados?.().botLog?.[0];
  const botOn = C.moduleOn('bot');
  $('botPanelBody').innerHTML = `
    <div class="semaforo" data-s="${sem.estado}" role="status"><span class="sem-dot" aria-hidden="true">${SEMAFORO_ICON[sem.estado]}</span><div><b>Operar agora: ${esc(sem.texto.toLowerCase())}</b><p>${esc(sem.motivo)}</p></div></div>
    <dl class="bp-facts">
      <div><dt>Viés</dt><dd class="${a.confluencia.vies === 'comprador' ? 'up' : a.confluencia.vies === 'vendedor' ? 'down' : ''}">${esc(viesFrase(a.confluencia.vies, a.confluencia.score).replace(/^./, (c) => c.toUpperCase()))}</dd></div>
      <div><dt>Força do sinal</dt><dd><span class="forca" data-n="${forca.nivel}">${forca.nivel}</span> <small class="num muted">${forca.n}</small></dd></div>
      <div><dt>Risco do favorecido</dt><dd>${risco ? `<span class="risk-tag" data-r="${risco.nivel}">${risco.nivel}</span>` : '—'}</dd></div>
    </dl>
    ${fav ? `<div class="bp-scn"><b>${esc(fav.titulo)}</b><p>${esc(fav.gatilho)}</p><p class="muted">${esc(fav.invalidacao || '')}</p><p class="num small">Entrada ${C.fmtPrice(C.state.symbol, fav.entrada)} · stop ${C.fmtPrice(C.state.symbol, fav.stop)} · alvo ${C.fmtPrice(C.state.symbol, fav.alvo)}</p></div>` : '<p class="muted small">Sem cenário favorecido com entrada agora.</p>'}
    <h3>Regras de estudo</h3>
    ${regras.length || obs.length ? `<ul class="bp-list">${regras.map((f) => `<li><b class="${f.peso > 0 ? 'up' : 'down'}">${f.peso > 0 ? '+' : '−'}${Math.abs(f.peso)}</b> ${esc(f.texto)} <a href="/admin#/estudos?q=${encodeURIComponent(f.regra)}" target="_blank" rel="noopener">ver a fonte</a></li>`).join('')}${obs.map((o) => `<li><span class="muted">em teste:</span> ${esc(o.texto)} <a href="/admin#/estudos?q=${encodeURIComponent(o.regra)}" target="_blank" rel="noopener">ver a fonte</a></li>`).join('')}</ul>` : '<p class="muted small">Nenhuma regra disparou nesta vela.</p>'}
    <h3>Alto impacto <small class="muted">${cal?.fonte ? `calendário ${esc(cal.fonte)}` : 'horários fixos'}</small></h3>
    ${eventos.length || alto.length ? `<ul class="bp-list">${eventos.slice(0, 6).map((e) => `<li><span class="imp" role="img" data-i="${esc(e.impacto || 'alto')}" aria-label="impacto ${e.impacto === 'medio' ? 'médio' : 'alto'}"></span>${esc(e.curto)} em ${e.emMin < 60 ? `${e.emMin} min` : e.emMin < 1440 ? `${Math.floor(e.emMin / 60)} h ${String(e.emMin % 60).padStart(2, '0')}` : `${Math.floor(e.emMin / 1440)} d`}${e.previsao ? ` <span class="muted">(prev. ${esc(e.previsao)})</span>` : ''}</li>`).join('')}${alto.map((n) => `<li>Notícia: ${esc(n.titulo.slice(0, 80))}</li>`).join('')}</ul>` : `<p class="muted small">Nada de alto impacto nas próximas ${cal?.fonte ? '24' : '6'} horas.</p>`}${cal?.erro ? `<p class="muted small">${esc(cal.erro)}</p>` : ''}
    <div class="bp-auto">
      <button type="button" class="switch" id="botSwitchMesa" aria-pressed="${botOn}"><span class="knob" aria-hidden="true"></span><span class="sw-label">Bot automático: ${botOn ? 'ligado' : 'desligado'}</span></button><span class="small muted"> só na conta demo</span>
      <p class="small muted">${bot ? `Última decisão (${new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: BRT }).format(new Date(bot.t))}): ${esc(bot.texto)}` : 'Ainda sem decisões. O bot só age com a página aberta.'}</p>
    </div>`;
  $('botSwitchMesa').onclick = () => {
    const novo = !C.moduleOn('bot');
    C.setModule('bot', novo);
    if (novo && !C.moduleOn('conta')) C.setModule('conta', true);
    renderBotPanel();
  };
  C.refreshInfo();
}

// ---------- gaveta ----------
const ABAS = [['posicoes', 'Posições'], ['ordens', 'Ordens pendentes'], ['historico', 'Histórico'], ['diario', 'Diário'], ['botlog', 'Log do bot'], ['pareceres', 'Pareceres']];
function setupGaveta() {
  $('drawerTabs').innerHTML = ABAS.map(([k, n]) => `<button type="button" role="tab" id="tab-${k}" data-aba="${k}" aria-selected="${k === M.aba}" aria-controls="drawerBody" tabindex="${k === M.aba ? 0 : -1}">${n}<span class="cnt" data-cnt="${k}"></span></button>`).join('');
  $('drawerTabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-aba]');
    if (!b) return;
    M.aba = b.dataset.aba;
    abrirGaveta(true);
    renderGaveta();
  });
  $('drawerTabs').addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    const i = ABAS.findIndex(([k]) => k === M.aba);
    M.aba = ABAS[(i + (e.key === 'ArrowRight' ? 1 : ABAS.length - 1)) % ABAS.length][0];
    renderGaveta();
    $(`tab-${M.aba}`).focus();
  });
  $('drawerToggle').onclick = () => {
    M.gavetaTocada = true;
    abrirGaveta($('drawerToggle').getAttribute('aria-expanded') !== 'true');
  };
  $('drawerBody').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    try {
      const id = b.dataset.id;
      if (b.dataset.act === 'fechar') TT().fecharPos(id);
      if (b.dataset.act === 'be') TT().zeroAZero(id);
      if (b.dataset.act === 'cancelar') TT().cancelarOrdem(id);
      if (b.dataset.act === 'ver') {
        const [sym, t] = [b.dataset.sym, Number(b.dataset.t)];
        if (sym !== C.state.symbol) C.switchTo(sym, b.dataset.tf || C.state.tf, { jumpT: t });
        else C.chart.jumpTo(t);
      }
      renderGaveta();
    } catch (err) {
      C.toast(err.message, 'down');
    }
  });
}
function abrirGaveta(open) {
  $('drawerToggle').setAttribute('aria-expanded', String(open));
  $('drawerToggle').setAttribute('aria-label', open ? 'Recolher a gaveta' : 'Abrir a gaveta');
  $('mesaDrawer').classList.toggle('open', open);
  requestAnimationFrame(() => C.chart.resize());
}

export function renderGaveta() {
  if (!C || !TT() || !$('drawerBody')) return;
  const d = TT().mesaDados();
  const px = (s, v) => C.fmtPrice(s, v);
  const money = (v) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: d.moeda }).format(v);
  const cont = { posicoes: d.posicoes.length, ordens: d.ordens.length, historico: d.historico.length, botlog: d.botLog.length, pareceres: d.pareceres.length, diario: d.historico.length };
  document.querySelectorAll('#drawerTabs [data-aba]').forEach((b) => {
    const on = b.dataset.aba === M.aba;
    b.setAttribute('aria-selected', String(on));
    b.tabIndex = on ? 0 : -1;
  });
  document.querySelectorAll('#drawerTabs [data-cnt]').forEach((s) => (s.textContent = cont[s.dataset.cnt] ? ` ${cont[s.dataset.cnt]}` : ''));
  $('drawerBody').setAttribute('aria-labelledby', `tab-${M.aba}`);
  const tabela = (cab, linhas, vazio) => (linhas.length ? `<div class="tbl-wrap" tabindex="0" role="region" aria-label="Tabela (role para os lados se precisar)"><table class="tbl tbl-sm"><thead><tr>${cab.map((c) => `<th${c.startsWith('#') ? ' class="num"' : ''}>${c.replace('#', '')}</th>`).join('')}</tr></thead><tbody>${linhas.join('')}</tbody></table></div>` : `<p class="empty">${vazio}</p>`);
  let html = '';
  if (M.aba === 'posicoes') {
    html = tabela(['Ativo', 'Lado', '#Qtd.', '#Entrada', '#Stop', '#Alvo', '#Resultado', 'Bot', ''], d.posicoes.map((p) => {
      const r = TT().resultadoPos(p);
      return `<tr><td translate="no"><b>${esc(p.symbol)}</b></td><td class="${p.lado === 'compra' ? 'up' : 'down'}">${LADO[p.lado]}</td><td class="num">${fmtNum(p.lotes, 2)}</td><td class="num">${px(p.symbol, p.entrada)}</td><td class="num">${px(p.symbol, p.stop)}</td><td class="num">${p.alvo != null ? px(p.symbol, p.alvo) : '—'}</td><td class="num ${r ? (r.total >= 0 ? 'up' : 'down') : ''}">${r ? `${money(r.total)} <small>${fmtNum(r.r, 2)} R</small>` : '—'}</td><td class="small">${esc(SEGUIU_TXT[p.projecao?.bot?.seguiu] || '—')}</td><td class="acts"><button class="mini" data-act="be" data-id="${p.id}" ${p.stop === p.entrada ? 'disabled' : ''}>Zero a zero</button><button class="mini danger" data-act="fechar" data-id="${p.id}">Fechar</button></td></tr>`;
    }), 'Nenhuma posição aberta. Use a boleta ao lado (B compra, S vende).');
  } else if (M.aba === 'ordens') {
    html = tabela(['Ativo', 'Tipo', 'Lado', '#Preço', '#Stop', '#Alvo', ''], d.ordens.map((o) => `<tr><td translate="no"><b>${esc(o.symbol)}</b></td><td>${esc(o.tipo)}</td><td class="${o.lado === 'compra' ? 'up' : 'down'}">${LADO[o.lado]}</td><td class="num">${px(o.symbol, o.preco)}</td><td class="num">${px(o.symbol, o.stop)}</td><td class="num">${o.alvo != null ? px(o.symbol, o.alvo) : '—'}</td><td><button class="mini" data-act="cancelar" data-id="${o.id}">Cancelar</button></td></tr>`), 'Nenhuma ordem pendente. Escolha "Limite" ou "Stop" na boleta ou arraste a linha de entrada.');
  } else if (M.aba === 'historico') {
    const h = [...d.historico].reverse().slice(0, 50);
    const seg = (k) => h.filter((x) => x.projecao?.bot?.seguiu === k);
    const taxa = (l) => (l.length ? `${Math.round((l.filter((x) => x.resultado > 0).length / l.length) * 100)}% de acerto em ${l.length}` : 'sem operações');
    html = `<p class="small muted">Quando seguiu o bot: ${taxa(seg('seguiu'))} · quando contrariou: ${taxa(seg('contrariou'))}.</p>` + tabela(['Fechada', 'Ativo', 'Lado', 'Desfecho', '#Resultado', 'Bot', ''], h.map((x) => `<tr><td>${quando(x.fechada)}</td><td translate="no">${esc(x.symbol)}</td><td>${LADO[x.lado]}</td><td>${esc(x.desfecho)}</td><td class="num ${x.resultado >= 0 ? 'up' : 'down'}">${money(x.resultado)}${x.r != null ? ` <small>${fmtNum(x.r, 2)} R</small>` : ''}</td><td class="small">${esc(SEGUIU_TXT[x.projecao?.bot?.seguiu] || '—')}</td><td><button class="mini" data-act="ver" data-sym="${esc(x.symbol)}" data-tf="${esc(x.tf || '')}" data-t="${x.aberta}">Ver no gráfico</button></td></tr>`), 'Nenhuma operação fechada ainda.');
  } else if (M.aba === 'diario') {
    const notas = C.notasDiario() || {};
    const h = [...d.historico].reverse().slice(0, 20);
    html = (h.length ? `<ul class="drawer-list">${h.map((x) => `<li><b translate="no">${esc(x.symbol)}</b> ${LADO[x.lado]} · ${esc(x.desfecho)} · <span class="${x.resultado >= 0 ? 'up' : 'down'}">${money(x.resultado)}</span><br><span class="muted small">${esc(notas[x.id]?.nota || 'sem nota')}</span></li>`).join('')}</ul>` : '<p class="empty">Sem operações fechadas para anotar.</p>') + '<p class="small"><a href="#/diario">Abrir o Diário completo</a></p>';
  } else if (M.aba === 'botlog') {
    html = d.botLog.length ? `<ul class="drawer-list">${d.botLog.slice(0, 40).map((l) => `<li class="${l.entrou ? 'up' : ''}"><span class="muted small num">${new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: BRT }).format(new Date(l.t))} · ${esc(l.symbol)} ${esc(l.tf)}</span> ${esc(l.texto)}</li>`).join('')}</ul>` : '<p class="empty">O bot ainda não registrou decisões. Ligue o bot automático no painel ao lado.</p>';
  } else if (M.aba === 'pareceres') {
    html = tabela(['Quando', 'Ativo', 'Lado', 'Parecer', 'Desfecho'], d.pareceres.slice(0, 30).map((p) => `<tr><td>${quando(p.criado)}</td><td translate="no">${esc(p.symbol)} · ${esc(p.tf)}</td><td>${LADO[p.lado]}</td><td><span class="verdict-tag" data-v="${esc(p.veredito)}">${esc(p.veredito)}</span></td><td>${esc(p.desfecho || 'em andamento')}</td></tr>`), 'Nenhum parecer ainda. Use "Pedir parecer" na boleta.');
  }
  $('drawerBody').innerHTML = html;
}

// botões Fechar e Zero a zero na linha da posição, direto no gráfico
function posicionarAcoes({ y, lo, hi, mainH }) {
  const box = $('posAcoes');
  if (!box) return;
  if (C.state.view !== 'mesa' || !TT()) {
    if (box.innerHTML) box.innerHTML = '';
    return;
  }
  const ps = TT().mesaDados().posicoes.filter((p) => p.symbol === C.state.symbol);
  const html = ps.filter((p) => p.entrada >= lo && p.entrada <= hi).map((p) => {
    const top = Math.max(4, Math.min(mainH - 24, y(p.entrada) - 11));
    return `<div class="pos-acao" style="top:${Math.round(top)}px"><button type="button" class="mini" data-pa="be" data-id="${p.id}" ${p.stop === p.entrada ? 'disabled' : ''} aria-label="Mover o stop de ${esc(p.symbol)} para zero a zero">Zero a zero</button><button type="button" class="mini danger" data-pa="fechar" data-id="${p.id}" aria-label="Fechar a posição de ${esc(p.symbol)}">Fechar</button></div>`;
  }).join('');
  if (box.innerHTML !== html) box.innerHTML = html;
}

export function bindAcoesNoGrafico() {
  $('posAcoes').addEventListener('click', (e) => {
    const b = e.target.closest('[data-pa]');
    if (!b) return;
    try {
      if (b.dataset.pa === 'fechar') TT().fecharPos(b.dataset.id);
      else TT().zeroAZero(b.dataset.id);
      renderGaveta();
    } catch (err) {
      C.toast(err.message, 'down');
    }
  });
}

// ---------- vários gráficos (1, 2 ou 4) ----------
class MiniChart {
  constructor(i, cfg) {
    this.i = i;
    this.cfg = cfg;
    this.el = document.createElement('section');
    this.el.className = 'mc';
    this.el.setAttribute('aria-label', `Gráfico ${i + 2}`);
    const ativos = C.plat().ativos;
    this.el.innerHTML = `<div class="mc-head"><label class="sr-only" for="mcS${i}">Ativo do gráfico ${i + 2}</label><select id="mcS${i}">${ativos.map((a) => `<option value="${esc(a.symbol)}">${esc(a.symbol)}</option>`).join('')}</select><label class="sr-only" for="mcT${i}">Tempo gráfico do gráfico ${i + 2}</label><select id="mcT${i}">${C.state.cfg.timeframes.map((t) => `<option>${t}</option>`).join('')}</select><span class="mc-px num"></span><span class="mc-feed small muted"></span></div><div class="mc-body"><canvas role="img" aria-label="Gráfico adicional"></canvas></div>`;
    const [sel, tf] = this.el.querySelectorAll('select');
    sel.value = ativos.some((a) => a.symbol === cfg.s) ? cfg.s : ativos[(i + 1) % ativos.length].symbol;
    tf.value = cfg.tf || 'H1';
    const mudar = () => {
      this.cfg = { s: sel.value, tf: tf.value };
      salvarExtras();
      this.snap = null;
      this.stop();
      this.start();
    };
    sel.onchange = mudar;
    tf.onchange = mudar;
    this.cfg = { s: sel.value, tf: tf.value };
    this.chart = new CandleChart(this.el.querySelector('canvas'));
    this.chart.layers = { medias: true, zonas: true, rsi: false };
    this.el.querySelector('canvas').addEventListener('dblclick', () => C.switchTo(this.cfg.s, this.cfg.tf));
  }
  async poll() {
    const { s, tf } = this.cfg;
    try {
      const r = await fetch(`/api/snapshot?symbol=${encodeURIComponent(s)}&tf=${tf}`);
      const d = await r.json();
      if (d.erro || s !== this.cfg.s || tf !== this.cfg.tf) return;
      this.snap = d;
      this.chart.setData(d.candles, d.analysis, d.spec.decimals);
      const last = d.candles.at(-1)?.c;
      this.el.querySelector('.mc-px').textContent = last != null ? C.fmtPrice(s, last) : '';
      this.el.querySelector('.mc-feed').textContent = d.status?.simulado ? 'simulado' : '';
      this.wait = Math.max(15000, d.pollMs || 30000);
    } catch {
      this.wait = 30000;
    }
  }
  start() {
    if (this.timer || !this.el.isConnected) return;
    const loop = async () => {
      await this.poll();
      if (this.running) this.timer = setTimeout(loop, this.wait || 30000);
    };
    this.running = true;
    this.timer = setTimeout(loop, 0);
  }
  stop() {
    this.running = false;
    clearTimeout(this.timer);
    this.timer = null;
  }
}
function salvarExtras() {
  store.setItem('npt-mesa-extras', JSON.stringify(M.extras.map((x) => x.cfg)));
}
function setupGraficos() {
  $('chartCount').addEventListener('click', (e) => {
    const b = e.target.closest('[data-n]');
    if (b) setGraficos(Number(b.dataset.n));
  });
  bindAcoesNoGrafico();
}
function setGraficos(n, salvar = true) {
  if (![1, 2, 4].includes(n)) n = 1;
  if (salvar) saveMesaCfg({ ...M.cfg, graficos: n });
  $('mesaCharts').dataset.n = String(n);
  document.querySelectorAll('#chartCount [data-n]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.n) === n)));
  const cfgs = JSON.parse(store.getItem('npt-mesa-extras') || '[]');
  while (M.extras.length > n - 1) {
    const x = M.extras.pop();
    x.stop();
    x.el.remove();
  }
  while (M.extras.length < n - 1) {
    const x = new MiniChart(M.extras.length, cfgs[M.extras.length] || { tf: ['H1', 'M15', 'H4'][M.extras.length] });
    M.extras.push(x);
    $('mesaCharts').append(x.el);
    if (C.state.view === 'mesa') x.start();
  }
  requestAnimationFrame(() => {
    C.chart.resize();
    M.extras.forEach((x) => x.chart.resize());
  });
}

// ---------- replay de mercado ----------
function setupReplay() {
  const dlg = $('replayDlg');
  $('replayBtn').onclick = () => {
    const cs = C.state.snap?.candles || [];
    const dia = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: BRT }).format(new Date(t * 1000));
    const dias = [...new Set(cs.slice(60, -1).map((c) => dia(c.t)))];
    const hoje = dia(Date.now() / 1000);
    $('rpDia').innerHTML = dias.length ? dias.reverse().map((d) => `<option value="${d}" ${d !== hoje && !$('rpDia').dataset.sel ? '' : ''}>${new Date(`${d}T12:00:00Z`).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short' })}${d === hoje ? ' (hoje)' : ''}</option>`).join('') : '<option value="">Sem dias disponíveis</option>';
    const ontem = dias.find((d) => d !== hoje);
    if (ontem) $('rpDia').value = ontem;
    dlg.showModal();
  };
  $('replayForm').addEventListener('submit', async (e) => {
    if (e.submitter?.value !== 'ok') return;
    const f = e.target;
    try {
      RP ||= await import('./replay.js');
      RP.setVelocidade(Number(f.vel.value) || 1);
      await RP.iniciar(C, { dia: f.dia.value || null });
      C.toast('Replay começou. Espaço toca ou pausa, → avança uma vela.', 'info');
    } catch (err) {
      C.toast(err.message, 'down');
    }
  });
  $('rpPlay').onclick = () => (RP.estado().timer ? RP.pausar() : RP.tocar());
  $('rpStep').onclick = () => RP.passo(1);
  $('rpBack').onclick = () => RP.sair();
  $('rpVel').onchange = (e) => RP.setVelocidade(Number(e.target.value));
  document.addEventListener('keydown', (e) => {
    if (!RP?.ativo() || C.state.view !== 'mesa' || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName) || document.querySelector('dialog[open]')) return;
    if (e.key === ' ') {
      e.preventDefault();
      RP.estado().timer ? RP.pausar() : RP.tocar();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      RP.passo(1);
    }
  });
}
export function onReplay(on) {
  $('replayBar').hidden = !on;
  $('mesa').classList.toggle('em-replay', on);
  M.boleta = null;
  M.desenhar = false;
  requestAnimationFrame(() => C.chart.resize());
}
export const sairReplay = (o) => RP?.sair(o);
export const emReplay = () => Boolean(RP?.ativo());

// ---------- ganchos do app ----------
export function onAnalysis() {
  if (!C || C.state.view !== 'mesa') return;
  renderBotPanel();
  renderPrevia();
  renderGaveta();
  renderLista();
}
let tickRaf = 0;
export function onTick() {
  if (!C || C.state.view !== 'mesa' || tickRaf) return;
  tickRaf = requestAnimationFrame(() => {
    tickRaf = 0;
    if (M.tipo === 'mercado' && M.boleta) {
      M.boleta.entrada = precoAgora();
      C.chart.setPlano(planoBoleta());
    }
    renderPrevia();
    if (M.aba === 'posicoes') renderGaveta();
  });
}
export function onSymbolChange() {
  if (!C) return;
  M.boleta = null;
  M.desenhar = false;
  M.parecer = null;
  if ($('boletaParecerOut')) $('boletaParecerOut').innerHTML = '';
  if (C.state.view === 'mesa') {
    C.chart.setPlano(null);
    renderLista();
  }
}
// primeira análise do ativo novo: boleta parte do preço atual com stop de 1 ATR
export function onFirstData() {
  if (!C || C.state.view !== 'mesa') return;
  if (!M.boleta || M.boleta.entrada == null) resetBoleta();
  C.chart.setPlano(planoBoleta());
}
export const resumoMesa = () => (M.previa && !M.previa.erro ? `${LADO[M.lado]} ${M.previa.lotesTxt} ${M.previa.unidade}: risco ${M.previa.riscoTxt}${M.previa.ganhoTxt ? `, ganho no alvo ${M.previa.ganhoTxt}` : ''}.` : null);
export const semaforoAtual = () => M.semaforo || null;
