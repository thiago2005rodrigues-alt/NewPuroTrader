// Troca de tela pelo endereço (#/mesa, #/painel…), posição dos blocos em cada tela e menu lateral.
import { refreshInfo } from '../comum/baloes.js';
import { parseRoute, parseDeepLink, BLOCKS } from '../comum/prefs.js';
import { $ } from '../comum/util.js';
import { renderDiario, notasDiario } from '../ferramentas/diario.js';
import { switchTo } from './aovivo.js';
import { blockAllowed } from './config-admin.js';
import { state, store, plat, chart } from './estado.js';
import { mesaMod, ensureMesa, ensureTrading, allTrades, tradingCtx, TRADING_VIEWS, renderAll, maybeTrading } from './modulos.js';
import { renderPersonalize, setupMesaCfg } from './personalizar.js';
import { applyPlatformUi } from './plataforma.js';

const mqMobile = window.matchMedia('(max-width: 900px)');

export function route(moveFocus) {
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
  document
    .querySelectorAll('#sidenav a[data-route]')
    .forEach((a) => (a.dataset.route === view ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  placeBlocks();
  closeDrawer();
  if (view === 'personalizar') {
    renderPersonalize();
    setupMesaCfg();
  }
  if (view === 'mesa' && state.booted) ensureMesa().then((m) => m.onEnter());
  if (view === 'diario') ensureTrading().then((m) => (renderDiario(allTrades()), m.renderMetas()));
  if (view === 'relatorio') {
    Promise.all([ensureTrading(), import('../conta/relatorio.js')]).then(([m, rel]) =>
      rel.renderRelatorio($('relatorioView'), {
        trades: allTrades(),
        notas: notasDiario(),
        metas: m.metasAtuais(),
        pareceres: m.pareceres(),
        saldoRef: 10000,
        fmtPrice: tradingCtx.fmtPrice,
        usuario: tradingCtx.usuario,
      }),
    );
  } else if (TRADING_VIEWS.includes(view)) ensureTrading();
  renderAll();
  refreshInfo();
  if (moveFocus) $('main').focus({ preventScroll: true });
  window.scrollTo({ top: 0 });
}

export function blockEl(id) {
  return document.querySelector(`[data-block="${id}"]`);
}

export function placeBlocks() {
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

export function setupNav() {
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
