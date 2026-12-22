// Gaveta embaixo do gráfico: posições, ordens, histórico, diário, log do bot e pareceres.
import { fmtNum, SEGUIU_TXT } from '../comum/explica.js';
import { $, esc, LADO, quando, BRT } from '../comum/util.js';
import { mesa, contaEmUso, app } from './estado.js';

// ---------- gaveta ----------
const ABAS = [
  ['posicoes', 'Posições'],
  ['ordens', 'Ordens pendentes'],
  ['historico', 'Histórico'],
  ['diario', 'Diário'],
  ['botlog', 'Log do bot'],
  ['pareceres', 'Pareceres'],
];

export function setupGaveta() {
  $('drawerTabs').innerHTML = ABAS.map(
    ([k, n]) =>
      `<button type="button" role="tab" id="tab-${k}" data-aba="${k}" aria-selected="${k === mesa.aba}" aria-controls="drawerBody" tabindex="${k === mesa.aba ? 0 : -1}">${n}<span class="cnt" data-cnt="${k}"></span></button>`,
  ).join('');
  $('drawerTabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-aba]');
    if (!b) return;
    mesa.aba = b.dataset.aba;
    abrirGaveta(true);
    renderGaveta();
  });
  $('drawerTabs').addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    const i = ABAS.findIndex(([k]) => k === mesa.aba);
    mesa.aba = ABAS[(i + (e.key === 'ArrowRight' ? 1 : ABAS.length - 1)) % ABAS.length][0];
    renderGaveta();
    $(`tab-${mesa.aba}`).focus();
  });
  $('drawerToggle').onclick = () => {
    mesa.gavetaTocada = true;
    abrirGaveta($('drawerToggle').getAttribute('aria-expanded') !== 'true');
  };
  $('drawerBody').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    try {
      const id = b.dataset.id;
      if (b.dataset.act === 'fechar') contaEmUso().fecharPos(id);
      if (b.dataset.act === 'be') contaEmUso().zeroAZero(id);
      if (b.dataset.act === 'cancelar') contaEmUso().cancelarOrdem(id);
      if (b.dataset.act === 'ver') {
        const [sym, t] = [b.dataset.sym, Number(b.dataset.t)];
        if (sym !== app.state.symbol) app.switchTo(sym, b.dataset.tf || app.state.tf, { jumpT: t });
        else app.chart.jumpTo(t);
      }
      renderGaveta();
    } catch (err) {
      app.toast(err.message, 'down');
    }
  });
}

export function abrirGaveta(open) {
  $('drawerToggle').setAttribute('aria-expanded', String(open));
  $('drawerToggle').setAttribute('aria-label', open ? 'Recolher a gaveta' : 'Abrir a gaveta');
  $('mesaDrawer').classList.toggle('open', open);
  requestAnimationFrame(() => app.chart.resize());
}

export function renderGaveta() {
  if (!app || !contaEmUso() || !$('drawerBody')) return;
  const d = contaEmUso().mesaDados();
  const px = (s, v) => app.fmtPrice(s, v);
  const money = (v) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: d.moeda }).format(v);
  const cont = {
    posicoes: d.posicoes.length,
    ordens: d.ordens.length,
    historico: d.historico.length,
    botlog: d.botLog.length,
    pareceres: d.pareceres.length,
    diario: d.historico.length,
  };
  document.querySelectorAll('#drawerTabs [data-aba]').forEach((b) => {
    const on = b.dataset.aba === mesa.aba;
    b.setAttribute('aria-selected', String(on));
    b.tabIndex = on ? 0 : -1;
  });
  document
    .querySelectorAll('#drawerTabs [data-cnt]')
    .forEach((s) => (s.textContent = cont[s.dataset.cnt] ? ` ${cont[s.dataset.cnt]}` : ''));
  $('drawerBody').setAttribute('aria-labelledby', `tab-${mesa.aba}`);
  const tabela = (cab, linhas, vazio) =>
    linhas.length
      ? `<div class="tbl-wrap" tabindex="0" role="region" aria-label="Tabela (role para os lados se precisar)"><table class="tbl tbl-sm"><thead><tr>${cab.map((c) => `<th${c.startsWith('#') ? ' class="num"' : ''}>${c.replace('#', '')}</th>`).join('')}</tr></thead><tbody>${linhas.join('')}</tbody></table></div>`
      : `<p class="empty">${vazio}</p>`;
  let html = '';
  if (mesa.aba === 'posicoes') {
    html = tabela(
      ['Ativo', 'Lado', '#Qtd.', '#Entrada', '#Stop', '#Alvo', '#Resultado', 'Bot', ''],
      d.posicoes.map((p) => {
        const r = contaEmUso().resultadoPos(p);
        return `<tr><td translate="no"><b>${esc(p.symbol)}</b></td><td class="${p.lado === 'compra' ? 'up' : 'down'}">${LADO[p.lado]}</td><td class="num">${fmtNum(p.lotes, 2)}</td><td class="num">${px(p.symbol, p.entrada)}</td><td class="num">${px(p.symbol, p.stop)}</td><td class="num">${p.alvo != null ? px(p.symbol, p.alvo) : '—'}</td><td class="num ${r ? (r.total >= 0 ? 'up' : 'down') : ''}">${r ? `${money(r.total)} <small>${fmtNum(r.r, 2)} R</small>` : '—'}</td><td class="small">${esc(SEGUIU_TXT[p.projecao?.bot?.seguiu] || '—')}</td><td class="acts"><button class="mini" data-act="be" data-id="${p.id}" ${p.stop === p.entrada ? 'disabled' : ''}>Zero a zero</button><button class="mini danger" data-act="fechar" data-id="${p.id}">Fechar</button></td></tr>`;
      }),
      'Nenhuma posição aberta. Use a boleta ao lado (B compra, S vende).',
    );
  } else if (mesa.aba === 'ordens') {
    html = tabela(
      ['Ativo', 'Tipo', 'Lado', '#Preço', '#Stop', '#Alvo', ''],
      d.ordens.map(
        (o) =>
          `<tr><td translate="no"><b>${esc(o.symbol)}</b></td><td>${esc(o.tipo)}</td><td class="${o.lado === 'compra' ? 'up' : 'down'}">${LADO[o.lado]}</td><td class="num">${px(o.symbol, o.preco)}</td><td class="num">${px(o.symbol, o.stop)}</td><td class="num">${o.alvo != null ? px(o.symbol, o.alvo) : '—'}</td><td><button class="mini" data-act="cancelar" data-id="${o.id}">Cancelar</button></td></tr>`,
      ),
      'Nenhuma ordem pendente. Escolha "Limite" ou "Stop" na boleta ou arraste a linha de entrada.',
    );
  } else if (mesa.aba === 'historico') {
    const h = [...d.historico].reverse().slice(0, 50);
    const seg = (k) => h.filter((x) => x.projecao?.bot?.seguiu === k);
    const taxa = (l) =>
      l.length ? `${Math.round((l.filter((x) => x.resultado > 0).length / l.length) * 100)}% de acerto em ${l.length}` : 'sem operações';
    html =
      `<p class="small muted">Quando seguiu o bot: ${taxa(seg('seguiu'))} · quando contrariou: ${taxa(seg('contrariou'))}.</p>` +
      tabela(
        ['Fechada', 'Ativo', 'Lado', 'Desfecho', '#Resultado', 'Bot', ''],
        h.map(
          (x) =>
            `<tr><td>${quando(x.fechada)}</td><td translate="no">${esc(x.symbol)}</td><td>${LADO[x.lado]}</td><td>${esc(x.desfecho)}</td><td class="num ${x.resultado >= 0 ? 'up' : 'down'}">${money(x.resultado)}${x.r != null ? ` <small>${fmtNum(x.r, 2)} R</small>` : ''}</td><td class="small">${esc(SEGUIU_TXT[x.projecao?.bot?.seguiu] || '—')}</td><td><button class="mini" data-act="ver" data-sym="${esc(x.symbol)}" data-tf="${esc(x.tf || '')}" data-t="${x.aberta}">Ver no gráfico</button></td></tr>`,
        ),
        'Nenhuma operação fechada ainda.',
      );
  } else if (mesa.aba === 'diario') {
    const notas = app.notasDiario() || {};
    const h = [...d.historico].reverse().slice(0, 20);
    html =
      (h.length
        ? `<ul class="drawer-list">${h.map((x) => `<li><b translate="no">${esc(x.symbol)}</b> ${LADO[x.lado]} · ${esc(x.desfecho)} · <span class="${x.resultado >= 0 ? 'up' : 'down'}">${money(x.resultado)}</span><br><span class="muted small">${esc(notas[x.id]?.nota || 'sem nota')}</span></li>`).join('')}</ul>`
        : '<p class="empty">Sem operações fechadas para anotar.</p>') +
      '<p class="small"><a href="#/diario">Abrir o Diário completo</a></p>';
  } else if (mesa.aba === 'botlog') {
    html = d.botLog.length
      ? `<ul class="drawer-list">${d.botLog
          .slice(0, 40)
          .map(
            (l) =>
              `<li class="${l.entrou ? 'up' : ''}"><span class="muted small num">${new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: BRT }).format(new Date(l.t))} · ${esc(l.symbol)} ${esc(l.tf)}</span> ${esc(l.texto)}</li>`,
          )
          .join('')}</ul>`
      : '<p class="empty">O bot ainda não registrou decisões. Ligue o bot automático no painel ao lado.</p>';
  } else if (mesa.aba === 'pareceres') {
    html = tabela(
      ['Quando', 'Ativo', 'Lado', 'Parecer', 'Desfecho'],
      d.pareceres
        .slice(0, 30)
        .map(
          (p) =>
            `<tr><td>${quando(p.criado)}</td><td translate="no">${esc(p.symbol)} · ${esc(p.tf)}</td><td>${LADO[p.lado]}</td><td><span class="verdict-tag" data-v="${esc(p.veredito)}">${esc(p.veredito)}</span></td><td>${esc(p.desfecho || 'em andamento')}</td></tr>`,
        ),
      'Nenhum parecer ainda. Use "Pedir parecer" na boleta.',
    );
  }
  $('drawerBody').innerHTML = html;
}
