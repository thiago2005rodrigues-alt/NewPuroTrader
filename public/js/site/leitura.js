// Bloco Leitura: preço, viés, força do sinal, cenários e regras de estudo.
import { api } from '../comum/api.js';
import { refreshInfo, addInfo } from '../comum/baloes.js';
import { forcaSinal, viesFrase, concordancia, riscoCenario, rrTexto, ordenarCenarios } from '../comum/explica.js';
import { $, esc, LADO } from '../comum/util.js';
import { addMsg } from './chat.js';
import { state, fmt, chart, timeFmt, plat, raw } from './estado.js';
import { mesaMod, ensureTrading } from './modulos.js';

export function renderPrice() {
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

// ---------- leitura ----------
const VIES = { comprador: 'Viés comprador', vendedor: 'Viés vendedor', neutro: 'Sem viés claro' };

export function renderAnalysis(a) {
  renderPrice();
  document.body.classList.remove('loading-data');
  if (state.jumpT && state.snap?.candles?.length) {
    const t = state.jumpT;
    state.jumpT = null;
    setTimeout(() => chart.jumpTo(t), 0);
  }
  mesaMod?.onFirstData();
  if (!a?.pronto) {
    $('biasLabel').textContent = a?.motivo || 'Carregando…';
    return;
  }
  const { score, vies, fatores } = a.confluencia;
  const forca = forcaSinal(score);
  $('biasLabel').textContent = VIES[vies];
  $('biasLabel').className = `bias-label ${vies === 'comprador' ? 'up' : vies === 'vendedor' ? 'down' : ''}`;
  $('biasScore').innerHTML =
    `<span class="forca" data-n="${forca.nivel}">${forca.texto}</span> <small class="num">${score > 0 ? '+' : score < 0 ? '−' : ''}${Math.abs(score)}</small>`;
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
  $('chart').setAttribute(
    'aria-label',
    `Gráfico de velas de ${state.symbol} no ${state.tf}${ultima ? `, último preço ${fmt(ultima.c)}` : ''}. Estrutura ${a.estrutura.tendencia}, ${viesFrase(vies, score)}, ${forca.texto.toLowerCase()}. ${a.zonas?.length || 0} zonas de suporte e resistência desenhadas.`,
  );
  const conc = concordancia(fatores, score);
  $('biasWhy').textContent =
    `${conc.total ? `${conc.concordam} de ${conc.total} sinais concordam com o viés.` : 'Nenhum sinal forte agora.'} A força do sinal mostra quantos concordam, não a chance de acerto.`;
  $('biasWhy').title = fatores.map((f) => `${f.peso > 0 ? '+' : ''}${f.peso} ${f.texto}`).join('\n');
  const moeda = plat().moeda;
  const card = ({ c, i }, fraco) => {
    const risco = c.entrada != null ? riscoCenario(c, a.atr) : null;
    return `
    <article class="scn${c.favorecido ? ' fav' : ''}${fraco ? ' weak' : ''}" data-lado="${c.lado}">
      <div class="t"><span>${esc(c.titulo)}</span><span class="tag">${c.bloqueado ? 'Bloqueado · ' : fraco ? 'Fraco · ' : c.favorecido ? 'Favorecido · ' : ''}${LADO[c.lado]}</span></div>
      <p>${esc(c.gatilho)}</p>
      ${c.bloqueado ? `<p class="blocked">${esc(c.bloqueado.texto)}</p>` : ''}
      ${
        c.entrada != null
          ? `<div class="lv"><span>Entrada<b>${fmt(c.entrada)}</b></span><span>Stop<b>${fmt(c.stop)}</b></span><span>Alvo<b>${fmt(c.alvo)}</b></span></div>
      <p class="risk-line"><span class="risk-tag" data-r="${risco.nivel}">Risco ${risco.nivel}</span> <span class="muted">${esc(risco.motivos.join('; '))}.</span></p>
      <p class="rr-line">${rrTexto(c.rr, moeda).replace(/^p/, 'P')}.${fraco ? ' <span class="muted">Alvo menor que 1,5 vez o risco: cenário fraco.</span>' : ''}</p>
      <p>${esc(c.invalidacao)}</p>
      <div class="row"><button type="button" class="link-btn" data-use="${i}">Levar para a calculadora</button>${c.bloqueado ? '' : `<button type="button" class="link-btn" data-operar="${i}">Operar este cenário na conta demo</button>`}</div>`
          : ''
      }
    </article>`;
  };
  const { bons, fracos } = ordenarCenarios(a.cenarios);
  const abertoMais = $('scenarios').querySelector('details.more')?.open;
  $('scenarios').innerHTML =
    bons.map((x) => card(x, false)).join('') +
    (fracos.length
      ? `<details class="more"${abertoMais ? ' open' : ''}><summary>Ver mais ${fracos.length} cenário${fracos.length > 1 ? 's' : ''} fraco${fracos.length > 1 ? 's' : ''}</summary>${fracos.map((x) => card(x, true)).join('')}</details>`
      : '');
  renderRuleNotes(a);
  reportRuleTriggers(a);
  $('scenarios')
    .querySelectorAll('[data-operar]')
    .forEach(
      (b) =>
        (b.onclick = async () => {
          try {
            const m = await ensureTrading();
            m.operarCenario(a.cenarios[+b.dataset.operar]);
          } catch (e) {
            addMsg(e.message, 'ia', Date.now(), false);
          }
        }),
    );
  $('scenarios')
    .querySelectorAll('[data-use]')
    .forEach(
      (b) =>
        (b.onclick = () => {
          const c = a.cenarios[+b.dataset.use];
          const f = $('riskForm');
          f.entrada.value = raw(c.entrada);
          f.stop.value = raw(c.stop);
          f.alvo.value = raw(c.alvo);
          f.closest('details').open = true;
          if (!f.closest('#blockStore')) f.saldo.focus();
        }),
    );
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
  api('/api/estudos/eventos', {
    method: 'POST',
    body: { eventos: [{ tipo: 'disparo', regras: ids, simbolo: state.symbol, tf: state.tf, t }] },
  }).catch(() => {});
}
