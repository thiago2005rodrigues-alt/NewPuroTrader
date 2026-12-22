// /admin#/estudos: fontes estudadas, regras e o resultado real de cada regra (inclusive os negativos).
const PCT = (x) => (x == null ? '—' : `${(x * 100).toFixed(0)}%`);

export async function renderEstudos(view, ui) {
  const { call, toast, esc, head, dis } = ui;
  const d = await call('/api/admin/estudos');
  const state = renderEstudos.state || (renderEstudos.state = { tipo: '', pais: '', status: '', q: '', rstatus: '' });
  // link do painel do bot na Mesa: /admin#/estudos?q=ID_DA_REGRA
  const qLink = new URLSearchParams(location.hash.split('?')[1] || '').get('q');
  if (qLink && !renderEstudos.qAplicado) {
    state.regraQ = qLink.slice(0, 60);
    renderEstudos.qAplicado = true;
  }
  const min = d.config.amostraMinima;

  // totais
  const by = (arr, k) => arr.reduce((m, x) => ((m[x[k]] = (m[x[k]] || 0) + 1), m), {});
  const porTipo = by(d.fontes, 'tipo');
  const porPais = by(d.fontes, 'pais');
  const porStatus = by(d.regras, 'status');
  const bars = (obj) => {
    const max = Math.max(1, ...Object.values(obj));
    return `<div class="bars">${
      Object.entries(obj)
        .map(
          ([k, v]) => `<div class="bar-row"><span>${esc(k)}</span><i style="width:${(v / max) * 100}%"></i><b class="num">${v}</b></div>`,
        )
        .join('') || '<p class="muted">—</p>'
    }</div>`;
  };
  // linha do tempo (fontes por mês de estudo)
  const meses = by(
    d.fontes.map((f) => ({ m: String(f.data_estudo).slice(0, 7) })),
    'm',
  );
  const timeline = Object.keys(meses)
    .sort()
    .map((m) => `<li><b>${esc(m)}</b> · ${meses[m]} fonte${meses[m] === 1 ? '' : 's'}</li>`)
    .join('');

  const fontes = d.fontes.filter(
    (f) =>
      (!state.tipo || f.tipo === state.tipo) &&
      (!state.pais || f.pais === state.pais) &&
      (!state.status || f.status === state.status) &&
      (!state.q || `${f.autor} ${f.titulo}`.toLowerCase().includes(state.q.toLowerCase())),
  );
  const regras = d.regras.filter((r) => ((!state.regraQ || r.id === state.regraQ) && !state.rstatus) || r.status === state.rstatus);
  const opt = (vals, cur) =>
    `<option value="">Todos</option>${vals.map((v) => `<option ${v === cur ? 'selected' : ''}>${esc(v)}</option>`).join('')}`;
  const fonteNome = (id) => d.fontes.find((f) => f.id === id)?.autor || id;

  view.innerHTML = `<section class="adm-sec">
    ${head('Estudos', 'Fontes estudadas (vídeos, livros, artigos e traders) e as regras tiradas delas. Os números abaixo são os resultados reais da conta demo e dos cenários rastreados, inclusive os negativos. Nada aqui é promessa de lucro.')}
    ${d.origem === 'repositorio' ? '<p class="warn-box">Usando a biblioteca do repositório (biblioteca/*.json). A primeira importação passa a guardar a biblioteca no armazenamento.</p>' : ''}
    <dl class="cards">
      <div class="kpi"><dt>Fontes</dt><dd>${d.fontes.length}</dd></div>
      <div class="kpi"><dt>Regras ativas</dt><dd>${porStatus.ativa || 0}</dd></div>
      <div class="kpi"><dt>Em teste</dt><dd>${porStatus['em teste'] || 0}</dd></div>
      <div class="kpi"><dt>Descartadas</dt><dd>${porStatus.descartada || 0}</dd></div>
    </dl>
    <div class="grid2">
      <div class="panel"><h2>Fontes por tipo</h2>${bars(porTipo)}</div>
      <div class="panel"><h2>Fontes por país</h2>${bars(porPais)}</div>
      <div class="panel"><h2>Linha do tempo</h2><ul class="ph-list">${timeline || '<li>Nenhuma fonte.</li>'}</ul></div>
    </div>

    <div class="panel"><h2>Fontes (${fontes.length})</h2>
      <div class="row" style="margin-bottom:10px">
        <label class="field">Tipo<select id="fTipo">${opt(d.esquema.tipos, state.tipo)}</select></label>
        <label class="field">País<select id="fPais">${opt(d.esquema.paises, state.pais)}</select></label>
        <label class="field">Situação<select id="fStatus">${opt(['estudando', 'estudada', 'descartada'], state.status)}</select></label>
        <label class="field">Buscar<input id="fQ" class="search" type="search" value="${esc(state.q)}" placeholder="Autor ou título…" /></label>
      </div>
      ${fontes.length ? `<div class="tbl-wrap" tabindex="0" role="region" aria-label="Tabela (role para os lados se precisar)"><table class="tbl"><thead><tr><th>Autor</th><th>Título</th><th>Tipo</th><th>País</th><th>Idioma</th><th>Estudo</th><th>Situação</th></tr></thead><tbody>${fontes.map((f) => `<tr><td>${esc(f.autor)}${f.exemplo ? ' <span class="pill">exemplo</span>' : ''}</td><td>${f.url ? `<a href="${esc(f.url)}" target="_blank" rel="noopener noreferrer">${esc(f.titulo)}</a>` : esc(f.titulo)}</td><td>${esc(f.tipo)}</td><td>${esc(f.pais)}</td><td>${esc(f.idioma)}</td><td>${esc(f.data_estudo)}</td><td>${esc(f.status)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Nenhuma fonte com esses filtros.</p>'}
    </div>

    <div class="panel"><h2>Regras (${regras.length})</h2>
      <div class="row" style="margin-bottom:10px">
        <label class="field">Situação<select id="rStatus">${opt(['ativa', 'em teste', 'descartada'], state.rstatus)}</select></label>
        <form id="minForm" class="row"><label class="field">Amostra mínima para promover<input name="min" type="number" min="5" max="1000" value="${min}" style="width:110px" /></label><button class="mini" ${dis()}>Salvar</button></form>
      </div>
      ${state.regraQ ? `<p class="small">Mostrando só a regra <code>${esc(state.regraQ)}</code> (link da Mesa). <button type="button" class="mini" id="limparRegraQ">Mostrar todas</button></p>` : ''}
      ${regras.length ? `<div class="tbl-wrap" tabindex="0" role="region" aria-label="Tabela (role para os lados se precisar)"><table class="tbl"><thead><tr><th>Regra</th><th>Categoria</th><th>Efeito</th><th class="num">Disparos</th><th class="num">Acertos</th><th class="num">Erros</th><th class="num">Taxa</th><th>Evolução</th><th>Situação</th><th>Ações</th></tr></thead><tbody>${regras.map((r) => rowRegra(r)).join('')}</tbody></table></div>` : '<p class="muted">Nenhuma regra com esse filtro.</p>'}
      <p class="muted small" style="margin-top:8px">Taxa = acertos ÷ (acertos + erros) dos cenários em que a regra disparou. Com menos de ${min} resultados a amostra é pequena e a taxa pode enganar. Promover para ativa exige a amostra mínima e é sempre decisão do admin.</p>
    </div>

    <section class="panel adm-sec" aria-labelledby="btTitle">
      <h2 id="btTitle">Backtest das regras</h2>
      <p class="muted small">Refaz a leitura do motor a cada vela do histórico e simula cada sinal: entrada no fechamento da vela, stop de 1 ATR, alvo de 2 ATR, até 30 velas. Regra de filtro acerta quando a operação que ela bloquearia daria prejuízo. Sem custos nem slippage.</p>
      <form id="btForm" class="row" style="gap:8px;flex-wrap:wrap;align-items:end">
        <label class="field">Ativo<select name="symbol" id="btSym"></select></label>
        <label class="field">Tempo gráfico<select name="tf" id="btTf"></select></label>
        <button class="mini ok" type="submit">Rodar backtest</button>
      </form>
      <div id="btOut" role="status" aria-live="polite"></div>
      <p class="warn small" style="margin-top:8px"><b>Resultado passado não garante resultado futuro.</b> Use o backtest para comparar regras entre si, não para esperar o mesmo resultado.</p>
    </section>

    <form id="impForm" class="panel adm-sec">
      <h2>Importar fontes e regras</h2>
      <p class="muted">Cole o JSON gerado a partir dos estudos (esquema versão ${d.esquema.versao}). Regras importadas entram sempre em teste. Mesmo id substitui o existente.</p>
      <label class="field">JSON<textarea name="json" spellcheck="false" placeholder='{"versao":1,"fontes":[…],"regras":[…]}'></textarea></label>
      <details><summary class="small">Campos que a condição pode usar</summary><p class="small muted" style="margin-top:6px">${Object.entries(
        d.esquema.campos,
      )
        .map(([k, v]) => `<code>${esc(k)}</code> (${esc(v.tipo)}${v.valores ? `: ${esc(v.valores.join(', '))}` : ''})`)
        .join(' · ')}. Operadores: ${d.esquema.operadores.join(', ')}.</p></details>
      <div class="row"><button type="button" id="impValidar" class="mini">Validar e pré-visualizar</button><button type="submit" id="impSalvar" class="mini ok" disabled ${dis()}>Salvar importação</button></div>
      <div id="impPrev" role="status"></div>
    </form>
  </section>`;

  // operações da Mesa em que a regra disparou, com desfecho e "Ver no gráfico" (vela exata)
  function opsHtml(r) {
    const ops = r.stats.operacoes || [];
    const pb = r.stats.porBot;
    const t = (g) => (g && g.acertos + g.erros ? `${PCT(g.acertos / (g.acertos + g.erros))} em ${g.acertos + g.erros}` : 'sem dados');
    if (!ops.length && !pb) return '';
    const link = (o) =>
      `/#/mesa?${new URLSearchParams({ ...(o.plataforma ? { p: o.plataforma } : {}), s: o.simbolo, ...(o.tf ? { tf: o.tf } : {}), ...(o.t ? { t: String(o.t) } : {}) })}`;
    return `<details class="ops"><summary class="mini">Operações (${ops.length})</summary>
      ${pb ? `<p class="small">Seguiu o bot: ${t(pb.seguiu)} · contrariou: ${t(pb.contrariou)}</p>` : ''}
      <ul class="small">${ops.map((o) => `<li><b>${esc(o.simbolo)}</b> ${esc(o.tf)} · ${o.lado === 'venda' ? 'venda' : 'compra'} · <span class="${o.resultado === 'acerto' ? 'ok-t' : 'erro-t'}">${o.resultado === 'acerto' ? 'acerto' : 'erro'}</span>${o.r != null ? ` (${String(o.r).replace('.', ',')} R)` : ''}${o.seguiuBot ? ` · ${o.seguiuBot === 'seguiu' ? 'seguiu o bot' : 'contrariou o bot'}` : ''} · <a href="${esc(link(o))}" target="_blank" rel="noopener">Ver no gráfico</a></li>`).join('')}</ul></details>`;
  }

  function rowRegra(r) {
    const s = r.stats;
    const pequena = s.amostra < min;
    const ef =
      r.efeito.tipo === 'confluencia'
        ? `${r.efeito.direcao === 'alta' ? '+' : '−'}${r.peso} para ${r.efeito.direcao}`
        : `filtra ${r.efeito.bloqueia}`;
    return `<tr data-id="${esc(r.id)}"><td><b>${esc(r.descricao)}</b><br><small class="muted">${esc(r.id)} · ${esc(fonteNome(r.fonte_id))}${r.minuto ? ` · min ${esc(r.minuto)}` : ''}${r.pagina ? ` · p. ${r.pagina}` : ''}</small>${r.exemplo ? ' <span class="pill">exemplo</span>' : ''}</td>
      <td>${esc(r.categoria)}</td><td>${esc(ef)}</td><td class="num">${s.disparos}</td><td class="num">${s.acertos}</td><td class="num">${s.erros}</td>
      <td class="num">${PCT(s.taxa)}${pequena ? `<br><small class="muted" title="Menos de ${min} resultados">amostra ${s.amostra}</small>` : ''}</td>
      <td>${sparkline(s.porDia)}</td>
      <td><span class="pill ${r.status === 'ativa' ? 'ok' : r.status === 'descartada' ? 'erro' : 'pendente'}">${esc(r.status)}</span></td>
      <td><div class="acts">${opsHtml(r)}${r.status !== 'ativa' ? `<button class="mini ok" data-st="ativa" ${pequena || ui.readOnly() ? 'disabled' : ''} title="${pequena ? `Precisa de ${min} resultados (tem ${s.amostra})` : 'Promover para ativa'}">Promover</button>` : `<button class="mini" data-st="em teste" ${dis()}>Voltar para teste</button>`}${r.status !== 'descartada' ? `<button class="mini danger" data-st="descartada" ${dis()}>Descartar</button>` : `<button class="mini" data-st="em teste" ${dis()}>Reabrir</button>`}</div></td></tr>`;
  }

  // backtest
  fetch('/api/config')
    .then((r) => r.json())
    .then((cfg) => {
      const sel = view.querySelector('#btSym');
      if (!sel) return;
      sel.innerHTML = cfg.plataformas
        .map(
          (p) =>
            `<optgroup label="${esc(p.nome)}">${p.ativos.map((a) => `<option value="${esc(a.symbol)}">${esc(a.symbol)}</option>`).join('')}</optgroup>`,
        )
        .join('');
      view.querySelector('#btTf').innerHTML = cfg.timeframes.map((t) => `<option ${t === 'H1' ? 'selected' : ''}>${t}</option>`).join('');
    })
    .catch(() => {});
  view.querySelector('#btForm').onsubmit = async (e) => {
    e.preventDefault();
    const out = view.querySelector('#btOut');
    const f = e.target;
    out.innerHTML = '<p class="muted">Rodando: o motor refaz a leitura vela a vela (alguns segundos)…</p>';
    try {
      const r = await call(`/api/admin/estudos/backtest?symbol=${encodeURIComponent(f.symbol.value)}&tf=${f.tf.value}`);
      const quando = (t) =>
        t ? new Date(t * 1000).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }) : '—';
      const nr = (x) => (x == null ? '—' : String(x).replace('.', ','));
      out.innerHTML = `${r.simulado ? `<p class="warn">Dados simulados (a fonte não respondeu${r.motivo ? `: ${esc(r.motivo)}` : ''}): este resultado não tem valor, serve só para conferir a ferramenta.</p>` : ''}
        <p class="small muted">${esc(r.symbol)} ${esc(r.tf)} · ${r.velas} velas · de ${quando(r.de)} a ${quando(r.ate)}</p>
        <div class="tbl-wrap" tabindex="0" role="region" aria-label="Tabela (role para os lados se precisar)"><table class="tbl"><thead><tr><th>Regra</th><th>Efeito</th><th class="num">Sinais</th><th class="num">Acerto</th><th class="num">Expectativa (R)</th><th class="num">Total (R)</th><th class="num">Rebaixamento máx. (R)</th></tr></thead><tbody>
        ${r.regras.map((x) => `<tr><td><b>${esc(x.descricao)}</b><br><small class="muted">${esc(x.id)} · ${esc(x.status)}</small></td><td class="small">${esc(x.efeito)}</td><td class="num">${x.sinais}${x.amostraPequena && x.sinais ? '<br><small class="muted">amostra pequena</small>' : ''}</td><td class="num">${PCT(x.taxa)}</td><td class="num ${x.expectativa > 0 ? 'ok-t' : x.expectativa < 0 ? 'erro-t' : ''}">${x.filtro ? `<span title="No filtro, a expectativa é da operação que ele bloquearia: negativa é bom">${nr(x.expectativa)}</span>` : nr(x.expectativa)}</td><td class="num">${nr(x.totalR)}</td><td class="num">${nr(x.rebaixamento)}</td></tr>`).join('')}
        </tbody></table></div>
        <p class="small muted">${esc(r.aviso)} Expectativa = R médio por sinal. Rebaixamento = maior queda da soma de R. No filtro, R negativo na operação bloqueada significa que o filtro ajudou.</p>`;
    } catch (err) {
      out.innerHTML = `<p class="warn">O backtest não rodou: ${esc(err.message)}</p>`;
    }
  };

  // filtros
  const rerender = () => renderEstudos(view, ui);
  view.querySelector('#limparRegraQ')?.addEventListener('click', () => {
    state.regraQ = '';
    rerender();
  });
  for (const [id, k] of [
    ['fTipo', 'tipo'],
    ['fPais', 'pais'],
    ['fStatus', 'status'],
    ['rStatus', 'rstatus'],
  ])
    view.querySelector(`#${id}`).onchange = (e) => ((state[k] = e.target.value), rerender());
  let t;
  view.querySelector('#fQ').oninput = (e) => {
    clearTimeout(t);
    t = setTimeout(() => {
      state.q = e.target.value;
      rerender().then(() => view.querySelector('#fQ')?.focus());
    }, 300);
  };
  view.querySelector('#minForm').onsubmit = async (e) => {
    e.preventDefault();
    await call('/api/admin/estudos/config', { method: 'POST', body: { amostraMinima: +e.target.min.value } });
    toast('Amostra mínima salva.');
    rerender();
  };
  view.querySelectorAll('[data-st]').forEach(
    (b) =>
      (b.onclick = async () => {
        const id = b.closest('tr').dataset.id;
        if (
          b.dataset.st === 'ativa' &&
          !confirm('Promover esta regra para ativa? Ela passa a mudar a força do sinal dos cenários para todos.')
        )
          return;
        await call(`/api/admin/estudos/regra/${id}/status`, { method: 'POST', body: { status: b.dataset.st } });
        toast('Situação da regra alterada.');
        rerender();
      }),
  );

  // importador
  const f = view.querySelector('#impForm');
  const prev = view.querySelector('#impPrev');
  f.json.oninput = () => (view.querySelector('#impSalvar').disabled = true);
  view.querySelector('#impValidar').onclick = async () => {
    const r = await call('/api/admin/estudos/validar', { method: 'POST', body: { pacote: f.json.value } });
    const lista = (t, xs) => (xs.length ? `<p><b>${t}:</b> ${xs.map(esc).join(', ')}</p>` : '');
    prev.innerHTML = `<div class="${r.ok ? 'panel' : 'warn-box'}" style="margin-top:8px">
      <p><b>${r.ok ? 'Tudo certo.' : `${r.erros.length} problema(s) encontrado(s).`}</b> Depois de salvar: ${r.totais.fontes} fontes e ${r.totais.regras} regras.</p>
      ${lista('Fontes novas', r.previa.fontes.novas)}${lista('Fontes atualizadas', r.previa.fontes.atualizadas)}${lista('Regras novas', r.previa.regras.novas)}${lista('Regras atualizadas', r.previa.regras.atualizadas)}
      ${
        r.erros.length
          ? `<ul class="ph-list">${r.erros
              .slice(0, 30)
              .map((e) => `<li><b>${esc(e.item)}:</b> ${e.erros.map(esc).join('; ')}</li>`)
              .join('')}</ul>`
          : ''
      }
    </div>`;
    view.querySelector('#impSalvar').disabled = !r.ok || ui.readOnly();
  };
  f.onsubmit = async (e) => {
    e.preventDefault();
    await call('/api/admin/estudos/importar', { method: 'POST', body: { pacote: f.json.value } });
    toast('Importação salva. As regras novas entram em teste.');
    rerender();
  };
}

// taxa de acerto acumulada por dia (SVG simples, sem biblioteca)
function sparkline(porDia = {}) {
  const dias = Object.keys(porDia).sort();
  if (dias.length < 2) return '<small class="muted">sem dados</small>';
  let a = 0;
  let n = 0;
  const pts = dias.map((d) => {
    a += porDia[d].acertos;
    n += porDia[d].acertos + porDia[d].erros;
    return n ? a / n : 0;
  });
  const w = 90;
  const h = 26;
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${((i / (pts.length - 1)) * w).toFixed(1)},${(h - p * h).toFixed(1)}`).join('');
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Taxa acumulada de ${(pts[0] * 100).toFixed(0)}% para ${(pts.at(-1) * 100).toFixed(0)}%"><line x1="0" x2="${w}" y1="${h / 2}" y2="${h / 2}" stroke="#24505b" stroke-dasharray="2 3"/><path d="${path}" fill="none" stroke="#38bfd1" stroke-width="1.6"/></svg>`;
}
