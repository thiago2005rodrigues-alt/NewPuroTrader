// Ferramentas de desenho, tela cheia, PNG, preços da vela no cursor e "Minha análise".
import { $ } from '../comum/util.js';
import { renderAlerts } from './alertas.js';
import { app, guardado, save } from './estado.js';

// ---------- ferramentas do gráfico ----------
export let parecerMod = null;

// "Minha análise" carrega o módulo do parecer só quando é aberta
export async function abrirAnalise() {
  parecerMod ||= await import('../grafico/parecer.js');
  parecerMod.init(app);
  $('parecerCard').hidden = false;
  requestAnimationFrame(() => app.chart.resize());
  return parecerMod;
}

export const resumoParecer = () => parecerMod?.resumoParecer() || null;

export function setTool(tool) {
  const next = app.chart.tool === tool ? null : tool;
  app.chart.setTool(next);
  document.querySelectorAll('[data-tool]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tool === next)));
  // na Mesa, "Minha análise" marca os níveis da boleta (o parecer sai pela própria boleta)
  if (next === 'analise' && app.state.view !== 'mesa') abrirAnalise();
}

export function setupChartTools() {
  document.querySelectorAll('[data-tool]').forEach((b) => (b.onclick = () => setTool(b.dataset.tool)));
  $('clearDraw').onclick = () => {
    if (app.chart.drawings.length && !confirm(`Apagar os desenhos de ${app.state.symbol}?`)) return;
    app.chart.clearDrawings();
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
    const preco = app.state.snap?.candles?.at(-1)?.c;
    if (!(v > 0) || preco == null) return;
    const list = guardado.alerts[app.state.symbol] || [];
    list.push({ preco: v, direcao: v >= preco ? 'acima' : 'abaixo', criado: Date.now() });
    guardado.alerts[app.state.symbol] = list.slice(-10);
    save('alertas', guardado.alerts);
    $('alertPrice').value = '';
    alertPop(false);
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
    renderAlerts();
  };
  $('fsBtn').onclick = toggleFullscreen;
  document.addEventListener('fullscreenchange', () => {
    $('fsBtn').setAttribute('aria-pressed', String(Boolean(document.fullscreenElement)));
    setTimeout(() => app.chart.resize(), 60);
  });
  app.chart.onToolEnd = () => setTool(null);
  $('pngBtn').onclick = () => {
    app.chart.drawNow();
    const a = document.createElement('a');
    a.href = $('chart').toDataURL('image/png');
    a.download = `newpurotrader-${app.state.symbol.replace('/', '')}-${app.state.tf}.png`;
    a.click();
  };
}

export function toggleFullscreen() {
  const stage = document.querySelector('[data-block="grafico"]');
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else stage.requestFullscreen?.().catch(() => {});
}

export function renderOhlc(c) {
  const el = $('ohlc');
  if (!c) return (el.textContent = '');
  const f = (n) => app.fmtPrice(app.state.symbol, n);
  const varp = c.prev ? ((c.c - c.prev) / c.prev) * 100 : null;
  const t = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(c.t * 1000));
  el.textContent = `${t} · A ${f(c.o)} · M ${f(c.h)} · m ${f(c.l)} · F ${f(c.c)}${varp == null ? '' : ` · ${varp >= 0 ? '+' : '−'}${Math.abs(varp).toFixed(2).replace('.', ',')}%`}`;
}
