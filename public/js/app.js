import { CandleChart } from './chart.js';
import { Narrator } from './voice.js';
import { BLOCKS, PRESETS, DEFAULT_LAYOUT, normalizeLayout, loadLayout, saveLayout, moveBlock, toggleBlock, setWidth, applyPreset, presetMatching, parseRoute, parseDeepLink, carouselItems } from './prefs.js';
import { api, playIntro, showAuth, maybeShowVideo } from './access.js';
import { initTools, onSymbolChange, checkAlerts, renderDiario, decorateAssets, resumoParecer, refreshChips, getMercados, isFav, toggleFavorito, notasDiario } from './tools.js';
import { initPalette } from './palette.js';
import { forcaSinal, concordancia, viesFrase, rrTexto, riscoCenario, ordenarCenarios, resumoHermes, velaImportante, mudancasSessao } from './explica.js';
import { initInfo, addInfo, refreshInfo } from './info.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : null);
const store = window.localStorage;
const BRT = 'America/Sao_Paulo';
const MODULES = { projecoes: 'Projeções', conta: 'Conta demo', bot: 'Bot', cerebro: 'Cérebro' };
const MODULE_GENDER = { projecoes: 'as', conta: 'a', bot: 'o', cerebro: 'o' };

const state = {
  cfg: null,
  platform: store.getItem('npt-platform') || 'mt5',
  symbol: null,
  tf: store.getItem('npt-tf') || 'M5',
  snap: null,
  es: null,
  pollTimer: null,
  newsTimer: null,
  clockTimer: null,
  history: [],
  lastPrice: null,
  seen: new Set(),
  power: store.getItem('npt-power') !== '0',
  layout: loadLayout(store),
  view: 'painel',
  modules: Object.fromEntries(Object.keys(MODULES).map((k) => [k, store.getItem(`npt-mod-${k}`) === '1'])),
  carPaused: store.getItem('npt-car-paused') === '1',
  carFiltro: store.getItem('npt-car-filtro') || 'todas',
  carVel: store.getItem('npt-car-vel') || 'normal',
  carHoriz: null,
};
const chart = new CandleChart($('chart'));
const narrator = new Narrator({ api });

// Plataforma salva já no primeiro paint (o select vem com as três opções no HTML)
$('platformSel').value = state.platform;

// ---------- módulos carregados sob demanda ----------
// Conta demo, bot e cérebro (trading.js puxa demo, bot e cérebro) só quando a tela ou o bloco aparece.
let tradingMod = null;
let tradingP = null;
let tradingCtx = null;
function ensureTrading() {
  if (!tradingP) {
    tradingP = (async () => {
      while (!tradingCtx) await new Promise((r) => setTimeout(r, 50));
      const m = await import('./trading.js');
      await m.initTrading(tradingCtx);
      tradingMod = m;
      m.onAnalysis();
      m.renderAll();
      refreshInfo();
      return m;
    })();
  }
  return tradingP;
}
// no replay a conta demo, o bot e o cérebro ficam parados (o replay tem conta própria)
const onAnalysis = () => {
  if (!state.replayOn) tradingMod?.onAnalysis();
  mesaMod?.onAnalysis();
};
const onTick = (c) => {
  if (state.replayOn) return;
  tradingMod?.onTick(c);
  mesaMod?.onTick(c);
};
const renderAll = () => tradingMod?.renderAll();
const allTrades = () => tradingMod?.allTrades() || [];
const TRADING_VIEWS = ['mesa', 'projecoes', 'conta', 'bot', 'cerebro', 'diario', 'relatorio'];

// ---------- Mesa (tela principal) ----------
let mesaMod = null;
let mesaP = null;
function ensureMesa() {
  if (!mesaP) {
    mesaP = (async () => {
      while (!tradingCtx) await new Promise((r) => setTimeout(r, 50));
      const m = await import('./mesa.js');
      await m.initMesa({
        state, chart, api, addMsg, toast, switchTo, refreshInfo, ensureTrading,
        fmtPrice: tradingCtx.fmtPrice,
        plat, asset,
        mercados: getMercados, isFav, toggleFav: toggleFavorito, notasDiario,
        moduleOn: tradingCtx.moduleOn,
        setModule,
        onReplayStart() {
          state.replayOn = true;
          stopLive();
          chart.offset = 0;
          mesaMod?.onReplay(true);
        },
        onReplayStep(snap) {
          state.snap = snap;
          chart.setData(snap.candles, snap.analysis, snap.spec.decimals);
          renderAnalysis(snap.analysis);
          setFeed(snap.status.simulado ? 'sim' : 'live', snap.status.simulado ? 'Replay com dados simulados' : 'Replay de um dia passado', 'Vela a vela, sem nada do futuro.');
          mesaMod?.onAnalysis();
        },
        onReplayEnd({ retomar = true } = {}) {
          state.replayOn = false;
          chart.marks = [];
          chart.setProjections([]);
          mesaMod?.onReplay(false);
          if (retomar) switchTo(state.symbol, state.tf);
        },
      });
      mesaMod = m;
      refreshInfo();
      return m;
    })();
  }
  return mesaP;
}
// liga ou desliga um módulo (conta, bot, cérebro, projeções) como o interruptor da tela dele
function setModule(k, on) {
  state.modules[k] = on;
  store.setItem(`npt-mod-${k}`, on ? '1' : '0');
  if (on) ensureTrading();
  renderModules();
  renderAll();
  onAnalysis();
}

// ---------- toasts discretos no canto ----------
function toast(texto, tipo = 'info') {
  const box = $('toasts');
  if (!box) return;
  const el = document.createElement('div');
  el.className = `toast ${tipo}`;
  el.textContent = texto;
  box.append(el);
  while (box.children.length > 4) box.firstChild.remove();
  setTimeout(() => el.classList.add('out'), 4200);
  setTimeout(() => el.remove(), 4600);
}
// precisa da conta já? (tela aberta, bloco da conta no Painel ou algum módulo ligado)
function needsTrading() {
  if (TRADING_VIEWS.includes(state.view)) return true;
  if (Object.values(state.modules).some(Boolean)) return true;
  return state.view === 'painel' && state.layout.visible.conta && blockAllowed('conta');
}
function maybeTrading() {
  if (tradingP || !needsTrading()) return;
  const go = () => ensureTrading();
  if ('requestIdleCallback' in window) requestIdleCallback(go, { timeout: 1500 });
  else setTimeout(go, 300);
}
let carouselMod = null;
async function carousel() {
  if (!carouselMod) {
    carouselMod = await import('./carousel.js');
    carouselMod.installImageFallback();
  }
  return carouselMod;
}
const mqMobile = window.matchMedia('(max-width: 900px)');

const timeFmt = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: BRT });
const timeSecFmt = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: BRT });
const dateTimeFmt = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: BRT });
const shortWhen = (t) => (Date.now() - t < 20 * 3600e3 ? timeFmt.format(new Date(t)) : dateTimeFmt.format(new Date(t)));

const plat = () => state.cfg.plataformas.find((p) => p.id === state.platform) || state.cfg.plataformas[0];
const asset = (sym = state.symbol) => plat().ativos.find((a) => a.symbol === sym);
const curSymbol = (moeda) => (moeda === 'BRL' ? 'R$' : 'US$');

// =====================================================================
// Início
// =====================================================================
async function init(pre) {
  // config e public-config já foram pedidas em paralelo no boot()
  const [cfg, pub] = await Promise.all([pre.config, pre.pub]);
  state.cfg = cfg;
  store.setItem('npt-modo', cfg.modo);
  applyPublicConfig(pub.data);
  if (!state.cfg.plataformas.some((p) => p.id === state.platform)) state.platform = state.cfg.plataformaPadrao;
  if (!state.cfg.timeframes.includes(state.tf)) state.tf = 'M5';

  // plataforma
  const sel = $('platformSel');
  sel.innerHTML = state.cfg.plataformas.map((p) => `<option value="${esc(p.id)}">${esc(p.nome)}</option>`).join('');
  sel.value = state.platform;
  sel.onchange = () => setPlatform(sel.value);

  // ativos e tempo gráfico
  $('assets').addEventListener('click', (e) => {
    const b = e.target.closest('[data-sym]');
    if (b && b.dataset.sym !== state.symbol) switchTo(b.dataset.sym, state.tf);
  });
  $('tfs').innerHTML = state.cfg.timeframes.map((tf) => `<button type="button" data-tf="${tf}" aria-pressed="false">${tf}</button>`).join('');
  $('tfs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tf]');
    if (b && b.dataset.tf !== state.tf) switchTo(state.symbol, b.dataset.tf);
  });

  // voz
  renderVoiceBtn();
  $('voiceBtn').onclick = () => {
    narrator.toggle();
    if (narrator.on) state.lastHermes = 0;
    renderVoiceBtn();
    addMsg(narrator.on ? 'Narração ligada. Vou falar cada mudança no gráfico, e o chat continua aberto.' : 'Narração desligada. As mudanças continuam aparecendo aqui no chat.', 'ia');
  };

  $('chatForm').onsubmit = onChat;
  $('riskForm').onsubmit = onRisk;
  $('carPause').onclick = () => {
    state.carPaused = !state.carPaused;
    store.setItem('npt-car-paused', state.carPaused ? '1' : '0');
    renderCarPause();
  };
  // filtro e velocidade do carrossel (valem para as duas faixas e ficam salvos)
  document.querySelector('[data-block="carrosseis"]').addEventListener('click', (e) => {
    const f = e.target.closest('[data-car-filtro]');
    const v = e.target.closest('[data-car-vel]');
    if (f) {
      state.carFiltro = f.dataset.carFiltro;
      store.setItem('npt-car-filtro', state.carFiltro);
      renderCarousels();
    } else if (v) {
      state.carVel = v.dataset.carVel;
      store.setItem('npt-car-vel', state.carVel);
      renderCarousels();
    }
  });
  renderCarPause();

  setupNav();
  setupModules();
  setupPersonalize();
  $('powerBtn').onclick = () => setPower(!state.power);
  $('powerOn').onclick = () => setPower(true);

  applyPlatformUi();
  setupInfo();
  setupClockToggle();
  setupTema();
  setupPaleta();
  setupProfile();
  window.addEventListener('hashchange', () => route(true));
  route(false);
  setPower(state.power, { initial: true });
  state.booted = true;
  document.fonts?.ready.then(() => chart.draw());
}

// =====================================================================
// Plataforma
// =====================================================================
function setPlatform(id) {
  state.platform = id;
  store.setItem('npt-platform', id);
  applyPlatformUi();
  if (state.power) switchTo(state.symbol, state.tf);
  refreshChips();
}

function applyPlatformUi() {
  const p = plat();
  const saved = store.getItem(`npt-symbol-${p.id}`);
  state.symbol = p.ativos.some((a) => a.symbol === saved) ? saved : p.ativos[0].symbol;
  const tfSalvo = store.getItem(`npt-tf-${p.id}`);
  if (tfSalvo && state.cfg.timeframes.includes(tfSalvo)) state.tf = tfSalvo;
  $('platformSel').value = p.id;
  $('assets').innerHTML = p.ativos
    .map((a) => `<button type="button" data-sym="${esc(a.symbol)}" aria-pressed="false"><b translate="no">${esc(a.symbol)}</b><span>${esc(a.curto)}</span></button>`)
    .join('');
  document.querySelectorAll('.cur').forEach((el) => (el.textContent = curSymbol(p.moeda)));
  $('riskForm').saldo.value = p.moeda === 'BRL' ? '5000' : '1000';
  $('riskOut').textContent = '';
  document.querySelectorAll('[data-conta="saldo"]').forEach((el) => (el.textContent = `${curSymbol(p.moeda)} —`));
  renderClock(state.snap?.status?.mercado);
  decorateAssets();
}

// =====================================================================
// Liga/desliga do dashboard
// =====================================================================
function setPower(on, { initial = false } = {}) {
  state.power = on;
  store.setItem('npt-power', on ? '1' : '0');
  document.body.classList.toggle('power-off', !on);
  const b = $('powerBtn');
  b.setAttribute('aria-pressed', String(on));
  $('powerLabel').textContent = on ? 'Dashboard ligado' : 'Dashboard desligado';
  b.title = on ? 'Desligar o dashboard: para gráfico, notícias, voz, bot e cérebro' : 'Ligar o dashboard';
  $('offScreen').hidden = on;
  document.querySelectorAll('.view').forEach((v) => (v.hidden = !on || v.dataset.view !== state.view));
  renderModules();
  if (on) {
    switchTo(state.symbol, state.tf);
    clearInterval(state.clockTimer);
    state.clockTimer = setInterval(() => renderClock(state.snap?.status?.mercado), 60e3);
    state.sessoesAntes = null;
  } else {
    stopLive();
    clearInterval(state.newsTimer);
    clearInterval(state.clockTimer);
    narrator.stop();
    setFeed('off', 'Dashboard desligado');
    if (!initial) $('powerOn').focus();
  }
  if (on && !initial && document.activeElement === document.body) $('main').focus();
}

function stopLive() {
  state.es?.close();
  state.es = null;
  clearTimeout(state.pollTimer);
  state.pollTimer = null;
  state.pollGen = (state.pollGen || 0) + 1; // invalida consultas em andamento
}

// =====================================================================
// Rotas por hash e posicionamento dos blocos
// =====================================================================
function route(moveFocus) {
  const view = parseRoute(location.hash);
  // deep link: #/mercado?p=b3&s=WDO&tf=M5
  const dl = parseDeepLink(location.hash);
  let mudou = false;
  if (dl.p && dl.p !== state.platform && state.cfg.plataformas.some((p) => p.id === dl.p)) {
    state.platform = dl.p;
    store.setItem('npt-platform', dl.p);
    applyPlatformUi();
    mudou = true;
  }
  if (dl.s && dl.s !== state.symbol && plat().ativos.some((a) => a.symbol === dl.s)) {
    state.symbol = dl.s;
    mudou = true;
  }
  if (dl.tf && dl.tf !== state.tf) {
    state.tf = dl.tf;
    mudou = true;
  }
  if (dl.t) {
    state.jumpT = dl.t;
    if (!mudou && state.snap) setTimeout(() => chart.jumpTo(dl.t), 50);
  }
  if (mudou && state.booted && state.power) switchTo(state.symbol, state.tf);
  const antes = state.view;
  state.view = view;
  document.body.dataset.view = view;
  if (antes === 'mesa' && view !== 'mesa') {
    if (state.replayOn) mesaMod?.sairReplay();
    mesaMod?.onLeave();
  }
  document.querySelectorAll('.view').forEach((v) => (v.hidden = !state.power || v.dataset.view !== view));
  document.querySelectorAll('#sidenav a[data-route]').forEach((a) => (a.dataset.route === view ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  placeBlocks();
  closeDrawer();
  if (view === 'personalizar') {
    renderPersonalize();
    setupMesaCfg();
  }
  if (view === 'mesa' && state.booted) ensureMesa().then((m) => m.onEnter());
  if (view === 'diario') ensureTrading().then((m) => (renderDiario(allTrades()), m.renderMetas()));
  if (view === 'relatorio') {
    Promise.all([ensureTrading(), import('./relatorio.js')]).then(([m, rel]) => rel.renderRelatorio($('relatorioView'), { trades: allTrades(), notas: notasDiario(), metas: m.metasAtuais(), pareceres: m.pareceres(), saldoRef: 10000, fmtPrice: tradingCtx.fmtPrice, usuario: tradingCtx.usuario }));
  }
  else if (TRADING_VIEWS.includes(view)) ensureTrading();
  renderAll();
  refreshInfo();
  if (moveFocus) $('main').focus({ preventScroll: true });
  window.scrollTo({ top: 0 });
}

function blockEl(id) {
  return document.querySelector(`[data-block="${id}"]`);
}

function placeBlocks() {
  const storeEl = $('blockStore');
  // devolve tudo ao depósito
  for (const b of BLOCKS) storeEl.append(blockEl(b.id));
  if (state.view === 'painel') {
    const grid = $('painelGrid');
    const visible = state.layout.order.filter((id) => state.layout.visible[id] && blockAllowed(id));
    for (const id of visible) {
      const el = blockEl(id);
      el.classList.toggle('w-larga', state.layout.width[id] === 'larga');
      grid.append(el);
    }
    $('painelEmpty').hidden = visible.length > 0;
  } else if (state.view === 'mercado' || state.view === 'mesa') {
    for (const slot of document.querySelectorAll(`section.view[data-view="${state.view}"] [data-slot]`)) {
      if (!blockAllowed(slot.dataset.slot)) continue;
      const el = blockEl(slot.dataset.slot);
      el.classList.remove('w-larga');
      slot.append(el);
    }
  }
  requestAnimationFrame(() => chart.resize());
  maybeTrading();
}

// =====================================================================
// Menu lateral (recolhível no desktop, gaveta no celular)
// =====================================================================
function setupNav() {
  if (store.getItem('npt-nav') === 'mini') document.body.classList.add('nav-mini');
  const btn = $('navBtn');
  const sync = () => {
    const mobile = mqMobile.matches;
    const open = mobile ? document.body.classList.contains('drawer-open') : !document.body.classList.contains('nav-mini');
    btn.setAttribute('aria-expanded', String(open));
    btn.setAttribute('aria-label', mobile ? (open ? 'Fechar menu' : 'Abrir menu') : open ? 'Recolher menu' : 'Expandir menu');
    $('scrim').hidden = !(mobile && open);
    const nav = $('sidenav');
    if (mobile && !open) nav.setAttribute('inert', '');
    else nav.removeAttribute('inert');
  };
  btn.onclick = () => {
    if (mqMobile.matches) {
      document.body.classList.toggle('drawer-open');
      sync();
      if (document.body.classList.contains('drawer-open')) $('sidenav').querySelector('a')?.focus();
    } else {
      document.body.classList.toggle('nav-mini');
      store.setItem('npt-nav', document.body.classList.contains('nav-mini') ? 'mini' : 'full');
      sync();
      requestAnimationFrame(() => chart.resize());
    }
  };
  $('scrim').onclick = () => closeDrawer(true);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.body.classList.contains('drawer-open')) closeDrawer(true);
  });
  mqMobile.addEventListener('change', () => {
    document.body.classList.remove('drawer-open');
    sync();
  });
  closeDrawer.sync = sync;
  sync();
}
function closeDrawer(returnFocus = false) {
  if (!document.body.classList.contains('drawer-open')) return;
  document.body.classList.remove('drawer-open');
  closeDrawer.sync?.();
  if (returnFocus) $('navBtn').focus();
}

// =====================================================================
// Módulos (Projeções, Conta demo, Bot, Cérebro): por enquanto só o estado liga/desliga
// =====================================================================
function setupModules() {
  document.querySelectorAll('.switch[data-module]').forEach((b) => {
    b.onclick = () => {
      const k = b.dataset.module;
      state.modules[k] = !state.modules[k];
      store.setItem(`npt-mod-${k}`, state.modules[k] ? '1' : '0');
      if (state.modules[k]) ensureTrading();
      renderModules();
      renderAll();
      onAnalysis();
    };
  });
}
function renderModules() {
  document.querySelectorAll('.switch[data-module]').forEach((b) => {
    const k = b.dataset.module;
    const adminOff = motorOff(k === 'projecoes' ? 'analise' : k === 'conta' ? 'risco' : k);
    const on = state.power && state.modules[k] && !adminOff;
    b.setAttribute('aria-pressed', String(on));
    b.disabled = !state.power || adminOff;
    const g = MODULE_GENDER[k];
    const nome = MODULES[k];
    b.querySelector('.sw-label').textContent = adminOff ? `${nome}: desligado pelo administrador` : !state.power ? `${nome} parad${g === 'as' ? 'as' : g === 'a' ? 'a' : 'o'} (dashboard desligado)` : `${nome} ${on ? `ligad${g}` : `desligad${g}`}`;
  });
  $('contaEstado').textContent = state.power && state.modules.conta ? 'Ligada' : 'Desligada';
}

// =====================================================================
// Personalizar
// =====================================================================
const ICON_UP = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>';
const ICON_DOWN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

function setupPersonalize() {
  document.querySelector('.presets').innerHTML = Object.entries(PRESETS)
    .map(([k, p]) => `<button type="button" data-preset="${k}" aria-pressed="false">${esc(p.nome)}</button>`)
    .join('');
  document.querySelector('.presets').addEventListener('click', (e) => {
    const b = e.target.closest('[data-preset]');
    if (!b) return;
    commitLayout(applyPreset(b.dataset.preset), `Predefinição ${PRESETS[b.dataset.preset].nome} aplicada.`);
  });
  $('resetLayout').onclick = () => commitLayout(applyPreset('completo'), 'Layout padrão restaurado.');
  $('blockList').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-act]');
    if (!b) return;
    const id = b.closest('li').dataset.id;
    const nome = BLOCKS.find((x) => x.id === id).nome;
    if (b.dataset.act === 'up' || b.dataset.act === 'down') {
      commitLayout(moveBlock(state.layout, id, b.dataset.act), `${nome} ${b.dataset.act === 'up' ? 'subiu' : 'desceu'}.`, `[data-id="${id}"] [data-act="${b.dataset.act}"]`);
    } else if (b.dataset.act === 'width') {
      commitLayout(setWidth(state.layout, id, b.dataset.w), `${nome} com largura ${b.dataset.w}.`, `[data-id="${id}"] [data-w="${b.dataset.w}"]`);
    }
  });
  $('blockList').addEventListener('change', (e) => {
    if (e.target.type !== 'checkbox') return;
    const id = e.target.closest('li').dataset.id;
    commitLayout(toggleBlock(state.layout, id, e.target.checked), `${BLOCKS.find((x) => x.id === id).nome} ${e.target.checked ? 'visível' : 'oculto'} no Painel.`, `[data-id="${id}"] input`);
  });
}

function commitLayout(layout, msg, refocus) {
  state.layout = layout;
  saveLayout(store, layout);
  renderPersonalize();
  placeBlocks();
  $('persStatus').textContent = msg;
  if (refocus) {
    const el = document.querySelector(`#blockList ${refocus}`);
    if (el && !el.disabled) el.focus();
    else document.querySelector(`#blockList ${refocus.split(' ')[0]} input`)?.focus();
  }
}

function renderPersonalize() {
  const current = presetMatching(state.layout);
  document.querySelectorAll('[data-preset]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.preset === current)));
  const n = state.layout.order.length;
  $('blockList').innerHTML = state.layout.order
    .map((id, i) => {
      const b = BLOCKS.find((x) => x.id === id);
      const liberado = blockAllowed(id);
      const on = state.layout.visible[id] && liberado;
      const w = state.layout.width[id];
      return `<li data-id="${id}" class="${on ? '' : 'is-off'}">
        <input type="checkbox" id="vis-${id}" ${on ? 'checked' : ''} ${liberado ? '' : 'disabled'} aria-describedby="desc-${id}" />
        <label for="vis-${id}"><span class="bname">${esc(b.nome)}</span><br /><span class="bdesc" id="desc-${id}">${liberado ? esc(b.descricao) : 'Desligado pelo administrador.'}</span></label>
        <div class="wsel" role="group" aria-label="Largura de ${esc(b.nome)}">
          <button type="button" data-act="width" data-w="normal" aria-pressed="${w === 'normal'}">Normal</button>
          <button type="button" data-act="width" data-w="larga" aria-pressed="${w === 'larga'}">Larga</button>
        </div>
        <div class="moves">
          <button type="button" data-act="up" aria-label="Subir ${esc(b.nome)}" ${i === 0 ? 'disabled' : ''}>${ICON_UP}</button>
          <button type="button" data-act="down" aria-label="Descer ${esc(b.nome)}" ${i === n - 1 ? 'disabled' : ''}>${ICON_DOWN}</button>
        </div>
      </li>`;
    })
    .join('');
}

// =====================================================================
// Dados ao vivo
// =====================================================================
function renderVoiceBtn() {
  const b = $('voiceBtn');
  b.setAttribute('aria-pressed', String(narrator.on));
  $('voiceLabel').textContent = narrator.on ? 'Narração ligada' : 'Narração desligada';
  b.setAttribute('aria-label', narrator.on ? 'Narração ligada, clique para desligar' : 'Narração desligada, clique para ligar');
  $('chatMode').textContent = narrator.on ? 'Voz e texto' : 'Só texto';
  if (!narrator.supported) {
    b.disabled = true;
    b.title = 'Este navegador não tem síntese de voz. O chat continua funcionando.';
  }
}

function switchTo(symbol, tf, { jumpT = null } = {}) {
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
  if (state.power && symbol === state.symbol && tf === state.tf && gen === state.pollGen) state.pollTimer = setTimeout(() => poll(symbol, tf, gen), wait);
}

const decimals = () => state.snap?.spec?.decimals ?? asset()?.decimals ?? 2;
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
    $('change').textContent = `${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(2).replace('.', ',')}% na vela`;
    $('change').className = `chg ${d >= 0 ? 'up' : 'down'}`;
    $('barChg').textContent = `${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(2).replace('.', ',')}%`;
    $('barChg').className = `num ${d >= 0 ? 'up' : 'down'}`;
  }
  $('barSym').textContent = state.symbol;
  $('barPx').textContent = fmt(lastC.c);
  $('barAsset').dataset.state = state.snap.status?.simulado ? 'sim' : 'live';
  $('barAsset').title = state.snap.status?.simulado ? 'Dados simulados, sem cotação real' : `Fonte: ${state.snap.status?.fonteNome || ''}`;
}

function setFeed(kind, text, title = '') {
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
  if (st.simulado) setFeed('sim', 'Simulado, sem dados reais', st.motivoFallback || 'A fonte de dados não respondeu ou não está configurada.');
  // o selo diz só a fonte e o atraso; o detalhe técnico (falha da fonte principal, intervalo) fica no tooltip
  else setFeed('live', `Ao vivo, ${fonte}${st.atrasoMin ? `, atraso de cerca de ${st.atrasoMin} min` : ''}`, [atraso ? `${fonte} entrega a cotação com cerca de ${st.atrasoMin} minutos de atraso.` : '', pollMs ? `Atualiza a cada ${pollMs / 1000} s.` : '', st.aviso || ''].filter(Boolean).join(' '));
  const aj = st.ajuste;
  $('ajusteNote').hidden = !aj;
  if (aj) $('ajusteNote').textContent = `Ajuste oficial do último pregão (${aj.contrato}, vence ${new Date(`${aj.vencimento}T12:00:00Z`).toLocaleDateString('pt-BR')}): ${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(aj.ajuste)} · brapi.dev`;
  renderClock(st.mercado);
  const ref = st.referencia ? ` ${st.referencia}` : '';
  $('marketNote').textContent = [st.mercado.observacao, ...st.mercado.eventos].filter(Boolean).join(' ') + (st.atrasoMin && !st.simulado ? ` Cotação com atraso de cerca de ${st.atrasoMin} minutos.` : '') + ref;
  for (const ev of st.mercado.eventos) if (!state.lastEvents?.includes(ev)) addMsg(ev, 'ia');
  state.lastEvents = st.mercado.eventos;
  checkSessoes();
}

// ---------- relógio de sessões (horário de Brasília) ----------
function tzOffsetMin(tz, date) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(date).map((x) => [x.type, x.value]));
  return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - date.getTime()) / 60000);
}
function renderClock(mercado) {
  const now = new Date();
  const brt = tzOffsetMin(BRT, now);
  const pct = (m) => `${(((m % 1440) + 1440) % 1440) / 14.4}%`;
  const defs = state.cfg.sessoes.filter((s) => plat().sessoes.includes(s.id));
  const parts = [];
  defs.forEach((s, lane) => {
    const start = (((s.abre - tzOffsetMin(s.tz, now) + brt) % 1440) + 1440) % 1440;
    const len = s.fecha - s.abre;
    const on = mercado?.sessions?.find((x) => x.id === s.id)?.ativa ? ' on' : '';
    const top = lane * 11 + 3;
    const pieces = start + len > 1440 ? [[start, 1440 - start], [0, start + len - 1440]] : [[start, len]];
    parts.push(`<span class="track" style="top:${top}px"></span>`);
    pieces.forEach(([a, l]) => parts.push(`<span class="seg-s${on}" style="top:${top}px;left:${pct(a)};width:${l / 14.4}%"></span>`));
    const hh = (m) => `${Math.floor(m / 60) % 24}h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`;
    const center = (start + len / 2) % 1440;
    const pos = start + len <= 1440 && center < 720 ? `left:calc(${pct(start + len)} + 4px)` : `right:calc(${100 - start / 14.4}% + 4px)`;
    parts.push(`<span class="lbl${on}" style="top:${top - 2}px;${pos}">${esc(s.nome)} ${hh(start)}–${hh(start + len)}</span>`);
  });
  const nowMin = (((now.getUTCHours() * 60 + now.getUTCMinutes() + brt) % 1440) + 1440) % 1440;
  const ativas = (mercado?.sessions || []).filter((s) => s.ativa && plat().sessoes.includes(s.id)).map((s) => s.nome);
  const ev = mercado?.eventos?.[0];
  $('clockSum').innerHTML = `<b>${timeFmt.format(now)}</b> · ${ativas.length ? `Abertas: ${esc(ativas.join(', '))}` : 'Nenhuma sessão desta plataforma aberta'}${ev ? ` · <span class="warn-t">${esc(ev.replace(/:.*$/, ''))}</span>` : mercado?.aberto === false ? ' · <span class="muted">mercado fechado</span>' : ''}`;
  const clock = $('clock');
  clock.style.height = `${defs.length * 11 + 16}px`;
  clock.setAttribute('aria-label', `Sessões em horário de Brasília. Agora ${timeFmt.format(now)}. ${ativas.length ? `Abertas: ${ativas.join(', ')}.` : 'Nenhuma sessão desta plataforma aberta.'}`);
  clock.innerHTML = `${parts.join('')}<span class="now" style="left:${pct(nowMin)};height:${defs.length * 11 + 1}px"></span><span class="hours" aria-hidden="true" style="top:${defs.length * 11 + 3}px"><span>0h</span><span>6h</span><span>12h</span><span>18h</span><span>24h</span></span>`;
}

// ---------- leitura ----------
const VIES = { comprador: 'Viés comprador', vendedor: 'Viés vendedor', neutro: 'Sem viés claro' };
const LADO = { compra: 'Compra', venda: 'Venda', aguardar: 'Aguardar' };

function renderAnalysis(a) {
  renderPrice();
  document.body.classList.remove('loading-data');
  if (state.jumpT && state.snap?.candles?.length) {
    const t = state.jumpT;
    state.jumpT = null;
    setTimeout(() => chart.jumpTo(t), 0);
  }
  mesaMod?.onFirstData();
  if (!a?.pronto) { $('biasLabel').textContent = a?.motivo || 'Carregando…'; return; }
  const { score, vies, fatores } = a.confluencia;
  const forca = forcaSinal(score);
  $('biasLabel').textContent = VIES[vies];
  $('biasLabel').className = `bias-label ${vies === 'comprador' ? 'up' : vies === 'vendedor' ? 'down' : ''}`;
  $('biasScore').innerHTML = `<span class="forca" data-n="${forca.nivel}">${forca.texto}</span> <small class="num">${score > 0 ? '+' : score < 0 ? '−' : ''}${Math.abs(score)}</small>`;
  $('biasScore').title = `A pontuação vai de −100 (venda) a +100 (compra). Abaixo de 25 é fraca, de 25 a 49 moderada, 50 ou mais forte.`;
  $('biasBar').style.left = `calc(${(score + 100) / 2}% - 1.5px)`;
  const lastClosed = state.snap.candles.at(-2);
  $('readWhen').textContent = lastClosed ? `vela das ${timeFmt.format(new Date(lastClosed.t * 1000))}` : '';
  const facts = [
    ['Estrutura', a.estrutura.tendencia],
    ['RSI 14', a.rsi?.toFixed(1).replace('.', ',')],
    ['Variação média (ATR)', fmt(a.atr)],
    ['Médias 20 / 50', `${fmt(a.ema20)} / ${fmt(a.ema50)}`],
    ['Padrão de vela', a.padroes.map((p) => p.nome).join(', ') || 'nenhum'],
    ['Divergência', a.divergencia ? `de ${a.divergencia.tipo}` : 'nenhuma'],
  ];
  $('facts').innerHTML = facts.map(([k, v]) => `<div><dt>${k}</dt><dd title="${esc(v)}">${esc(v)}</dd></div>`).join('');
  // descrição do gráfico para leitor de tela (o canvas não tem texto)
  const ultima = state.snap?.candles?.at(-1);
  $('chart').setAttribute('aria-label', `Gráfico de velas de ${state.symbol} no ${state.tf}${ultima ? `, último preço ${fmt(ultima.c)}` : ''}. Estrutura ${a.estrutura.tendencia}, ${viesFrase(vies, score)}, ${forca.texto.toLowerCase()}. ${a.zonas?.length || 0} zonas de suporte e resistência desenhadas.`);
  const conc = concordancia(fatores, score);
  $('biasWhy').textContent = `${conc.total ? `${conc.concordam} de ${conc.total} sinais concordam com o viés.` : 'Nenhum sinal forte agora.'} A força do sinal mostra quantos concordam, não a chance de acerto.`;
  $('biasWhy').title = fatores.map((f) => `${f.peso > 0 ? '+' : ''}${f.peso} ${f.texto}`).join('\n');
  const moeda = plat().moeda;
  const card = ({ c, i }, fraco) => {
    const risco = c.entrada != null ? riscoCenario(c, a.atr) : null;
    return `
    <article class="scn${c.favorecido ? ' fav' : ''}${fraco ? ' weak' : ''}" data-lado="${c.lado}">
      <div class="t"><span>${esc(c.titulo)}</span><span class="tag">${c.bloqueado ? 'Bloqueado · ' : fraco ? 'Fraco · ' : c.favorecido ? 'Favorecido · ' : ''}${LADO[c.lado]}</span></div>
      <p>${esc(c.gatilho)}</p>
      ${c.bloqueado ? `<p class="blocked">${esc(c.bloqueado.texto)}</p>` : ''}
      ${c.entrada != null ? `<div class="lv"><span>Entrada<b>${fmt(c.entrada)}</b></span><span>Stop<b>${fmt(c.stop)}</b></span><span>Alvo<b>${fmt(c.alvo)}</b></span></div>
      <p class="risk-line"><span class="risk-tag" data-r="${risco.nivel}">Risco ${risco.nivel}</span> <span class="muted">${esc(risco.motivos.join('; '))}.</span></p>
      <p class="rr-line">${rrTexto(c.rr, moeda).replace(/^p/, 'P')}.${fraco ? ' <span class="muted">Alvo menor que 1,5 vez o risco: cenário fraco.</span>' : ''}</p>
      <p>${esc(c.invalidacao)}</p>
      <div class="row"><button type="button" class="link-btn" data-use="${i}">Levar para a calculadora</button>${c.bloqueado ? '' : `<button type="button" class="link-btn" data-operar="${i}">Operar este cenário na conta demo</button>`}</div>` : ''}
    </article>`;
  };
  const { bons, fracos } = ordenarCenarios(a.cenarios);
  const abertoMais = $('scenarios').querySelector('details.more')?.open;
  $('scenarios').innerHTML = bons.map((x) => card(x, false)).join('') + (fracos.length ? `<details class="more"${abertoMais ? ' open' : ''}><summary>Ver mais ${fracos.length} cenário${fracos.length > 1 ? 's' : ''} fraco${fracos.length > 1 ? 's' : ''}</summary>${fracos.map((x) => card(x, true)).join('')}</details>` : '');
  renderRuleNotes(a);
  reportRuleTriggers(a);
  $('scenarios').querySelectorAll('[data-operar]').forEach((b) => (b.onclick = async () => {
    try {
      const m = await ensureTrading();
      m.operarCenario(a.cenarios[+b.dataset.operar]);
    } catch (e) {
      addMsg(e.message, 'ia', Date.now(), false);
    }
  }));
  $('scenarios').querySelectorAll('[data-use]').forEach((b) => (b.onclick = () => {
    const c = a.cenarios[+b.dataset.use];
    const f = $('riskForm');
    f.entrada.value = raw(c.entrada); f.stop.value = raw(c.stop); f.alvo.value = raw(c.alvo);
    f.closest('details').open = true;
    if (!f.closest('#blockStore')) f.saldo.focus();
  }));
  refreshInfo();
}

// Regras de estudo: as ativas já estão nos fatores; as em teste aparecem aqui, fora da pontuação.
function renderRuleNotes(a) {
  const obs = a.regras?.observacoes || [];
  const ativas = (a.confluencia.fatores || []).filter((f) => f.regra);
  const el = $('ruleNotes');
  el.hidden = !obs.length && !ativas.length;
  el.innerHTML = `${ativas.length ? `<h3>Regras de estudo aplicadas</h3><ul>${ativas.map((f) => `<li><b class="${f.peso > 0 ? 'up' : 'down'}">${f.peso > 0 ? '+' : '−'}${Math.abs(f.peso)}</b> ${esc(f.texto)}</li>`).join('')}</ul>` : ''}
    ${obs.length ? `<h3>Observações de estudo em teste <small class="muted">(não entram na força do sinal)</small></h3><ul>${obs.map((o) => `<li>${esc(o.texto)} <small class="muted">${esc(o.fonte)}</small></li>`).join('')}</ul>` : ''}`;
  addInfo(el, 'estudos', 'Regras de estudo');
}
// Avisa o servidor quais regras dispararam na vela fechada (uma vez por vela). Serve para a estatística do admin.
function reportRuleTriggers(a) {
  if (state.replayOn) return; // vela do replay não conta nos Estudos
  const ids = (a.regras?.disparadas || []).map((r) => r.id);
  const t = state.snap?.candles?.at(-2)?.t;
  const key = `${state.symbol}|${state.tf}|${t}`;
  if (!ids.length || !t || state.lastTrigger === key) return;
  state.lastTrigger = key;
  api('/api/estudos/eventos', { method: 'POST', body: { eventos: [{ tipo: 'disparo', regras: ids, simbolo: state.symbol, tf: state.tf, t }] } }).catch(() => {});
}

function addMsg(texto, who = 'ia', t = Date.now(), speak = true, importante = false) {
  if (!state.power) return;
  const log = $('chatLog');
  log.querySelector('.empty')?.remove();
  const d = document.createElement('div');
  d.className = `msg ${who}`;
  d.innerHTML = `<time datetime="${new Date(t).toISOString()}">${who === 'user' ? 'Você · ' : ''}${timeSecFmt.format(new Date(t))}</time>${esc(texto)}`;
  log.append(d);
  while (log.children.length > 120) log.firstChild.remove();
  log.scrollTop = log.scrollHeight;
  if (importante) d.classList.add('hermes');
  if (who === 'ia' && speak) narrator.speak(texto, { importante });
}

async function onChat(e) {
  e.preventDefault();
  const input = $('chatInput');
  const q = input.value.trim();
  if (!q) return input.focus();
  if (!state.power) return;
  input.value = '';
  addMsg(q, 'user');
  state.history.push({ role: 'user', texto: q });
  try {
    const r = await api('/api/chat', { method: 'POST', body: { pergunta: q, symbol: state.symbol, tf: state.tf, historico: state.history.slice(-6) } });
    if (handleUnauthorized(r.status)) return;
    const d = r.data;
    const txt = d.texto || d.erro;
    addMsg(txt, 'ia');
    state.history.push({ role: 'assistant', texto: txt });
  } catch (err) {
    addMsg(`A pergunta não chegou ao servidor (${err.message}). Verifique a conexão e envie de novo.`, 'ia', Date.now(), false);
  }
}

// ---------- calculadora ----------
function renderRiskSpec() {
  const a = asset();
  $('riskSpec').textContent = a.contrato
    ? `${plat().nome}: 1 ${a.contrato.unidade} = ${a.contrato.lote}. Mínimo ${String(a.contrato.loteMin).replace('.', ',')}. O tamanho do contrato muda entre corretoras.`
    : `${a.nome} é um índice e não é negociado diretamente. Use WIN (mini índice) ou BOVA11 (ETF) para calcular posição.`;
}

const PLURAL = { lote: 'lotes', contrato: 'contratos', 'ação': 'ações', cota: 'cotas' };
async function onRisk(e) {
  e.preventDefault();
  const body = Object.fromEntries(new FormData(e.target).entries());
  body.symbol = state.symbol;
  body.platform = state.platform;
  const out = $('riskOut');
  out.textContent = 'Calculando…';
  try {
    const r = await api('/api/risk', { method: 'POST', body });
    if (handleUnauthorized(r.status)) return;
    const d = r.data;
    if (d.erro) {
      out.innerHTML = `<span class="warn">${esc(d.erro)}</span>`;
      return;
    }
    const money = (v) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: d.moeda }).format(v);
    const q = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 5 }).format(d.lotes);
    const unit = d.lotes === 1 ? d.unidade : PLURAL[d.unidade] || d.unidade;
    const padrao = d.lotesPadrao != null ? `<div class="muted">${d.lotesPadrao} lote${d.lotesPadrao === 1 ? '' : 's'} padrão de 100 + ${d.fracionario} no fracionário.</div>` : '';
    state.calcResumo = `Último cálculo: ${q} ${unit} de ${state.symbol}, arriscando ${money(d.riscoReal)}${d.rr ? ` (${rrTexto(d.rr, d.moeda)})` : ''}.`;
    refreshInfo();
    out.innerHTML = `<div class="big">${q} ${esc(unit)}</div>${padrao}
       <div class="muted">Risco de ${money(d.riscoReal)} (limite ${money(d.riscoValor)})${d.rr ? `. ${rrTexto(d.rr, d.moeda).replace(/^p/, 'P')}: ganho no alvo de ${money(d.ganhoPotencial)}` : ''}.</div>
       ${d.aviso ? `<p class="warn">${esc(d.aviso)}</p>` : ''}`;
  } catch (err) {
    out.innerHTML = `<span class="warn">Não foi possível calcular (${esc(err.message)}). Tente de novo.</span>`;
  }
}

// ---------- calendário econômico real (linhas no gráfico, semáforo e parecer) ----------
async function loadCalendario() {
  const symbol = state.symbol;
  const r = await api(`/api/calendario?symbol=${encodeURIComponent(symbol)}`).catch(() => null);
  if (!r?.ok || symbol !== state.symbol) return;
  state.calendario = r.data;
  const sym = (e) => `${e.pais} ${e.titulo}`;
  chart.eventos = (r.data.eventos || []).map((e) => ({ t: Math.floor(e.t / 1000), rotulo: sym(e), impacto: e.impacto }));
  chart.draw();
  mesaMod?.renderBotPanel();
}

// =====================================================================
// Notícias: 6 quadros (tela Notícias), carrosséis e termômetro (Painel)
// =====================================================================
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

async function loadNews() {
  if (!state.power) return;
  if (motorOff('noticias')) {
    $('newsInfo').textContent = 'O motor de notícias foi desligado pelo administrador.';
    $('newsGrid').innerHTML = '';
    return;
  }
  const symbol = state.symbol;
  $('newsInfo').textContent = 'Atualizando…';
  try {
    // os horizontes saem juntos: o servidor já enfileira as consultas à brapi (uma por vez)
    const list = await Promise.all(HORIZ.map(async (h) => {
      const resp = await fetch(`/api/news?symbol=${encodeURIComponent(symbol)}&h=${h}`);
      if (handleUnauthorized(resp.status)) throw new Error('sessão expirada');
      const d = await resp.json();
      if (d.erro) throw new Error(d.erro);
      return [h, d];
    }));
    if (!state.power || symbol !== state.symbol) return;
    if (!state.power || symbol !== state.symbol) return;
    const horizontes = Object.fromEntries(list);
    const termometro = consolidate(horizontes);
    state.newsAlto = [...horizontes.aovivo.itens, ...horizontes['7d'].itens].filter((n) => n.impacto >= 70 && Date.now() - n.t < 6 * 3600e3 && !horizontes.aovivo.exemplo).sort((a, b) => b.impacto - a.impacto);
    state.news = { termometro, recentes: horizontes.aovivo.itens.length + horizontes['7d'].itens.length, contexto: horizontes['1m'].itens.length + horizontes['6m'].itens.length + horizontes['1a'].itens.length };
    refreshInfo();
    renderNews({ horizontes, termometro });
    renderCarousels(horizontes);
    $('thermoBox').innerHTML = thermoHtml(horizontes, termometro, false);
  } catch (err) {
    $('newsInfo').textContent = `As notícias não carregaram (${err.message}). Nova tentativa em 3 minutos.`;
  }
}

async function renderCarousels(horizontes = state.carHoriz) {
  if (!horizontes) return;
  state.carHoriz = horizontes;
  const { renderCarousel, filtrar, FILTROS, VELOCIDADES } = await carousel();
  const todosTop = carouselItems(horizontes, ['aovivo', '7d'], { sort: 'recentes' });
  const todosBottom = carouselItems(horizontes, ['1m', '6m', '1a'], { exclude: new Set(todosTop.map((n) => n.titulo.toLowerCase())), sort: 'impacto' });
  const top = filtrar(todosTop, state.carFiltro);
  const bottom = filtrar(todosBottom, state.carFiltro);
  const car = state.pub?.dashboard?.carrossel;
  const seg = (car?.segundosPorCartao || 7) * (VELOCIDADES[state.carVel]?.fator || 1);
  $('carTop').hidden = car?.fontes?.recentes === false;
  $('carBottom').hidden = car?.fontes?.contexto === false;
  $('carTop').previousElementSibling.hidden = $('carTop').hidden;
  $('carBottom').previousElementSibling.hidden = $('carBottom').hidden;
  const info = (lista, total) => {
    const alto = lista.filter((n) => FILTROS.alto.ok(n)).length;
    return `${lista.length}${lista.length !== total ? ` de ${total}` : ''} notícia${lista.length === 1 ? '' : 's'}${alto ? ` · <b>${alto} de alto impacto</b>` : ''}`;
  };
  $('carTopInfo').innerHTML = info(top, todosTop.length);
  $('carBottomInfo').innerHTML = info(bottom, todosBottom.length);
  const limpar = state.carFiltro !== 'todas' ? ' <button type="button" class="link-btn" data-car-filtro="todas">Ver todas</button>' : '';
  renderCarousel($('carTop'), top, { fmtTime: shortWhen, empty: state.carFiltro !== 'todas' ? 'Nenhuma notícia recente com esse filtro.' : 'Nenhuma notícia recente para este ativo.', segundos: seg, vazioHtml: limpar });
  renderCarousel($('carBottom'), bottom, { fmtTime: (t) => dateTimeFmt.format(new Date(t)), empty: state.carFiltro !== 'todas' ? 'Nenhuma notícia de contexto com esse filtro.' : 'Nenhuma notícia de contexto para este ativo.', segundos: seg, vazioHtml: limpar });
  $('carFiltro').innerHTML = Object.entries(FILTROS).map(([id, f]) => `<button type="button" data-car-filtro="${id}" aria-pressed="${state.carFiltro === id}">${esc(f.nome)}</button>`).join('');
  $('carVel').innerHTML = Object.entries(VELOCIDADES).map(([id, v]) => `<button type="button" data-car-vel="${id}" aria-pressed="${state.carVel === id}">${esc(v.nome)}</button>`).join('');
  renderCarPause();
}

function renderCarPause() {
  const b = $('carPause');
  b.setAttribute('aria-pressed', String(state.carPaused));
  b.lastElementChild.textContent = state.carPaused ? 'Continuar' : 'Pausar';
  b.setAttribute('aria-label', state.carPaused ? 'Continuar a rolagem das notícias' : 'Pausar a rolagem das notícias');
  carouselMod?.setPaused([$('carTop'), $('carBottom')], state.carPaused);
}

const DIR = { alta: ['up', 'Pressiona alta'], baixa: ['down', 'Pressiona baixa'], neutro: ['muted', 'Sem direção'] };

function thermoHtml(horizontes, termometro, withNote = true) {
  const bar = (v) => {
    const w = Math.min(50, Math.abs(v) * 50);
    return `<span class="dbar"><i style="${v >= 0 ? `left:50%;width:${w}%;background:var(--up)` : `right:50%;width:${w}%;background:var(--down)`}"></i></span>`;
  };
  const sign = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(2).replace('.', ',')}`;
  return `<div class="thermo">
      <p class="verdict ${termometro.geral > 0.15 ? 'up' : termometro.geral < -0.15 ? 'down' : ''}">${esc(termometro.leitura)}</p>
      ${HORIZ.map((k) => `<div class="trow"><span>${esc(horizontes[k].nome.replace(/ \(.*\)/, ''))}</span>${bar(termometro.porHorizonte[k])}<b>${sign(termometro.porHorizonte[k])}</b></div>`).join('')}
      ${withNote ? '<p>De −1 (pressão de baixa) a +1 (pressão de alta), ponderado pelo impacto. Notícia recente pesa mais. Quando o termômetro e o viés do gráfico concordam, o cenário fica mais forte.</p>' : ''}
    </div>`;
}

function renderNews({ horizontes, termometro }) {
  const anyExample = HORIZ.some((k) => horizontes[k].exemplo);
  $('newsInfo').textContent = `${anyExample ? 'Quadros marcados como exemplo ainda não têm fonte de notícia respondendo. ' : ''}Atualizado às ${timeFmt.format(new Date())}.`;
  const panel = (h) => `
    <section class="np" aria-label="Notícias: ${esc(h.nome)}">
      <div class="np-head"><h2 style="font-size:13.5px">${esc(h.nome)}</h2><small>${h.exemplo ? 'exemplo' : `${h.itens.length} notícias`}</small></div>
      <ul class="np-list" tabindex="0" aria-label="Lista de notícias: ${esc(h.nome)}">${h.itens.map((n) => {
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
  const thermo = `<section class="np thermo" aria-label="Termômetro do noticiário"><div class="np-head"><h2 style="font-size:13.5px">Termômetro</h2></div>${thermoHtml(horizontes, termometro).replace('<div class="thermo">', '<div>')}</section>`;
  $('newsGrid').innerHTML = HORIZ.map((k) => panel(horizontes[k])).join('') + thermo;
}

// =====================================================================
// Configuração do admin (aplicada por cima das preferências do usuário)
// =====================================================================
const PUB_DEFAULT = { dashboard: null, motores: {} };
function applyPublicConfig(pub) {
  state.pub = pub && pub.dashboard ? pub : PUB_DEFAULT;
  const d = state.pub.dashboard;
  if (!d) return;
  const plats = state.cfg.plataformas
    .filter((p) => d.plataformas?.[p.id] !== false)
    .map((p) => ({ ...p, ativos: p.ativos.filter((a) => !(d.ativosOcultos || []).includes(a.symbol)) }))
    .filter((p) => p.ativos.length);
  if (plats.length) state.cfg.plataformas = plats;
  // sem layout salvo, vale a ordem padrão definida pelo admin
  if (!store.getItem('npt-layout') && Array.isArray(d.ordemPadrao)) state.layout = normalizeLayout({ ...DEFAULT_LAYOUT, order: d.ordemPadrao });
  chart.layers = { medias: d.camadas?.medias !== false, zonas: d.camadas?.zonas !== false, rsi: d.camadas?.rsi !== false };
  if (d.camadas?.narracao === false || motorOff('voz')) {
    narrator.on = false;
    $('voiceBtn').hidden = true;
  }
}
const motorOff = (id) => state.pub?.motores?.[id]?.ativo === false;
// Bloco liberado pelo admin? (o usuário só escolhe entre os liberados)
function blockAllowed(id) {
  const d = state.pub?.dashboard;
  if (d && d.blocos?.[id] === false) return false;
  if (id === 'leitura' && motorOff('analise')) return false;
  if (id === 'calculadora' && motorOff('risco')) return false;
  if ((id === 'carrosseis' || id === 'termometro') && motorOff('noticias')) return false;
  if (id === 'termometro' && d?.camadas?.termometro === false) return false;
  return true;
}

// =====================================================================
// Entrada, acesso e início
// =====================================================================
async function boot() {
  // tudo o que não depende do login sai junto: /api/me, configuração e (no modo Vercel) o primeiro snapshot
  const pre = {
    me: api('/api/me').catch(() => ({ data: {} })),
    config: fetch('/api/config').then((r) => r.json()),
    pub: api('/api/public-config').catch(() => ({ data: {} })),
  };
  if (store.getItem('npt-modo') === 'polling' && store.getItem('npt-power') !== '0') {
    const p = state.platform;
    const sym = store.getItem(`npt-symbol-${p}`);
    const tf = store.getItem(`npt-tf-${p}`) || state.tf;
    if (sym) state.preSnap = { key: `${sym}|${tf}`, p: fetch(`/api/snapshot?symbol=${encodeURIComponent(sym)}&tf=${tf}`).catch(() => null) };
  }
  const me = (await pre.me).data || {};
  await playIntro();
  if (me.authAtivo && !me.usuario && !me.admin) {
    state.preSnap = null;
    showAuth({ onLogin: (u) => start({ ...me, usuario: u }, { ...pre, pub: api('/api/public-config').catch(() => ({ data: {} })) }) });
    return;
  }
  start(me, pre);
}

async function start(me, pre) {
  // o casco (barra, menu e esqueletos) aparece antes de a configuração chegar
  document.body.classList.remove('gate');
  const nomePerfil = me.authAtivo && (me.usuario || me.admin) ? me.usuario?.nome || 'admin' : null;
  $('profileInit').textContent = nomePerfil ? nomePerfil[0].toUpperCase() : '·';
  $('profileName').textContent = nomePerfil ? `Perfil de ${nomePerfil}` : 'Perfil (modo aberto)';
  $('profileText').textContent = nomePerfil ? `Conectado como ${nomePerfil}.` : 'Modo aberto: sem login, os dados ficam neste navegador.';
  if (nomePerfil) {
    $('navUser').hidden = false;
    $('navUserName').textContent = nomePerfil;
    const sair = async () => {
      await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
      location.reload();
    };
    $('logoutBtn').onclick = sair;
    $('logoutBtn2').hidden = false;
    $('logoutBtn2').onclick = sair;
  }
  const usuario = me.usuario?.nome || (me.admin ? 'admin' : 'local');
  const fmtPrice = (sym, v) => {
    const a = state.cfg.plataformas.flatMap((p) => p.ativos).find((x) => x.symbol === sym);
    const d = a?.decimals ?? 2;
    return v == null ? '—' : new Intl.NumberFormat('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }).format(v);
  };
  // casco antes dos dados: blocos do layout salvo, com esqueletos dentro
  state.view = parseRoute(location.hash);
  document.body.dataset.view = state.view;
  document.body.classList.add('loading-data');
  document.querySelectorAll('.view').forEach((v) => (v.hidden = !state.power || v.dataset.view !== state.view));
  $('offScreen').hidden = state.power;
  placeBlocks();
  try {
    await init(pre);
  } catch (e) {
    $('skelNote').textContent = `O servidor não respondeu (${e.message}). Recarregue a página em alguns segundos.`;
    return;
  }
  initTools({ state, chart, api, addMsg, usuario, fmtPrice, trading: ensureTrading, refreshInfo });
  onSymbolChange();
  tradingCtx = {
    state,
    chart,
    api,
    addMsg,
    switchTo,
    usuario,
    platform: (id) => state.cfg.plataformas.find((p) => p.id === id),
    fmtPrice,
    moduleOn: (k) => state.power && state.modules[k] && !motorOff(k === 'projecoes' ? 'analise' : k === 'conta' ? 'risco' : k),
  };
  tradingCtx.toast = toast;
  maybeTrading();
  if (state.view === 'mesa') ensureMesa();
  maybeShowVideo(me.usuario?.nome).catch(() => {});
}

// =====================================================================
// Resumo falado (estilo Hermes): vela fechada importante e mudança de sessão
// =====================================================================
const NOME_SESSAO = { asia: 'Ásia', londres: 'Londres', novayork: 'Nova York', b3futuros: 'B3', b3acoes: 'B3 ações' };
function sessoesAbertas() {
  return (state.snap?.status?.mercado?.sessions || []).filter((x) => x.ativa && plat().sessoes.includes(x.id)).map((x) => NOME_SESSAO[x.id] || x.nome);
}
function hermes({ evento = null } = {}) {
  const s = state.snap;
  const a = s?.analysis;
  if (!state.power || !a?.pronto || motorOff('voz') || state.replayOn) return;
  const vela = s.candles.at(-2)?.t;
  const importante = evento || state.hermesVela == null || (vela !== state.hermesVela && velaImportante(state.hermesPrev, a));
  if (vela !== state.hermesVela) {
    state.hermesPrev = a;
    state.hermesVela = vela;
  }
  if (!importante) return;
  const texto = resumoHermes({ evento, hora: timeFmt.format(new Date()).replace(':', 'h'), sessoes: sessoesAbertas(), nome: asset().curto, analise: a, decimals: decimals() });
  if (!texto || texto === state.lastHermesTexto) return;
  state.lastHermesTexto = texto;
  addMsg(texto, 'ia', Date.now(), true, true);
}
// sessões que abrem ou fecham viram um resumo (conferido a cada status e a cada minuto)
function checkSessoes() {
  const agora = sessoesAbertas();
  if (state.sessoesAntes) {
    const mud = mudancasSessao(state.sessoesAntes, agora);
    if (mud.length) hermes({ evento: mud.join('. ') });
  }
  state.sessoesAntes = agora;
}

// ---------- tema escuro de alto contraste ----------
function setupTema() {
  const on = store.getItem('npt-theme') === 'hc';
  document.body.classList.toggle('theme-hc', on);
  $('hcToggle').checked = on;
  $('hcToggle').onchange = (e) => setTema(e.target.checked);
}
function setTema(hc) {
  store.setItem('npt-theme', hc ? 'hc' : 'escuro');
  document.body.classList.toggle('theme-hc', hc);
  $('hcToggle').checked = hc;
  toast(hc ? 'Tema de alto contraste ligado.' : 'Tema escuro padrão.', 'info');
}

// ---------- perfil na barra ----------
function setupProfile() {
  const b = $('profileBtn');
  const menu = $('profileMenu');
  const abrir = (open) => {
    menu.hidden = !open;
    b.setAttribute('aria-expanded', String(open));
  };
  b.onclick = (e) => {
    e.stopPropagation();
    abrir(menu.hidden);
  };
  document.addEventListener('pointerdown', (e) => !menu.hidden && !e.target.closest('.profile') && abrir(false));
  menu.addEventListener('keydown', (e) => e.key === 'Escape' && (abrir(false), b.focus()));
}

// ---------- paleta de comandos (Ctrl+K) ----------
const TELAS = [['mesa', 'Mesa de operação'], ['painel', 'Painel'], ['mercado', 'Mercado'], ['noticias', 'Notícias'], ['projecoes', 'Projeções'], ['conta', 'Conta demo'], ['bot', 'Bot'], ['cerebro', 'Cérebro'], ['diario', 'Diário'], ['relatorio', 'Relatório semanal (imprimir ou PDF)'], ['personalizar', 'Ajustes']];
function setupPaleta() {
  initPalette(() => {
    const cmds = TELAS.map(([id, nome]) => ({ titulo: `Ir para ${nome}`, grupo: 'Tela', palavras: id, acao: () => (location.hash = `#/${id}`) }));
    for (const p of state.cfg.plataformas) for (const a of p.ativos) cmds.push({ titulo: `Trocar para ${a.symbol}`, grupo: `${p.nome} · ${a.curto}`, palavras: `${a.nome} ${a.curto} ativo`, acao: () => (location.hash = `#/${state.view === 'mesa' || state.view === 'painel' || state.view === 'mercado' ? state.view : 'mesa'}?p=${p.id}&s=${encodeURIComponent(a.symbol)}`) });
    for (const tf of state.cfg.timeframes) cmds.push({ titulo: `Tempo gráfico ${tf}`, grupo: 'Gráfico', palavras: 'timeframe', acao: () => switchTo(state.symbol, tf) });
    cmds.push(
      { titulo: 'Comprar (boleta da Mesa)', grupo: 'Operar', palavras: 'compra buy b', acao: async () => { location.hash = '#/mesa'; (await ensureMesa()).comprar(); } },
      { titulo: 'Vender (boleta da Mesa)', grupo: 'Operar', palavras: 'venda sell s', acao: async () => { location.hash = '#/mesa'; (await ensureMesa()).vender(); } },
      { titulo: state.modules.bot ? 'Desligar o bot automático' : 'Ligar o bot automático', grupo: 'Bot (só demo)', palavras: 'robo automatico alternar', acao: () => { setModule('bot', !state.modules.bot); if (state.modules.bot && !state.modules.conta) setModule('conta', true); toast(state.modules.bot ? 'Bot automático ligado (só demo).' : 'Bot automático desligado.', 'info'); } },
      { titulo: state.modules.conta ? 'Desligar a conta demo' : 'Ligar a conta demo', grupo: 'Conta demo', palavras: 'demo conta', acao: () => setModule('conta', !state.modules.conta) },
      { titulo: narrator.on ? 'Desligar a narração' : 'Ligar a narração', grupo: 'Voz', palavras: 'voz som falar', acao: () => $('voiceBtn').click() },
      { titulo: document.body.classList.contains('theme-hc') ? 'Tema escuro padrão' : 'Tema de alto contraste', grupo: 'Aparência', palavras: 'tema contraste cor', acao: () => setTema(!document.body.classList.contains('theme-hc')) },
      { titulo: 'Atalhos de teclado', grupo: 'Ajuda', palavras: 'teclas ajuda', acao: () => $('shortcutsDlg').showModal() },
    );
    return cmds;
  });
  $('paletteBtn').onclick = () => initPalette.abrir?.();
}

// ---------- Ajustes da Mesa (tela Personalizar) ----------
async function setupMesaCfg() {
  const { loadMesaCfg, saveMesaCfg } = await import('./mesa.js');
  const f = $('mesaCfg');
  const cfg = loadMesaCfg();
  for (const k of ['lista', 'bot', 'gavetaAberta', 'confirmar']) f.querySelector(`[name="${k}"]`).checked = cfg[k] !== false;
  f.querySelector('[name="graficos"]').value = String(cfg.graficos);
  f.querySelector('[name="riscoPct"]').value = cfg.riscoPct;
  f.onchange = () => {
    const novo = { ...loadMesaCfg() };
    for (const k of ['lista', 'bot', 'gavetaAberta', 'confirmar']) novo[k] = f.querySelector(`[name="${k}"]`).checked;
    novo.graficos = Number(f.querySelector('[name="graficos"]').value);
    novo.riscoPct = Math.max(0.1, Math.min(5, Number(f.querySelector('[name="riscoPct"]').value) || 1));
    saveMesaCfg(novo);
    $('persStatus').textContent = 'Ajustes da Mesa salvos.';
    toast('Ajustes da Mesa salvos.', 'info');
  };
}

// faixa fina das sessões: recolhida por padrão, lembra a escolha
function setupClockToggle() {
  const b = $('clockToggle');
  const apply = (open) => {
    b.setAttribute('aria-expanded', String(open));
    $('clockBody').hidden = !open;
  };
  apply(store.getItem('npt-clock-open') === '1');
  b.onclick = () => {
    const open = b.getAttribute('aria-expanded') !== 'true';
    store.setItem('npt-clock-open', open ? '1' : '0');
    apply(open);
  };
}

// =====================================================================
// Balões ⓘ
// =====================================================================
const INFO_BLOCOS = { sessoes: 'Sessões de mercado', grafico: 'Gráfico', leitura: 'Leitura agora', chat: 'Ao vivo', carrosseis: 'Notícias', termometro: 'Termômetro do noticiário', calculadora: 'Calculadora de lote', conta: 'Conta demo' };
const INFO_TELAS = { projecoes: 'Projeções', conta: 'Conta demo', bot: 'Bot', cerebro: 'Cérebro', diario: 'Diário' };
function infoData() {
  const s = state.snap;
  const a = s?.analysis;
  const cs = s?.candles;
  const at = asset();
  const mods = tradingMod?.resumoModulos?.() || {};
  const ativas = (a?.confluencia?.fatores || []).filter((f) => f.regra).length;
  return {
    symbol: state.symbol,
    nome: at?.curto,
    tf: state.tf,
    moeda: plat()?.moeda,
    decimals: decimals(),
    preco: cs?.at(-1)?.c ?? null,
    variacaoPct: cs?.length > 1 ? ((cs.at(-1).c - cs.at(-2).c) / cs.at(-2).c) * 100 : null,
    simulado: s?.status?.simulado,
    fonte: s?.status?.fonteNome,
    atrasoMin: s?.status?.atrasoMin,
    analise: a,
    mercado: s?.status?.mercado ? { sessoes: sessoesAbertas(), observacao: s.status.mercado.observacao } : null,
    termometro: state.news?.termometro || null,
    noticias: state.news ? { recentes: state.news.recentes, contexto: state.news.contexto } : null,
    narracao: narrator.on,
    vozPremium: narrator.premium && narrator.lastRemote === 'elevenlabs',
    calc: state.calcResumo || null,
    favs: document.querySelectorAll('#favBar .fav-chip').length,
    regras: ativas || a?.regras?.observacoes?.length ? { ativas, obs: a?.regras?.observacoes?.length || 0 } : null,
    diario: tradingMod ? allTrades().length : 0,
    parecer: resumoParecer(),
    boleta: mesaMod?.resumoMesa() || null,
    semaforo: mesaMod?.semaforoAtual() || null,
    ...mods,
  };
}
function setupInfo() {
  initInfo(infoData);
  for (const [id, nome] of Object.entries(INFO_BLOCOS)) {
    const el = blockEl(id);
    const host = id === 'grafico' ? el.querySelector('.stage-icons') : el.querySelector('.block-head') || el;
    addInfo(host, id === 'chat' ? 'chat' : id, nome);
  }
  addInfo(document.querySelector('.price-row'), 'preco', 'Preço');
  addInfo(document.querySelector('.bias-top'), 'vies', 'Viés e força do sinal');
  addInfo($('scenariosHead'), 'cenarios', 'Cenários');
  addInfo(document.querySelector('.quickbar'), 'operar', 'Operar agora');
  for (const [id, nome] of Object.entries(INFO_TELAS)) addInfo(document.querySelector(`[data-view="${id}"] .vhead`), id, nome);
  addInfo($('parecerCard'), 'parecer', 'Parecer da sua análise');
  addInfo($('boleta').querySelector('.block-head'), 'boleta', 'Boleta');
  addInfo($('botPanel').querySelector('.block-head'), 'painelbot', 'Painel do bot');
}

// sessão expirou ou foi bloqueada: volta para a tela de acesso
function handleUnauthorized(status) {
  if (status === 401) {
    stopLive();
    location.reload();
    return true;
  }
  return false;
}

boot();
// PWA: o service worker guarda só o casco do site (nunca cotações nem notícias)
if ('serviceWorker' in navigator && location.protocol === 'https:' || location.hostname === 'localhost') {
  navigator.serviceWorker?.register('/sw.js').catch(() => {});
}
