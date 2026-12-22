// Operar agora: barra de favoritos.
import { toggleFav, deepLink } from '../comum/prefs.js';
import { $, esc } from '../comum/util.js';
import { guardado, app, save } from './estado.js';

// ---------- favoritos ----------
export function setupFavs() {
  $('favToggle').onclick = () => {
    guardado.favs = toggleFav(guardado.favs, { p: app.state.platform, s: app.state.symbol, tf: app.state.tf });
    save('favoritos', guardado.favs);
    renderFavs();
  };
  renderFavs();
}

// favorito abre na tela de gráfico atual (Painel, Mercado ou Mesa); nas outras, na Mesa
export const telaGrafico = () => (['painel', 'mercado', 'mesa'].includes(app?.state?.view) ? app.state.view : 'mesa');

export function renderFavs() {
  if (!app) return;
  const st = app.state;
  $('favBar').innerHTML = guardado.favs.length
    ? guardado.favs
        .map(
          (f, i) =>
            `<a class="fav-chip" href="${esc(deepLink({ p: f.p, s: f.s, tf: f.tf, view: telaGrafico() }))}" ${f.p === st.platform && f.s === st.symbol && f.tf === st.tf ? 'aria-current="true"' : ''}><kbd>${i + 1}</kbd><span translate="no">${esc(f.s)}</span><small>${esc(f.tf)}</small></a>`,
        )
        .join('')
    : '<span class="muted small">Sem favoritos. Use Favoritar para fixar o ativo e o tempo gráfico atuais.</span>';
  const fav = guardado.favs.some((f) => f.p === st.platform && f.s === st.symbol && f.tf === st.tf);
  $('favToggle').setAttribute('aria-pressed', String(fav));
  $('favToggle').lastElementChild.textContent = fav ? 'Favorito' : 'Favoritar';
  $('favToggle').setAttribute('aria-label', fav ? `Remover ${st.symbol} ${st.tf} dos favoritos` : `Favoritar ${st.symbol} ${st.tf}`);
}

export const isFav = (p, s) => guardado.favs.some((f) => f.p === p && f.s === s);

export function toggleFavorito(p, s, tf) {
  const ja = guardado.favs.find((f) => f.p === p && f.s === s);
  guardado.favs = ja ? guardado.favs.filter((f) => f !== ja) : toggleFav(guardado.favs, { p, s, tf });
  save('favoritos', guardado.favs);
  renderFavs();
}
