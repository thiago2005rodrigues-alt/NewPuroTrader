// PONTO DE PARTIDA do site (index.html carrega este arquivo).
// Ordem: boot() pede sessão e configuração → start() mostra o casco → init() liga cada parte da tela.
import { api } from '../comum/api.js';
import { refreshInfo } from '../comum/baloes.js';
import { parseRoute } from '../comum/prefs.js';
import { $, esc } from '../comum/util.js';
import { initTools, onSymbolChange } from '../ferramentas/index.js';
import { playIntro, showAuth, maybeShowVideo } from './acesso.js';
import { switchTo } from './aovivo.js';
import { toast } from './avisos.js';
import { setupTema, setupPaleta, setupProfile } from './barra.js';
import { onRisk } from './calculadora.js';
import { renderVoiceBtn, addMsg, onChat } from './chat.js';
import { applyPublicConfig } from './config-admin.js';
import { state, store, narrator, chart } from './estado.js';
import { setupInfo } from './info-blocos.js';
import { setupMenus } from './menus.js';
import { setupModules, ensureTrading, definirContextoConta, moduloLigado, maybeTrading, ensureMesa } from './modulos.js';
import { setupNav, route, placeBlocks } from './navegacao.js';
import { renderCarPause, renderCarousels } from './noticias.js';
import { setupPersonalize } from './personalizar.js';
import { setPlatform, setPower, applyPlatformUi } from './plataforma.js';
import { setupClockToggle } from './sessoes.js';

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
  $('tfs').innerHTML = state.cfg.timeframes
    .map((tf) => `<button type="button" data-tf="${tf}" aria-pressed="false">${tf}</button>`)
    .join('');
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
    addMsg(
      narrator.on
        ? 'Narração ligada. Vou falar cada mudança no gráfico, e o chat continua aberto.'
        : 'Narração desligada. As mudanças continuam aparecendo aqui no chat.',
      'ia',
    );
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
  setupMenus();
  window.addEventListener('hashchange', () => route(true));
  route(false);
  setPower(state.power, { initial: true });
  state.booted = true;
  document.fonts?.ready.then(() => chart.draw());
}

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
    if (sym)
      state.preSnap = { key: `${sym}|${tf}`, p: fetch(`/api/snapshot?symbol=${encodeURIComponent(sym)}&tf=${tf}`).catch(() => null) };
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
  $('profileInit').textContent = nomePerfil ? nomePerfil[0].toUpperCase() : '⋯';
  $('profileName').textContent = nomePerfil ? `Perfil de ${nomePerfil}` : 'Opções';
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
  definirContextoConta({
    state,
    chart,
    api,
    addMsg,
    switchTo,
    usuario,
    platform: (id) => state.cfg.plataformas.find((p) => p.id === id),
    fmtPrice,
    moduleOn: moduloLigado,
    toast,
  });
  maybeTrading();
  if (state.view === 'mesa') ensureMesa();
  maybeShowVideo(me.usuario?.nome).catch(() => {});
}

boot();

// PWA: o service worker guarda só o casco do site (nunca cotações nem notícias)
if (('serviceWorker' in navigator && location.protocol === 'https:') || location.hostname === 'localhost') {
  navigator.serviceWorker?.register('/sw.js').catch(() => {});
}
