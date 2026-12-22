// Relatório semanal para imprimir ou salvar em PDF (pelo próprio navegador: Imprimir → Salvar como PDF).
// montarRelatorio é puro (testável); renderRelatorio desenha a página #/relatorio.
import { esc, LADO } from '../comum/util.js';
import { isoWeek, weeklyReport } from './diario.js';
import { normalizarMetas, avaliarOperacao } from './disciplina.js';

const SEG = { seguiu: 'Seguiu o bot', contrariou: 'Contrariou o bot', 'sem sinal': 'Bot sem sinal' };

export function semanasDisponiveis(trades, agora = Date.now()) {
  const s = new Set(trades.filter((t) => t.fechada).map((t) => isoWeek(t.fechada)));
  s.add(isoWeek(agora / 1000));
  return [...s].sort().reverse();
}

export function montarRelatorio({ trades = [], notas = {}, semana, metas = {}, pareceres = [], saldoRef = 10000 } = {}) {
  const da = trades
    .filter((t) => t.fechada && isoWeek(t.fechada) === semana && t.origem !== 'replay')
    .sort((a, b) => a.fechada - b.fechada);
  const base = weeklyReport(da, { notas })[0] || null;
  const m = normalizarMetas(metas);
  const disc = da.map((t) => ({ t, a: avaliarOperacao(t, m, { saldoRef }) }));
  const grupo = (k) => {
    const l = da.filter((t) => (t.projecao?.bot?.seguiu || 'sem sinal') === k);
    return { n: l.length, acertos: l.filter((t) => t.resultado > 0).length, resultado: l.reduce((s, t) => s + t.resultado, 0) };
  };
  // curva de capital da semana (soma dos resultados em ordem)
  let acc = 0;
  const curva = da.map((t) => (acc += t.resultado));
  const porAtivo = {};
  for (const t of da) {
    const x = (porAtivo[t.symbol] ||= { symbol: t.symbol, n: 0, resultado: 0, moeda: t.moeda });
    x.n++;
    x.resultado += t.resultado;
  }
  const pw = pareceres.filter((p) => p.criado && isoWeek(p.criado) === semana);
  return {
    semana,
    operacoes: da.length,
    base,
    disciplina: {
      seguiram: disc.filter((x) => x.a.ok).length,
      total: disc.length,
      falhas: disc.filter((x) => !x.a.ok).map((x) => ({ id: x.t.id, symbol: x.t.symbol, violacoes: x.a.violacoes })),
    },
    bot: { seguiu: grupo('seguiu'), contrariou: grupo('contrariou'), semSinal: grupo('sem sinal') },
    curva,
    porAtivo: Object.values(porAtivo).sort((a, b) => b.n - a.n),
    pareceres: { total: pw.length, porVeredito: pw.reduce((o, p) => ((o[p.veredito] = (o[p.veredito] || 0) + 1), o), {}) },
    lista: da.map((t) => ({ ...t, nota: notas[t.id]?.nota || '', etiquetas: notas[t.id]?.etiquetas || [] })),
  };
}

function curvaSvg(curva) {
  if (curva.length < 2) return '';
  const w = 560;
  const h = 120;
  const pts = [0, ...curva];
  const lo = Math.min(...pts);
  const hi = Math.max(...pts);
  const y = (v) => h - 8 - ((v - lo) / (hi - lo || 1)) * (h - 16);
  const x = (i) => 8 + (i / (pts.length - 1)) * (w - 16);
  const d = pts.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return `<svg class="rel-curva" viewBox="0 0 ${w} ${h}" role="img" aria-label="Curva do resultado da semana, de ${pts[0]} até ${pts.at(-1).toFixed(2)}"><line x1="8" x2="${w - 8}" y1="${y(0)}" y2="${y(0)}" class="zero"/><path d="${d}" class="${pts.at(-1) >= 0 ? 'up' : 'down'}"/></svg>`;
}

export function renderRelatorio(el, ctx) {
  const { trades, notas, metas, pareceres, saldoRef, fmtPrice, usuario } = ctx;
  const semanas = semanasDisponiveis(trades);
  const semana = ctx.semana && semanas.includes(ctx.semana) ? ctx.semana : semanas[0];
  const r = montarRelatorio({ trades, notas, semana, metas, pareceres, saldoRef });
  const moeda = trades[0]?.moeda || 'USD';
  const money = (v, m = moeda) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: m }).format(Math.abs(v) < 0.005 ? 0 : v);
  const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '—');
  const q = (t) =>
    new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(t * 1000));
  const b = r.base;
  el.innerHTML = `
    <div class="rel-tools no-print">
      <label>Semana <select id="relSemana">${semanas.map((s) => `<option ${s === semana ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
      <button id="relPrint" class="btn" type="button">Imprimir ou salvar em PDF</button>
      <a href="#/diario" class="small">Voltar ao Diário</a>
    </div>
    <article class="relatorio" aria-labelledby="relTitle">
      <header class="rel-head">
        <img src="/assets/logo.svg" width="32" height="32" alt="" />
        <div><h1 id="relTitle">Relatório semanal · ${esc(semana)}</h1><p class="muted">Conta demo de ${esc(usuario || 'local')} · gerado em ${new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</p></div>
      </header>
      ${
        r.operacoes
          ? `
      <dl class="rel-kpis">
        <div><dt>Operações</dt><dd>${r.operacoes}</dd></div>
        <div><dt>Acerto</dt><dd>${pct(b.ganhos, b.operacoes)}</dd></div>
        <div><dt>Resultado</dt><dd class="${(b.resultado[moeda] || 0) >= 0 ? 'up' : 'down'}">${Object.entries(b.resultado)
          .map(([m, v]) => money(v, m))
          .join(' · ')}</dd></div>
        <div><dt>R médio</dt><dd>${b.mediaR == null ? '—' : String(b.mediaR).replace('.', ',')}</dd></div>
        <div><dt>Seguiram o plano</dt><dd>${r.disciplina.seguiram} de ${r.disciplina.total}</dd></div>
      </dl>
      ${curvaSvg(r.curva)}
      <section><h2>Você e o bot</h2>
        <table class="tbl"><thead><tr><th></th><th class="num">Operações</th><th class="num">Acerto</th><th class="num">Resultado</th></tr></thead><tbody>
          ${[
            ['Seguiu o bot', r.bot.seguiu],
            ['Contrariou o bot', r.bot.contrariou],
            ['Bot sem sinal', r.bot.semSinal],
          ]
            .map(
              ([n, g]) =>
                `<tr><td>${n}</td><td class="num">${g.n}</td><td class="num">${pct(g.acertos, g.n)}</td><td class="num">${g.n ? money(g.resultado) : '—'}</td></tr>`,
            )
            .join('')}
        </tbody></table>
      </section>
      <section><h2>Por ativo</h2><table class="tbl"><thead><tr><th>Ativo</th><th class="num">Operações</th><th class="num">Resultado</th></tr></thead><tbody>${r.porAtivo.map((a) => `<tr><td>${esc(a.symbol)}</td><td class="num">${a.n}</td><td class="num">${money(a.resultado, a.moeda)}</td></tr>`).join('')}</tbody></table></section>
      ${b.etiquetas.length ? `<section><h2>Etiquetas do Diário</h2><p>${b.etiquetas.map((e) => `${esc(e.nome)} ×${e.n} (R médio ${String(e.mediaR).replace('.', ',')})`).join(' · ')}</p></section>` : ''}
      ${r.disciplina.falhas.length ? `<section><h2>O que escapou do plano</h2><ul>${r.disciplina.falhas.map((f) => `<li>${esc(f.symbol)}: ${esc(f.violacoes.join('; '))}</li>`).join('')}</ul></section>` : ''}
      ${
        r.pareceres.total
          ? `<section><h2>Pareceres pedidos</h2><p>${r.pareceres.total}: ${Object.entries(r.pareceres.porVeredito)
              .map(([v, n]) => `${esc(v)} ${n}`)
              .join(', ')}</p></section>`
          : ''
      }
      <section><h2>Operações</h2><table class="tbl rel-ops"><thead><tr><th>Fechada</th><th>Ativo</th><th>Lado</th><th class="num">Entrada</th><th class="num">Resultado</th><th>Bot</th><th>Nota</th></tr></thead><tbody>
        ${r.lista.map((t) => `<tr><td>${q(t.fechada)}</td><td>${esc(t.symbol)}</td><td>${LADO[t.lado]}</td><td class="num">${esc(fmtPrice(t.symbol, t.entrada))}</td><td class="num ${t.resultado >= 0 ? 'up' : 'down'}">${money(t.resultado, t.moeda)}${t.r != null ? ` (${String(t.r).replace('.', ',')} R)` : ''}</td><td>${esc(SEG[t.projecao?.bot?.seguiu] || '—')}</td><td>${esc(t.nota)}${t.etiquetas.length ? ` <small>[${esc(t.etiquetas.join(', '))}]</small>` : ''}</td></tr>`).join('')}
      </tbody></table></section>`
          : '<p class="empty">Nenhuma operação fechada nesta semana na conta demo.</p>'
      }
      <footer class="rel-foot"><p>Conta demo, sem dinheiro real. Resultado passado não garante resultado futuro. Conteúdo educacional, não é recomendação de investimento.</p></footer>
    </article>`;
  el.querySelector('#relSemana').onchange = (e) => renderRelatorio(el, { ...ctx, semana: e.target.value });
  el.querySelector('#relPrint').onclick = () => window.print();
}
