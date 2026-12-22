// Tela Diário: notas e etiquetas de cada operação e relatório semanal.
import { $, esc } from '../comum/util.js';
import { guardado, app, save } from './estado.js';

export const notasDiario = () => guardado.diario?.notas || {};

// ---------- diário ----------
let journal = null;

export async function renderDiario(trades) {
  const el = $('diarioView');
  if (!el || !app) return;
  journal ||= await import('../conta/diario.js');
  const { setNote, weeklyReport, parseTags } = journal;
  const rel = weeklyReport(trades, guardado.diario);
  const money = (v, m) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: m }).format(v);
  const pct = (x) => (x == null ? '—' : `${(x * 100).toFixed(0)}%`);
  const notas = guardado.diario.notas || {};
  const quando = (t) =>
    new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).format(new Date(t * 1000));
  el.innerHTML = `
    <div class="ph wide"><h2>Relatório semanal</h2>${
      rel.length
        ? `<div class="tbl-wrap" tabindex="0" role="region" aria-label="Tabela (role para os lados se precisar)"><table class="tbl"><thead><tr><th>Semana</th><th class="num">Operações</th><th class="num">Acerto</th><th class="num">Resultado</th><th class="num">R médio</th><th>Melhor e pior</th><th>Etiquetas</th></tr></thead><tbody>${rel
            .map(
              (w) =>
                `<tr><td><b>${esc(w.semana)}</b></td><td class="num">${w.operacoes}</td><td class="num">${pct(w.acerto)}</td><td class="num">${Object.entries(
                  w.resultado,
                )
                  .map(([m, v]) => `<span class="${v >= 0 ? 'up' : 'down'}">${money(v, m)}</span>`)
                  .join(
                    '<br>',
                  )}</td><td class="num">${w.mediaR == null ? '—' : String(w.mediaR).replace('.', ',')}</td><td class="small">${w.melhor ? `▲ ${esc(w.melhor.symbol)} ${String(w.melhor.r).replace('.', ',')} R` : ''}${w.pior ? `<br>▼ ${esc(w.pior.symbol)} ${String(w.pior.r).replace('.', ',')} R` : ''}</td><td>${
                  w.etiquetas.length
                    ? w.etiquetas
                        .slice(0, 5)
                        .map(
                          (e) =>
                            `<span class="tag-chip" title="R médio ${String(e.mediaR).replace('.', ',')}">${esc(e.nome)} ×${e.n}</span>`,
                        )
                        .join(' ')
                    : '<small class="muted">—</small>'
                }</td></tr>`,
            )
            .join(
              '',
            )}</tbody></table></div>${rel.some((w) => w.operacoes < 10) ? '<p class="muted small" style="margin-top:6px">Semanas com poucas operações dizem pouco: olhe a tendência ao longo das semanas.</p>' : ''}`
        : '<p class="empty">O relatório aparece quando houver operações fechadas na conta demo.</p>'
    }</div>
    <div class="ph wide"><h2>Operações (${trades.length})</h2>${
      trades.length
        ? `<div class="tbl-wrap" tabindex="0" role="region" aria-label="Tabela (role para os lados se precisar)"><table class="tbl"><thead><tr><th>Operação</th><th class="num">Resultado</th><th style="min-width:280px">Nota e etiquetas</th></tr></thead><tbody>${[
            ...trades,
          ]
            .sort((a, b) => b.fechada - a.fechada)
            .slice(0, 100)
            .map((t) => {
              const n = notas[t.id] || {};
              return `<tr data-id="${esc(t.id)}"><td><b>${esc(t.symbol)}</b> ${t.lado === 'compra' ? 'Compra' : 'Venda'}<br><small class="muted">${quando(t.fechada)} · ${esc(t.desfecho)} · ${esc(t.origem)}</small></td><td class="num ${t.resultado >= 0 ? 'up' : 'down'}">${money(t.resultado, t.moeda)}<br><small>${t.r == null ? '' : `${String(t.r).replace('.', ',')} R`}</small></td>
        <td><form class="journal-note"><label class="sr-only" for="n-${esc(t.id)}">Nota da operação</label><textarea id="n-${esc(t.id)}" name="nota" maxlength="2000" placeholder="O que pensou, o que faria diferente…">${esc(n.nota || '')}</textarea><label class="sr-only" for="e-${esc(t.id)}">Etiquetas separadas por vírgula</label><input id="e-${esc(t.id)}" name="etiquetas" value="${esc((n.etiquetas || []).join(', '))}" placeholder="Etiquetas: plano seguido, pressa…" /><div class="row"><button class="mini" type="submit">Salvar nota</button>${(n.etiquetas || []).map((e) => `<span class="tag-chip">${esc(e)}</span>`).join('')}</div></form></td></tr>`;
            })
            .join('')}</tbody></table></div>`
        : '<p class="empty">Nenhuma operação fechada ainda. Opere na conta demo e volte aqui para anotar.</p>'
    }</div>`;
  el.querySelectorAll('.journal-note').forEach(
    (f) =>
      (f.onsubmit = (e) => {
        e.preventDefault();
        const id = f.closest('tr').dataset.id;
        guardado.diario = setNote(guardado.diario, id, { nota: f.nota.value, etiquetas: parseTags(f.etiquetas.value) });
        save('diario', guardado.diario);
        renderDiario(trades);
        app.addMsg('Nota salva no diário.', 'ia', Date.now(), false);
      }),
  );
}
