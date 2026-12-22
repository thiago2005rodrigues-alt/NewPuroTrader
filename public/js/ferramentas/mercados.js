// Mercados abertos ou fechados, tempo que falta e cotação nos botões de ativo.
import { humanMinutes, deepLink } from '../comum/prefs.js';
import { $, esc } from '../comum/util.js';
import { guardado, app } from './estado.js';
import { telaGrafico } from './favoritos.js';

// ---------- mercados abertos ----------
export async function refreshMarkets() {
  const r = await fetch('/api/mercados')
    .then((x) => x.json())
    .catch(() => null);
  if (!r?.ativos) return;
  guardado.mercados = r;
  // B3: preço de todos os chips numa chamada só ao servidor (que faz uma única consulta à brapi por minuto)
  if (app.state.platform === 'b3' && app.state.power) {
    const q = await fetch('/api/cotacoes')
      .then((x) => (x.ok ? x.json() : null))
      .catch(() => null);
    guardado.cotacoes = q?.itens || {};
  } else guardado.cotacoes = {};
  decorateAssets();
}

export const refreshChips = () => refreshMarkets();
export const getMercados = () => guardado.mercados;

export function decorateAssets() {
  if (!guardado.mercados) return;
  const plat = app.state.platform;
  for (const b of document.querySelectorAll('#assets [data-sym]')) {
    const m = guardado.mercados.ativos.find((a) => a.plataforma === plat && a.symbol === b.dataset.sym);
    if (!m) continue;
    b.querySelector('.mk')?.remove();
    b.querySelector('small')?.remove();
    b.querySelector('.qt')?.remove();
    const q = guardado.cotacoes?.[b.dataset.sym];
    if (q) {
      const qt = document.createElement('span');
      qt.className = `qt num ${q.varPct > 0 ? 'up' : q.varPct < 0 ? 'down' : ''}`;
      qt.textContent = `${app.fmtPrice(b.dataset.sym, q.preco)}${q.varPct == null ? '' : ` ${q.varPct >= 0 ? '+' : '−'}${Math.abs(q.varPct).toFixed(2).replace('.', ',')}%`}`;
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
    b.setAttribute(
      'aria-label',
      `${b.dataset.sym}, ${m.aberto ? 'aberto' : 'fechado'}${m.sessoes.length ? `, sessão ${m.sessoes.join(' e ')}` : ''}, ${sm.textContent}`,
    );
  }
}

export function openNowDialog() {
  const list = $('openNowList');
  const abertos = (guardado.mercados?.ativos || []).filter(
    (a) => a.aberto && app.state.cfg.plataformas.some((p) => p.id === a.plataforma && p.ativos.some((x) => x.symbol === a.symbol)),
  );
  abertos.sort((a, b) => b.liquidez - a.liquidez);
  const nomeP = (id) => app.state.cfg.plataformas.find((p) => p.id === id)?.nome || id;
  list.innerHTML = abertos.length
    ? abertos
        .map(
          (a) =>
            `<li class="${a.destaque ? 'hot' : ''}"><button type="button" data-p="${esc(a.plataforma)}" data-s="${esc(a.symbol)}"><b>${esc(a.symbol)} · ${esc(a.nome)}</b><span>${a.destaque ? 'Mais liquidez agora' : ''}</span><small>${esc(nomeP(a.plataforma))} · ${a.sessoes.length ? `sessão ${esc(a.sessoes.join(' e '))}` : 'sem sessão principal'} · ${a.minutosAteMudar == null ? 'aberto 24 h' : `fecha em ${humanMinutes(a.minutosAteMudar)}`}</small></button></li>`,
        )
        .join('')
    : '<li class="muted">Nada aberto agora. Cripto abre 24 horas.</li>';
  list.querySelectorAll('button').forEach(
    (b) =>
      (b.onclick = () => {
        $('openNowDlg').close();
        location.hash = deepLink({ p: b.dataset.p, s: b.dataset.s, tf: app.state.tf, view: telaGrafico() });
      }),
  );
  $('openNowDlg').showModal();
}
