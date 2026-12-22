// Metas e disciplina (tela Diário): mede se o plano foi seguido, nunca o lucro.
import { BRT, $, esc } from '../../comum/util.js';
import { resumoDisciplina, avisoBoleta, normalizarMetas } from '../disciplina.js';
import { conta, hoje, dados, save, app } from '../estado.js';

// ---------- metas e disciplina ----------
function disciplinaAgora() {
  const acc = conta();
  const trades = acc.historico.filter((h) => h.origem !== 'replay');
  const hojeAbertas = acc.posicoes.filter(
    (p) =>
      Date.now() / 1000 - p.aberta < 86400 &&
      new Intl.DateTimeFormat('en-CA', { timeZone: BRT }).format(new Date(p.aberta * 1000)) === hoje(),
  ).length;
  return resumoDisciplina(trades, dados.metas, { saldoRef: acc.saldoInicial, abertasHoje: hojeAbertas });
}

export function avisosDisciplina(riscoPct) {
  if (!dados.metas) return [];
  return avisoBoleta({ riscoPct, metas: dados.metas, hoje: disciplinaAgora().hoje });
}

export const metasAtuais = () => dados.metas;

export function renderMetas() {
  const el = $('metasView');
  if (!el || !dados.metas) return;
  const r = disciplinaAgora();
  const m = r.metas;
  const pct = (x) => (x == null ? '—' : `${Math.round(x * 100)}%`);
  const nf = (x) => String(x).replace('.', ',');
  el.innerHTML = `<div class="ph wide metas">
    <div class="block-head"><h2>Metas e disciplina</h2><small>mede se você seguiu o plano, não o lucro</small></div>
    <form id="metasForm" class="metas-form">
      <label>Risco máximo por operação (%)<input name="riscoMaxPct" type="number" step="0.1" min="0.1" max="5" value="${m.riscoMaxPct}" inputmode="decimal" /></label>
      <label>Operações por dia, no máximo<input name="opsMaxDia" type="number" step="1" min="1" max="50" value="${m.opsMaxDia}" inputmode="numeric" /></label>
      <label>Perda máxima do dia (%)<input name="perdaDiaMaxPct" type="number" step="0.5" min="0.5" max="20" value="${m.perdaDiaMaxPct}" inputmode="decimal" /></label>
      <button class="btn" type="submit">Salvar metas</button>
    </form>
    <dl class="cards">
      <div class="kpi"><dt>Operações hoje</dt><dd>${r.hoje.ops} <small>de ${m.opsMaxDia}</small></dd></div>
      <div class="kpi"><dt>Perda do dia</dt><dd class="${r.hoje.perdaPct >= m.perdaDiaMaxPct ? 'down' : ''}">${nf(r.hoje.perdaPct)}% <small>meta ${nf(m.perdaDiaMaxPct)}%</small></dd></div>
      <div class="kpi"><dt>Hoje</dt><dd>${r.hoje.parar ? '<span class="down">Meta diz: parar</span>' : '<span class="up">Dentro das metas</span>'}</dd></div>
    </dl>
    ${
      r.semanas.length
        ? `<div class="tbl-wrap" tabindex="0" role="region" aria-label="Tabela (role para os lados se precisar)"><table class="tbl"><thead><tr><th>Semana</th><th class="num">Operações</th><th class="num">Seguiram o plano</th><th class="num">Dias acima do limite</th><th>O que escapou</th></tr></thead><tbody>${r.semanas
            .slice(0, 12)
            .map(
              (w) =>
                `<tr><td><b>${esc(w.semana)}</b></td><td class="num">${w.ops}</td><td class="num">${w.respeitadas} <small>(${pct(w.pct)})</small></td><td class="num">${w.diasAcimaDoLimite}</td><td class="small">${w.violacoes.map((v) => `${esc(v.texto)} ×${v.n}`).join('; ') || '—'}</td></tr>`,
            )
            .join('')}</tbody></table></div>`
        : '<p class="empty">As semanas aparecem quando houver operações fechadas na conta demo.</p>'
    }
    ${
      r.ranking.length
        ? `<h3>Suas semanas mais disciplinadas</h3><ol class="rank">${r.ranking
            .slice(0, 5)
            .map(
              (w) =>
                `<li><b>${esc(w.semana)}</b>: ${pct(w.pct)} das ${w.ops} operações seguiram o plano${w.diasAcimaDoLimite ? `, ${w.diasAcimaDoLimite} dia(s) acima do limite de operações` : ''}</li>`,
            )
            .join('')}</ol>`
        : ''
    }
    <details class="mais"><summary>Como a disciplina é medida</summary><p class="muted small">Seguir o plano = stop desde a entrada, risco dentro da meta e stop nunca afastado depois de abrir. O ranking compara só as suas semanas (com pelo menos 3 operações) e nunca usa o lucro: arriscar mais ou operar mais não sobe a pontuação.</p></details>
  </div>`;
  $('metasForm').onsubmit = (e) => {
    e.preventDefault();
    const f = e.target;
    dados.metas = {
      ...normalizarMetas({ riscoMaxPct: f.riscoMaxPct.value, opsMaxDia: f.opsMaxDia.value, perdaDiaMaxPct: f.perdaDiaMaxPct.value }),
    };
    save('metas');
    renderMetas();
    app.toast?.('Metas salvas.', 'info');
  };
}
