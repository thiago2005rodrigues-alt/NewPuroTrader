// Notícias: 6 quadros (tela Notícias), dois carrosséis e o termômetro (Painel).
import { refreshInfo } from '../comum/baloes.js';
import { carouselItems } from '../comum/prefs.js';
import { $, esc, safeUrl } from '../comum/util.js';
import { handleUnauthorized } from './aovivo.js';
import { motorOff } from './config-admin.js';
import { state, shortWhen, dateTimeFmt, timeFmt } from './estado.js';

let carouselMod = null;

async function carousel() {
  if (!carouselMod) {
    carouselMod = await import('./carrossel.js');
    carouselMod.installImageFallback();
  }
  return carouselMod;
}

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
  return {
    porHorizonte,
    geral,
    leitura:
      geral > 0.15
        ? 'O noticiário pressiona para alta'
        : geral < -0.15
          ? 'O noticiário pressiona para baixa'
          : 'O noticiário está dividido',
  };
}

export async function loadNews() {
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
    const list = await Promise.all(
      HORIZ.map(async (h) => {
        const resp = await fetch(`/api/news?symbol=${encodeURIComponent(symbol)}&h=${h}`);
        if (handleUnauthorized(resp.status)) throw new Error('sessão expirada');
        const d = await resp.json();
        if (d.erro) throw new Error(d.erro);
        return [h, d];
      }),
    );
    if (!state.power || symbol !== state.symbol) return;
    const horizontes = Object.fromEntries(list);
    const termometro = consolidate(horizontes);
    state.newsAlto = [...horizontes.aovivo.itens, ...horizontes['7d'].itens]
      .filter((n) => n.impacto >= 70 && Date.now() - n.t < 6 * 3600e3 && !horizontes.aovivo.exemplo)
      .sort((a, b) => b.impacto - a.impacto);
    state.news = {
      termometro,
      recentes: horizontes.aovivo.itens.length + horizontes['7d'].itens.length,
      contexto: horizontes['1m'].itens.length + horizontes['6m'].itens.length + horizontes['1a'].itens.length,
    };
    refreshInfo();
    renderNews({ horizontes, termometro });
    renderCarousels(horizontes);
    $('thermoBox').innerHTML = thermoHtml(horizontes, termometro, false);
  } catch (err) {
    $('newsInfo').textContent = `As notícias não carregaram (${err.message}). Nova tentativa em 3 minutos.`;
  }
}

export async function renderCarousels(horizontes = state.carHoriz) {
  if (!horizontes) return;
  state.carHoriz = horizontes;
  const { renderCarousel, filtrar, FILTROS, VELOCIDADES } = await carousel();
  const todosTop = carouselItems(horizontes, ['aovivo', '7d'], { sort: 'recentes' });
  const todosBottom = carouselItems(horizontes, ['1m', '6m', '1a'], {
    exclude: new Set(todosTop.map((n) => n.titulo.toLowerCase())),
    sort: 'impacto',
  });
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
  renderCarousel($('carTop'), top, {
    fmtTime: shortWhen,
    empty: state.carFiltro !== 'todas' ? 'Nenhuma notícia recente com esse filtro.' : 'Nenhuma notícia recente para este ativo.',
    segundos: seg,
    vazioHtml: limpar,
  });
  renderCarousel($('carBottom'), bottom, {
    fmtTime: (t) => dateTimeFmt.format(new Date(t)),
    empty: state.carFiltro !== 'todas' ? 'Nenhuma notícia de contexto com esse filtro.' : 'Nenhuma notícia de contexto para este ativo.',
    segundos: seg,
    vazioHtml: limpar,
  });
  $('carFiltro').innerHTML = Object.entries(FILTROS)
    .map(([id, f]) => `<button type="button" data-car-filtro="${id}" aria-pressed="${state.carFiltro === id}">${esc(f.nome)}</button>`)
    .join('');
  $('carVel').innerHTML = Object.entries(VELOCIDADES)
    .map(([id, v]) => `<button type="button" data-car-vel="${id}" aria-pressed="${state.carVel === id}">${esc(v.nome)}</button>`)
    .join('');
  renderCarPause();
}

export function renderCarPause() {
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
  $('newsInfo').textContent =
    `${anyExample ? 'Quadros marcados como exemplo ainda não têm fonte de notícia respondendo. ' : ''}Atualizado às ${timeFmt.format(new Date())}.`;
  const panel = (h) => `
    <section class="np" aria-label="Notícias: ${esc(h.nome)}">
      <div class="np-head"><h2 style="font-size:13.5px">${esc(h.nome)}</h2><small>${h.exemplo ? 'exemplo' : `${h.itens.length} notícias`}</small></div>
      <ul class="np-list" tabindex="0" aria-label="Lista de notícias: ${esc(h.nome)}">${
        h.itens
          .map((n) => {
            const [cls, label] = DIR[n.direcao];
            const title = safeUrl(n.url)
              ? `<a href="${esc(safeUrl(n.url))}" target="_blank" rel="noopener noreferrer">${esc(n.titulo)}</a>`
              : `<strong>${esc(n.titulo)}</strong>`;
            return `<li class="ni">${title}
          <div class="meta">
            <span class="impact" data-n="${n.nivel}" title="Impacto ${n.nivel.toLowerCase()} (${n.impacto} de 100)"><i style="--w:${n.impacto}%"></i>${n.impacto}</span>
            <span class="dir ${cls}">${label}</span>
            <span>${esc(n.fonte)}</span>
            <time datetime="${new Date(n.t).toISOString()}">${dateTimeFmt.format(new Date(n.t))}</time>
          </div>
          <p class="why">${esc(n.porque)}</p></li>`;
          })
          .join('') || '<li class="empty">Nenhuma notícia relevante neste período.</li>'
      }</ul>
    </section>`;
  const thermo = `<section class="np thermo" aria-label="Termômetro do noticiário"><div class="np-head"><h2 style="font-size:13.5px">Termômetro</h2></div>${thermoHtml(horizontes, termometro).replace('<div class="thermo">', '<div>')}</section>`;
  $('newsGrid').innerHTML = HORIZ.map((k) => panel(horizontes[k])).join('') + thermo;
}
