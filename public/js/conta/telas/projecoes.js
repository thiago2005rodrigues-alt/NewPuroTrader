// Tela Projeções: planos em andamento e encerrados.
import { $, esc, LADO, quando } from '../../comum/util.js';
import { openResult } from '../demo.js';
import { updateChart } from '../desenho.js';
import { app, dados, precoAtual, fmtPx, money, moduloLigado } from '../estado.js';

export function renderProjecoes() {
  const el = $('projView');
  if (!el) return;
  const st = app.state;
  const linhas = [];
  for (const [plat, acc] of Object.entries(dados.demo.contas)) {
    for (const p of acc.posicoes) {
      const px = precoAtual(p.symbol);
      const r = px != null ? openResult(p, px) : null;
      linhas.push(
        `<tr><td><b>${esc(p.symbol)}</b> <small class="muted">${esc(app.platform(plat)?.nome || plat)}</small></td><td>${LADO[p.lado]} · ${esc(p.projecao.cenario || '')}</td><td class="num">${fmtPx(p.symbol, p.projecao.entrada)} / ${fmtPx(p.symbol, p.stop)} / ${p.alvo != null ? fmtPx(p.symbol, p.alvo) : '—'}</td><td>${quando(p.projecao.t)}</td><td class="num">${r ? `<b class="${r.total >= 0 ? 'up' : 'down'}">${money(r.total, acc.moeda)} · ${String(r.r ?? '—').replace('.', ',')} R</b>` : '—'}</td><td><span class="pill ok">dentro do plano</span></td></tr>`,
      );
    }
    for (const o of acc.ordens)
      linhas.push(
        `<tr><td><b>${esc(o.symbol)}</b></td><td>Ordem ${esc(o.tipo)} · ${LADO[o.lado]}</td><td class="num">${fmtPx(o.symbol, o.preco)} / ${fmtPx(o.symbol, o.stop)} / ${o.alvo != null ? fmtPx(o.symbol, o.alvo) : '—'}</td><td>${quando(o.criada)}</td><td>—</td><td><span class="pill pendente">aguardando entrada</span></td></tr>`,
      );
  }
  for (const v of dados.brain.virtuais)
    linhas.push(
      `<tr><td><b>${esc(v.contexto.symbol)}</b> <small class="muted">${esc(v.contexto.tf)}</small></td><td>${LADO[v.lado]} · ${esc(v.titulo)} <small class="muted">(rastreado pelo cérebro)</small></td><td class="num">${fmtPx(v.contexto.symbol, v.entrada)} / ${fmtPx(v.contexto.symbol, v.stop)} / ${fmtPx(v.contexto.symbol, v.alvo)}</td><td>${quando(v.criado)}</td><td>—</td><td><span class="pill">${v.ativa ? 'em andamento' : 'aguardando entrada'}</span></td></tr>`,
    );
  const hist = Object.entries(dados.demo.contas)
    .flatMap(([plat, acc]) => acc.historico.map((h) => ({ ...h, moeda: acc.moeda })))
    .sort((a, b) => b.fechada - a.fechada)
    .slice(0, 30);
  el.innerHTML = `${!moduloLigado('projecoes') ? '<p class="warn-box">As projeções estão desligadas: o gráfico não desenha os planos. Ligue no botão acima.</p>' : ''}
    <div class="ph wide"><h2>Em andamento (${linhas.length})</h2>${linhas.length ? `<div class="tbl-wrap" tabindex="0" role="region" aria-label="Tabela (role para os lados se precisar)"><table class="tbl"><thead><tr><th>Ativo</th><th>Plano</th><th class="num">Entrada / stop / alvo</th><th>Desde</th><th class="num">Resultado</th><th>Situação</th></tr></thead><tbody>${linhas.join('')}</tbody></table></div>` : '<p class="empty">Nenhuma projeção em andamento. Clique em "Operar este cenário" na Leitura, ou ligue o Cérebro para rastrear o cenário favorecido.</p>'}</div>
    <div class="ph wide"><h2>Encerradas</h2>${hist.length ? `<div class="tbl-wrap" tabindex="0" role="region" aria-label="Tabela (role para os lados se precisar)"><table class="tbl"><thead><tr><th>Ativo</th><th>Plano</th><th>Desfecho</th><th class="num">Resultado</th><th></th></tr></thead><tbody>${hist.map((h) => `<tr><td>${esc(h.symbol)}</td><td>${LADO[h.lado]} · ${esc(h.projecao?.cenario || '')}</td><td><span class="pill ${h.motivo === 'alvo' ? 'ok' : h.motivo === 'stop' ? 'erro' : ''}">${esc(h.desfecho)}</span></td><td class="num ${h.resultado >= 0 ? 'up' : 'down'}">${money(h.resultado, h.moeda)}${h.r != null ? ` · ${String(h.r).replace('.', ',')} R` : ''}</td><td><button class="mini" data-ver="${h.id}" data-sym="${esc(h.symbol)}" data-tf="${esc(h.tf || '')}">Rever no gráfico</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">Nenhuma projeção encerrada ainda.</p>'}</div>`;
  el.querySelectorAll('[data-ver]').forEach(
    (b) =>
      (b.onclick = () => {
        dados.review = b.dataset.ver;
        location.hash = '#/mercado';
        if (b.dataset.sym !== st.symbol || (b.dataset.tf && b.dataset.tf !== st.tf)) app.switchTo(b.dataset.sym, b.dataset.tf || st.tf);
        setTimeout(updateChart, 50);
      }),
  );
}
