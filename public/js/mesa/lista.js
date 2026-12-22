// Lista de ativos da Mesa: preço, variação, aberto ou fechado e favoritos.
import { $, esc } from '../comum/util.js';
import { app, mesa } from './estado.js';

// ---------- lista de ativos ----------
export function setupLista() {
  $('mesaBusca').addEventListener('input', renderLista);
  $('mesaLista').addEventListener('click', (e) => {
    const fav = e.target.closest('[data-fav]');
    if (fav) {
      app.toggleFav(app.state.platform, fav.dataset.fav, app.state.tf);
      renderLista();
      return;
    }
    const b = e.target.closest('[data-sym]');
    if (b && b.dataset.sym !== app.state.symbol) app.switchTo(b.dataset.sym, app.state.tf);
  });
  setInterval(() => app.state.view === 'mesa' && refreshCotacoes(), 60e3);
}

export async function refreshCotacoes() {
  const p = app.state.platform;
  if (p === 'nasdaq' || (p === 'mt5' && !app.plat().ativos.some((a) => /BTC/.test(a.symbol)))) return; // Nasdaq: sem cotação em lote grátis (poupa a cota do Twelve Data)
  const r = await fetch(`/api/cotacoes?p=${p === 'b3' ? 'b3' : 'cripto'}`)
    .then((x) => (x.ok ? x.json() : null))
    .catch(() => null);
  if (r?.itens) mesa.cotacoes = { ...mesa.cotacoes, ...r.itens };
  renderLista();
}

export function renderLista() {
  if (!app || !$('mesaLista')) return;
  const q = $('mesaBusca').value.trim().toLowerCase();
  const merc = app.mercados() || { ativos: [] };
  const atual = app.state.snap;
  const itens = app
    .plat()
    .ativos.filter(
      (a) => !q || a.symbol.toLowerCase().includes(q) || a.nome.toLowerCase().includes(q) || a.curto.toLowerCase().includes(q),
    );
  $('mesaLista').innerHTML =
    itens
      .map((a) => {
        const m = merc.ativos.find((x) => x.plataforma === app.state.platform && x.symbol === a.symbol);
        let px = mesa.cotacoes[a.symbol];
        if (a.symbol === app.state.symbol && atual?.candles?.length) {
          const cs = atual.candles;
          px = { preco: cs.at(-1).c, varPct: atual.status?.simulado ? null : (px?.varPct ?? null), sim: Boolean(atual.status?.simulado) };
        }
        for (const x of mesa.extras)
          if (x.snap?.symbol === a.symbol && !x.snap.status?.simulado) px = px || { preco: x.snap.candles.at(-1).c, varPct: null };
        const fav = app.isFav(app.state.platform, a.symbol);
        const cls = px?.varPct > 0 ? 'up' : px?.varPct < 0 ? 'down' : '';
        return `<li><button type="button" class="ml-item" data-sym="${esc(a.symbol)}" aria-pressed="${a.symbol === app.state.symbol}" aria-label="${esc(a.symbol)}, ${esc(a.nome)}${m ? `, ${m.aberto ? 'aberto' : 'fechado'}` : ''}${px ? `, ${app.fmtPrice(a.symbol, px.preco)}` : ''}">
        <span class="ml-top"><b translate="no">${esc(a.symbol)}</b>${m ? `<span class="mk${m.aberto ? ' on' : ''}" aria-hidden="true"></span>` : ''}<span class="ml-px num${px?.sim ? ' sim' : ''}"${px?.sim ? ' title="Simulado, sem cotação real"' : ''}>${px ? esc(app.fmtPrice(a.symbol, px.preco)) : '—'}${px?.sim ? '<span class="sr-only"> (simulado)</span>' : ''}</span></span>
        <span class="ml-bot"><span>${esc(a.curto)}</span><span class="num ${cls}">${px?.varPct != null ? `${px.varPct >= 0 ? '+' : '−'}${Math.abs(px.varPct).toFixed(2).replace('.', ',')}%` : m ? (m.aberto ? 'aberto' : 'fechado') : ''}</span></span>
      </button><button type="button" class="ml-fav" data-fav="${esc(a.symbol)}" aria-pressed="${fav}" aria-label="${fav ? 'Tirar dos favoritos' : 'Favoritar'} ${esc(a.symbol)}">${fav ? '★' : '☆'}</button></li>`;
      })
      .join('') || '<li class="empty">Nenhum ativo com esse nome.</li>';
}
