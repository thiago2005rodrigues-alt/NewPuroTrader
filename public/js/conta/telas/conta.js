// Tela Conta demo: números, nova operação, custos, curva, posições, ordens e histórico.
import { $, esc, quando, LADO } from '../../comum/util.js';
import { handleEvents } from '../acompanhar.js';
import {
  metrics,
  openResult,
  breakeven,
  partialClose,
  closePosition,
  cancelOrder,
  sizeByRisk,
  openPosition,
  placeOrder,
  toCSV,
  createAccount,
} from '../demo.js';
import { updateChart } from '../desenho.js';
import { money, app, conta, moduloLigado, precoAtual, qty, fmtPx, save, dados, hoje, pct } from '../estado.js';
import { contratoDe, ctxAgora } from '../operar.js';
import { renderAll } from './index.js';

function curvaSvg(acc) {
  const pts = acc.curva.map((c) => c.saldo);
  if (pts.length < 2) return '<p class="muted">A curva aparece depois da primeira operação fechada.</p>';
  const w = 560;
  const h = 120;
  const mn = Math.min(...pts);
  const mx = Math.max(...pts);
  const y = (v) => (mx === mn ? h / 2 : h - ((v - mn) / (mx - mn)) * (h - 10) - 5);
  const d = pts.map((v, i) => `${i ? 'L' : 'M'}${((i / (pts.length - 1)) * w).toFixed(1)},${y(v).toFixed(1)}`).join('');
  return `<svg class="curva" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="Curva de capital de ${money(pts[0], acc.moeda)} para ${money(pts.at(-1), acc.moeda)}"><line x1="0" x2="${w}" y1="${y(acc.saldoInicial)}" y2="${y(acc.saldoInicial)}" stroke="#24505b" stroke-dasharray="3 4"/><path d="${d}" fill="none" stroke="${pts.at(-1) >= acc.saldoInicial ? '#3ccf91' : '#f0727a'}" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
}

export function renderConta() {
  const el = $('contaView');
  if (!el) return;
  const abertos = [...el.querySelectorAll('details')].map((d) => d.open); // a tela é refeita a cada preço: o que você abriu fica aberto
  const st = app.state;
  const acc = conta();
  const m = metrics(acc);
  const contrato = contratoDe(st.symbol);
  const desligada = !moduloLigado('conta');
  const avisos = [
    desligada && 'A conta demo está desligada: ligue no botão acima para operar. O que já está aberto continua com stop e alvo.',
    st.snap?.status?.simulado && 'A cotação deste ativo está simulada, e com ela a conta demo não abre nem fecha operações.',
  ].filter(Boolean);
  const linhaPos = (p) => {
    const px = precoAtual(p.symbol);
    const r = px != null ? openResult(p, px) : null;
    return `<tr data-id="${p.id}"><td><b>${esc(p.symbol)}</b><br><small class="muted">${esc(p.origem)} · ${quando(p.aberta)}</small></td><td>${LADO[p.lado]}</td><td class="num">${qty(p.lotes)}</td><td class="num">${fmtPx(p.symbol, p.entrada)}</td><td class="num">${fmtPx(p.symbol, p.stop)}</td><td class="num">${p.alvo != null ? fmtPx(p.symbol, p.alvo) : '—'}</td><td class="num">${r ? `<b class="${r.total >= 0 ? 'up' : 'down'}">${money(r.total, acc.moeda)}</b><br><small>${String(r.r ?? '—').replace('.', ',')} R</small>` : '<small class="muted">abra o ativo</small>'}</td>
      <td><div class="acts"><button class="mini" data-act="be" ${px == null ? 'disabled' : ''}>Zero a zero</button><button class="mini" data-act="parcial" ${px == null ? 'disabled' : ''}>Parcial 50%</button><button class="mini danger" data-act="fechar" ${px == null ? 'disabled title="Abra este ativo para fechar a preço de mercado"' : ''}>Fechar</button></div></td></tr>`;
  };
  el.innerHTML = `
    ${avisos.length ? `<p class="warn-box">${avisos.join(' ')}</p>` : ''}
    <dl class="cards">
      <div class="kpi"><dt>Saldo</dt><dd>${money(acc.saldo, acc.moeda)}</dd></div>
      <div class="kpi"><dt>Resultado total</dt><dd class="${m.resultado > 0 ? 'up' : m.resultado < 0 ? 'down' : ''}">${money(m.resultado, acc.moeda)}</dd></div>
      <div class="kpi"><dt>Acerto</dt><dd>${pct(m.acerto)}</dd></div>
      <div class="kpi"><dt>Operações</dt><dd>${m.operacoes}</dd></div>
    </dl>
    <details class="mais"><summary>Mais números</summary><dl class="cards">
      <div class="kpi"><dt>Expectativa por operação</dt><dd>${m.expectativa == null ? '—' : money(m.expectativa, acc.moeda)}<small class="muted"> ${m.expectativaR == null ? '' : `${String(m.expectativaR).replace('.', ',')} R`}</small></dd></div>
      <div class="kpi"><dt>Fator de lucro</dt><dd>${m.fatorLucro == null ? '—' : m.fatorLucro === Infinity ? '∞' : String(m.fatorLucro).replace('.', ',')}</dd></div>
      <div class="kpi"><dt>Maior rebaixamento</dt><dd>${String(m.maiorRebaixamento).replace('.', ',')}%</dd></div>
      <div class="kpi"><dt>Sequências</dt><dd class="small">${m.maiorSequenciaGanhos} ganhos · ${m.maiorSequenciaPerdas} perdas</dd></div>
    </dl></details>
    ${m.operacoes > 0 && m.operacoes < 30 ? `<p class="muted small">Com ${m.operacoes} operações a amostra ainda é pequena: os números podem mudar muito.</p>` : ''}

    <div class="ph wide"><h2>Curva de capital</h2>${curvaSvg(acc)}</div>
    <div class="ph wide"><h2>Posições abertas (${acc.posicoes.length})</h2>${acc.posicoes.length ? `<div class="tbl-wrap" tabindex="0" role="region" aria-label="Tabela (role para os lados se precisar)"><table class="tbl"><thead><tr><th>Ativo</th><th>Lado</th><th class="num">Qtd.</th><th class="num">Entrada</th><th class="num">Stop</th><th class="num">Alvo</th><th class="num">Resultado</th><th>Ações</th></tr></thead><tbody id="posBody">${acc.posicoes.map(linhaPos).join('')}</tbody></table></div>` : '<p class="empty">Nenhuma posição aberta. Use "Operar este cenário" na Leitura ou o formulário abaixo.</p>'}</div>
    <div class="ph wide"><h2>Ordens pendentes (${acc.ordens.length})</h2>${acc.ordens.length ? `<div class="tbl-wrap" tabindex="0" role="region" aria-label="Tabela (role para os lados se precisar)"><table class="tbl"><thead><tr><th>Ativo</th><th>Tipo</th><th>Lado</th><th class="num">Preço</th><th class="num">Qtd.</th><th class="num">Stop</th><th class="num">Alvo</th><th></th></tr></thead><tbody>${acc.ordens.map((o) => `<tr data-id="${o.id}"><td>${esc(o.symbol)}</td><td>${esc(o.tipo)}${o.validadeVelas ? ` <small class="muted">(${o.validadeVelas - o.velas} velas)</small>` : ''}</td><td>${LADO[o.lado]}</td><td class="num">${fmtPx(o.symbol, o.preco)}</td><td class="num">${qty(o.lotes)}</td><td class="num">${fmtPx(o.symbol, o.stop)}</td><td class="num">${o.alvo != null ? fmtPx(o.symbol, o.alvo) : '—'}</td><td><button class="mini" data-act="cancelar">Cancelar</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">Nenhuma ordem pendente.</p>'}</div>
    <div class="ph wide"><h2>Histórico (${acc.historico.length})</h2>${
      acc.historico.length
        ? `<div class="tbl-wrap" tabindex="0" role="region" aria-label="Tabela (role para os lados se precisar)"><table class="tbl"><thead><tr><th>Fechada</th><th>Ativo</th><th>Lado</th><th>Desfecho</th><th class="num">Resultado</th><th class="num">R</th><th>Origem</th><th></th></tr></thead><tbody>${[
            ...acc.historico,
          ]
            .reverse()
            .slice(0, 100)
            .map(
              (h) =>
                `<tr data-id="${h.id}"><td>${quando(h.fechada)}</td><td>${esc(h.symbol)}</td><td>${LADO[h.lado]}</td><td>${esc(h.desfecho)}</td><td class="num ${h.resultado >= 0 ? 'up' : 'down'}">${money(h.resultado, acc.moeda)}</td><td class="num">${h.r == null ? '—' : String(h.r).replace('.', ',')}</td><td>${esc(h.origem)}</td><td><button class="mini" data-act="ver">Ver no gráfico</button></td></tr>`,
            )
            .join('')}</tbody></table></div>`
        : '<p class="empty">Nenhuma operação fechada ainda.</p>'
    }</div>
    <details class="mais"><summary>Operar por formulário, custos e exportação</summary>
    <div class="ph-grid" style="margin-top:16px">
      <form id="ticket" class="ph" novalidate>
        <h2>Nova operação em ${esc(st.symbol)}</h2>
        <div class="risk-grid">
          <label>Lado<select name="lado"><option value="compra">Compra</option><option value="venda">Venda</option></select></label>
          <label>Tipo<select name="tipo"><option value="mercado">A mercado</option><option value="limite">Limite</option><option value="stop">Stop</option></select></label>
          <label>Preço (ordens pendentes)<input name="preco" type="number" step="any" inputmode="decimal" /></label>
          <label>Risco por operação (%)<input name="risco" type="number" step="0.1" value="1" inputmode="decimal" /></label>
          <label>Stop<input name="stop" type="number" step="any" inputmode="decimal" required /></label>
          <label>Alvo<input name="alvo" type="number" step="any" inputmode="decimal" /></label>
          <button class="btn" type="submit" ${desligada || !contrato ? 'disabled' : ''}>Enviar para a conta demo</button>
        </div>
        <p class="muted small" style="margin-top:6px">${contrato ? `1 ${esc(contrato.unidade)} = ${esc(contrato.lote)}. O tamanho sai do risco % e da distância até o stop.` : 'Índice não negociável: escolha WIN ou BOVA11.'}</p>
        <p class="ticket-msg small" role="status"></p>
      </form>
      <form id="contaCfg" class="ph" novalidate>
        <h2>Configuração da conta ${esc(app.platform(st.platform).nome)}</h2>
        <div class="risk-grid">
          <label>Saldo inicial (${acc.moeda === 'BRL' ? 'R$' : 'US$'})<input name="saldo" type="number" step="any" value="${acc.saldoInicial}" /></label>
          <label>Comissão por lote, por lado<input name="comissao" type="number" step="any" value="${acc.custos.comissaoPorLote}" /></label>
          <label>Escorregamento (pontos)<input name="slip" type="number" step="any" value="${acc.custos.slippagePontos}" /></label>
          <button class="btn btn-ghost" type="submit">Salvar custos</button>
        </div>
        <div class="row" style="margin-top:10px"><button type="button" id="csvBtn" class="mini">Exportar histórico (CSV)</button><button type="button" id="resetConta" class="mini danger">Zerar conta</button></div>
      </form>
    </div>
    </details>`;

  el.querySelectorAll('details').forEach((d, i) => (d.open = Boolean(abertos[i])));

  // ações
  el.querySelectorAll('#posBody [data-act]').forEach(
    (b) =>
      (b.onclick = () => {
        const id = b.closest('tr').dataset.id;
        const p = acc.posicoes.find((x) => x.id === id);
        const px = precoAtual(p.symbol);
        const t = Math.floor(Date.now() / 1000);
        try {
          if (b.dataset.act === 'be') breakeven(acc, id);
          if (b.dataset.act === 'parcial') partialClose(acc, id, 0.5, px, t, contratoDe(p.symbol)?.passo || 0.01);
          if (b.dataset.act === 'fechar') handleEvents([{ tipo: 'fechada', ...closePosition(acc, id, px, t, 'manual') }], acc, st.platform);
          save('demo');
          renderAll();
          updateChart();
        } catch (e) {
          app.addMsg(`Conta demo: ${e.message}`, 'ia', Date.now(), false);
        }
      }),
  );
  el.querySelectorAll('[data-act="cancelar"]').forEach(
    (b) =>
      (b.onclick = () => {
        cancelOrder(acc, b.closest('tr').dataset.id);
        save('demo');
        renderAll();
        updateChart();
      }),
  );
  el.querySelectorAll('[data-act="ver"]').forEach(
    (b) =>
      (b.onclick = () => {
        const h = acc.historico.find((x) => x.id === b.closest('tr').dataset.id);
        dados.review = h.id;
        location.hash = '#/mercado';
        if (h.symbol !== st.symbol || (h.tf && h.tf !== st.tf)) app.switchTo(h.symbol, h.tf || st.tf);
        setTimeout(updateChart, 50);
      }),
  );
  const tk = $('ticket');
  tk.onsubmit = (e) => {
    e.preventDefault();
    const f = e.target;
    const msg = f.querySelector('.ticket-msg');
    try {
      if (st.snap?.status?.simulado) throw new Error('Dados simulados: a conta demo só opera com cotação real.');
      const preco = st.snap.candles.at(-1).c;
      const tipo = f.tipo.value;
      const entrada = tipo === 'mercado' ? preco : Number(f.preco.value);
      const stop = Number(f.stop.value);
      const alvo = f.alvo.value ? Number(f.alvo.value) : null;
      if (!(entrada > 0) || !(stop > 0)) throw new Error('Informe o preço (para ordem pendente) e o stop.');
      const lotes = sizeByRisk({ saldo: acc.saldo, riscoPct: Number(f.risco.value), entrada, stop, contrato });
      const projecao = {
        riscoPct: Number(f.risco.value),
        saldo: acc.saldo,
        entrada,
        stop,
        alvo,
        t: st.snap.candles.at(-2)?.t,
        tf: st.tf,
        vies: st.snap.analysis?.confluencia?.vies,
        cenario: 'Operação manual',
        regras: [],
        contexto: st.snap.analysis?.pronto ? ctxAgora() : null,
      };
      if (tipo === 'mercado')
        openPosition(acc, {
          symbol: st.symbol,
          lado: f.lado.value,
          lotes,
          preco,
          stop,
          alvo,
          t: Math.floor(Date.now() / 1000),
          contrato,
          projecao,
          tf: st.tf,
        });
      else
        placeOrder(acc, {
          symbol: st.symbol,
          lado: f.lado.value,
          tipo,
          preco: entrada,
          lotes,
          stop,
          alvo,
          t: st.snap.candles.at(-2)?.t,
          contrato,
          projecao,
          tf: st.tf,
        });
      save('demo');
      renderAll();
      updateChart();
      $('ticket')?.querySelector('.ticket-msg') &&
        ($('ticket').querySelector('.ticket-msg').textContent = `Feito: ${qty(lotes)} ${contrato.unidade}.`);
    } catch (err) {
      msg.textContent = err.message;
    }
  };
  $('contaCfg').onsubmit = (e) => {
    e.preventDefault();
    const f = e.target;
    acc.custos = { comissaoPorLote: Math.max(0, Number(f.comissao.value) || 0), slippagePontos: Math.max(0, Number(f.slip.value) || 0) };
    const novo = Number(f.saldo.value);
    if (novo > 0 && novo !== acc.saldoInicial && !acc.historico.length && !acc.posicoes.length) {
      acc.saldoInicial = novo;
      acc.saldo = novo;
      acc.curva = [{ t: Date.now(), saldo: novo }];
    }
    save('demo');
    renderConta();
  };
  $('csvBtn').onclick = () => {
    const blob = new Blob([toCSV(acc)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `conta-demo-${st.platform}-${hoje()}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $('resetConta').onclick = () => {
    if (!confirm('Zerar a conta demo desta plataforma? Posições, ordens e histórico serão apagados.')) return;
    dados.demo.contas[st.platform] = createAccount({ moeda: acc.moeda, saldoInicial: acc.saldoInicial, custos: acc.custos });
    save('demo');
    renderAll();
    updateChart();
  };
}
