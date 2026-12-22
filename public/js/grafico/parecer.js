// "Minha análise": o usuário marca entrada, stop e alvo no gráfico (ou digita), escolhe compra ou venda e pede
// o parecer do motor (POST /api/parecer). Carregado só quando a ferramenta é aberta.
import { riscoCenario, rrTexto, fmtNum } from '../comum/explica.js';
import { $, esc } from '../comum/util.js';

let app = null;
const ICON_OK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
const ICON_KO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>';
let ultimo = null; // último parecer recebido
const planos = {}; // por ativo
const key = () => `npt-${app.usuario || 'local'}-analise`;

function carregar() {
  try {
    Object.assign(planos, JSON.parse(localStorage.getItem(key()) || '{}'));
  } catch {}
}

let syncTimer = null;

function salvar() {
  try {
    localStorage.setItem(key(), JSON.stringify(planos));
  } catch {}
  clearTimeout(syncTimer);
  syncTimer = setTimeout(
    () => app.api('/api/dados/analise', { method: 'POST', body: { valor: { ...planos, atualizado: Date.now() } } }).catch(() => {}),
    3000,
  );
}

const dec = () => app.state.snap?.spec?.decimals ?? 2;
const moeda = () => (app.state.platform === 'b3' ? 'BRL' : 'USD');

export function init(ctx) {
  if (app) return;
  app = ctx;
  carregar();
  const card = $('parecerCard');
  card.innerHTML = `
    <div class="block-head"><h2 id="parecerTitle">Minha análise</h2></div>
    <p class="muted small" id="parecerPasso">Clique no gráfico para marcar a entrada, depois o stop e por fim o alvo. As linhas podem ser arrastadas.</p>
    <form id="planoForm" class="plano-form" novalidate>
      <div class="seg" role="group" aria-label="Lado da operação">
        <button type="button" data-lado="compra" aria-pressed="false">Compra</button>
        <button type="button" data-lado="venda" aria-pressed="false">Venda</button>
      </div>
      <label>Entrada<input name="entrada" type="number" step="any" inputmode="decimal" autocomplete="off" /></label>
      <label>Stop<input name="stop" type="number" step="any" inputmode="decimal" autocomplete="off" /></label>
      <label>Alvo<input name="alvo" type="number" step="any" inputmode="decimal" autocomplete="off" /></label>
    </form>
    <p id="planoResumo" class="small plano-resumo" aria-live="polite"></p>
    <div class="row plano-acoes">
      <button id="pedirParecer" class="btn" type="button">Pedir parecer da IA</button>
      <button id="testarDemo" class="btn btn-ghost" type="button" disabled>Testar na conta demo</button>
      <button id="limparPlano" class="chip-btn" type="button">Limpar</button>
    </div>
    <div id="parecerOut" class="parecer-out" role="status" aria-live="polite"></div>
    <p class="muted small parecer-aviso">Avaliação das regras do motor, não é recomendação.</p>`;
  const f = $('planoForm');
  f.addEventListener('input', () => {
    const p = { ...(app.chart.plano || {}) };
    for (const k of ['entrada', 'stop', 'alvo']) p[k] = f[k].value === '' ? null : Number(f[k].value);
    if (!p.lado && p.entrada != null && p.stop != null) p.lado = p.stop < p.entrada ? 'compra' : 'venda';
    app.chart.setPlano(p);
    mudou(p, { fim: true, doForm: true });
  });
  f.querySelectorAll('[data-lado]').forEach((b) => (b.onclick = () => trocarLado(b.dataset.lado)));
  $('pedirParecer').onclick = pedir;
  $('testarDemo').onclick = testar;
  $('limparPlano').onclick = () => {
    app.chart.setPlano(null);
    app.chart.ladoFixo = false;
    mudou(null, { fim: true });
    $('parecerOut').innerHTML = '';
  };
  const antes = app.chart.onPlanoChange;
  app.chart.onPlanoChange = (p, o) => (app.state.view === 'mesa' ? antes?.(p, o) : mudou(p, o));
  onSymbolChange();
}

// Trocar o lado espelha stop e alvo em volta da entrada
function trocarLado(lado) {
  const p = { ...(app.chart.plano || {}), lado };
  app.chart.ladoFixo = true;
  if (p.entrada != null && p.stop != null && (lado === 'compra' ? p.stop > p.entrada : p.stop < p.entrada)) {
    p.stop = Number((2 * p.entrada - p.stop).toFixed(dec()));
    if (p.alvo != null) p.alvo = Number((2 * p.entrada - p.alvo).toFixed(dec()));
  }
  app.chart.setPlano(p);
  mudou(p, { fim: true });
}

function mudou(p, { fim = true, doForm = false } = {}) {
  const f = $('planoForm');
  if (!f) return;
  if (!doForm) for (const k of ['entrada', 'stop', 'alvo']) f[k].value = p?.[k] == null ? '' : Number(p[k]).toFixed(dec());
  f.querySelectorAll('[data-lado]').forEach((b) => b.setAttribute('aria-pressed', String(p?.lado === b.dataset.lado)));
  const passo = !p?.entrada
    ? 'Clique no gráfico para marcar a entrada.'
    : p.stop == null
      ? 'Agora clique onde fica o stop.'
      : p.alvo == null
        ? 'Agora clique no alvo.'
        : 'Plano completo. Arraste as linhas para ajustar ou peça o parecer.';
  $('parecerPasso').textContent = passo;
  const r = p?.entrada != null && p?.stop != null && p?.alvo != null ? riscoCenario(p, app.state.snap?.analysis?.atr) : null;
  $('planoResumo').textContent = r
    ? `Risco ${r.nivel}: ${r.motivos.join('; ')}. ${rrTexto(r.rr, moeda())[0].toUpperCase()}${rrTexto(r.rr, moeda()).slice(1)}.`
    : '';
  if (fim) {
    if (p) planos[app.state.symbol] = p;
    else delete planos[app.state.symbol];
    salvar();
    if (ultimo && JSON.stringify(ultimo.plano) !== JSON.stringify(planoValido(p))) {
      $('testarDemo').disabled = true; // o parecer era do plano anterior
      $('parecerOut').querySelector('.parecer-res')?.classList.add('is-old');
    }
  }
}

const planoValido = (p) => (p ? { lado: p.lado, entrada: p.entrada, stop: p.stop, alvo: p.alvo } : null);

async function pedir() {
  const p = planoValido(app.chart.plano);
  const out = $('parecerOut');
  if (!p || p.entrada == null || p.stop == null || p.alvo == null || !p.lado) {
    out.innerHTML = '<p class="warn">Marque entrada, stop e alvo e escolha compra ou venda.</p>';
    return;
  }
  out.innerHTML =
    '<div class="skel skel-line"></div><div class="skel skel-line"></div><div class="skel skel-line short"></div><span class="sr-only">Pedindo o parecer…</span>';
  $('pedirParecer').disabled = true;
  try {
    const r = await app.api('/api/parecer', { method: 'POST', body: { symbol: app.state.symbol, tf: app.state.tf, ...p } });
    if (!r.ok) throw new Error(r.data?.erro || `HTTP ${r.status}`);
    ultimo = r.data;
    render(r.data);
    $('testarDemo').disabled = false;
    const t = await app.trading();
    t.registrarParecer(r.data);
  } catch (e) {
    out.innerHTML = `<p class="warn">O parecer não veio: ${esc(e.message)}. Tente de novo.</p>`;
  } finally {
    $('pedirParecer').disabled = false;
    app.refreshInfo?.();
  }
}

function render(d) {
  const ok = d.motivos.filter((m) => m.ok);
  const ko = d.motivos.filter((m) => !m.ok);
  $('parecerOut').innerHTML = `<div class="parecer-res" data-v="${esc(d.veredito)}">
    <p class="verdict-line"><span class="verdict-tag" data-v="${esc(d.veredito)}">${esc(d.veredito)}</span> <span class="small muted">${d.via === 'claude' ? 'texto redigido por Claude' : 'texto pelas regras'}${d.simulado ? ' · dados simulados' : ''}</span></p>
    <p>${esc(d.texto)}</p>
    <ul class="motivos">${[...ok, ...ko].map((m) => `<li class="${m.ok ? 'ok' : 'ko'}">${m.ok ? ICON_OK : ICON_KO}<span><span class="sr-only">${m.ok ? 'A favor:' : 'Contra:'}</span> ${esc(m.texto)}</span></li>`).join('')}</ul>
  </div>`;
}

async function testar() {
  if (!ultimo) return;
  try {
    const t = await app.trading();
    t.testarPlano(ultimo.plano);
    $('parecerOut').insertAdjacentHTML(
      'beforeend',
      '<p class="small up">Posição de teste criada na conta demo. A projeção ficou no gráfico.</p>',
    );
  } catch (e) {
    $('parecerOut').insertAdjacentHTML('beforeend', `<p class="warn">${esc(e.message)}</p>`);
  }
}

export function onSymbolChange() {
  if (!app || app.state.view === 'mesa') return;
  const p = planos[app.state.symbol] || null;
  app.chart.ladoFixo = Boolean(p?.lado);
  app.chart.setPlano(p);
  ultimo = null;
  if ($('parecerOut')) $('parecerOut').innerHTML = '';
  if ($('testarDemo')) $('testarDemo').disabled = true;
  mudou(p, { fim: false });
}

export const resumoParecer = () => (ultimo ? { veredito: ultimo.veredito, favor: ultimo.favor, contra: ultimo.contra } : null);
export const _fmt = fmtNum;
