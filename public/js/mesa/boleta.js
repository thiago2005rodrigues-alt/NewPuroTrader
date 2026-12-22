// Boleta ligada ao gráfico. Ordem: preencher (ou arrastar as linhas) → prévia → confirmação → envio para a conta em uso.
import { forcaSinal, fmtNum, rrTexto, contextoBot, SEGUIU_TXT } from '../comum/explica.js';
import { $, esc, LADO } from '../comum/util.js';
import { mesa, raw, app, precoAgora, dec, contaEmUso, modReplay, contaDemo } from './estado.js';
import { abrirGaveta, renderGaveta } from './gaveta.js';

// ---------- boleta ----------
export function setupBoleta() {
  const f = $('boletaForm');
  f.querySelectorAll('[data-blado]').forEach((b) => (b.onclick = () => setLado(b.dataset.blado)));
  f.tipo.onchange = () => {
    mesa.tipo = f.tipo.value;
    $('bPrecoWrap').hidden = mesa.tipo === 'mercado';
    if (mesa.tipo !== 'mercado' && !(Number(f.preco.value) > 0)) f.preco.value = raw(mesa.boleta.entrada);
    lerForm();
  };
  f.addEventListener('input', (e) => {
    if (e.target.name === 'tipo') return;
    lerForm();
  });
  $('usarCenario').onclick = usarCenario;
  $('boletaParecer').onclick = pedirParecer;
  $('btnComprar').onclick = () => pedirConfirmacao('compra');
  $('btnVender').onclick = () => pedirConfirmacao('venda');
  $('dockComprar').onclick = () => pedirConfirmacao('compra');
  $('dockVender').onclick = () => pedirConfirmacao('venda');
  $('confOk').onclick = enviar;
  $('confCancel').onclick = cancelarConfirmacao;
  $('contaSwitch').onclick = () => {
    app.setModule('conta', !app.moduleOn('conta'));
    renderPrevia();
  };
}

export function resetBoleta() {
  const a = app.state.snap?.analysis;
  const px = precoAgora();
  if (px == null || !a?.pronto) {
    mesa.boleta = { entrada: null, stop: null, alvo: null };
    return preencher();
  }
  const d = mesa.lado === 'compra' ? 1 : -1;
  const atr = a.atr || px * 0.002;
  mesa.boleta = { entrada: px, stop: Number((px - d * atr).toFixed(dec())), alvo: Number((px + d * atr * 2).toFixed(dec())) };
  preencher();
}

function preencher() {
  const f = $('boletaForm');
  if (!f) return;
  f.stop.value = raw(mesa.boleta?.stop);
  f.alvo.value = raw(mesa.boleta?.alvo);
  if (mesa.tipo !== 'mercado') f.preco.value = raw(mesa.boleta?.entrada);
  f.querySelectorAll('[data-blado]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.blado === mesa.lado)));
  renderPrevia();
}

function lerForm() {
  const f = $('boletaForm');
  const n = (v) => (v === '' ? null : Number(v));
  mesa.boleta = { entrada: mesa.tipo === 'mercado' ? precoAgora() : n(f.preco.value), stop: n(f.stop.value), alvo: n(f.alvo.value) };
  mesa.parecer = null;
  mesa.desenhar = true;
  $('boletaParecerOut').innerHTML = '';
  app.chart.setPlano(planoBoleta());
  renderPrevia();
}

// as linhas da boleta só aparecem no gráfico depois que o usuário mexe nela (não poluem a leitura)
export function planoBoleta() {
  if (!mesa.desenhar || !mesa.boleta || mesa.boleta.entrada == null) return null;
  return {
    lado: mesa.lado,
    entrada: mesa.tipo === 'mercado' ? precoAgora() : mesa.boleta.entrada,
    stop: mesa.boleta.stop,
    alvo: mesa.boleta.alvo,
  };
}

// linha arrastada no gráfico → boleta
export function daLinha(p, { fim } = {}) {
  if (!p) return;
  if (p.entrada != null && mesa.tipo === 'mercado' && Math.abs(p.entrada - (precoAgora() ?? p.entrada)) > 0) {
    // arrastar a linha de entrada transforma em ordem limite ou stop
    const px = precoAgora();
    const d = mesa.lado === 'compra' ? 1 : -1;
    mesa.tipo = (p.entrada - px) * d < 0 ? 'limite' : 'stop';
    $('boletaForm').tipo.value = mesa.tipo;
    $('bPrecoWrap').hidden = false;
  }
  mesa.boleta = { entrada: p.entrada, stop: p.stop, alvo: p.alvo };
  mesa.desenhar = true;
  if (fim) mesa.parecer = null;
  preencher();
}

function setLado(lado) {
  if (lado === mesa.lado) return;
  const e = mesa.boleta?.entrada ?? precoAgora();
  if (mesa.boleta && e != null) {
    const esp = (v) => (v == null ? null : Number((2 * e - v).toFixed(dec())));
    mesa.boleta = { entrada: mesa.boleta.entrada, stop: esp(mesa.boleta.stop), alvo: esp(mesa.boleta.alvo) };
  }
  mesa.lado = lado;
  mesa.parecer = null;
  mesa.desenhar = true;
  app.chart.setPlano(planoBoleta());
  preencher();
}

function usarCenario() {
  const fav = app.state.snap?.analysis?.cenarios?.find((c) => c.favorecido && c.entrada != null && !c.bloqueado);
  if (!fav) return app.toast('O bot não tem cenário favorecido com entrada agora.', 'info');
  mesa.lado = fav.lado;
  const px = precoAgora();
  const d = fav.lado === 'compra' ? 1 : -1;
  // entrada já passou a favor: a mercado; senão ordem limite (reteste) ou stop (rompimento) no preço do cenário
  mesa.tipo = (px - fav.entrada) * d <= 0 ? 'mercado' : fav.tipo === 'rompimento' ? 'stop' : 'limite';
  if (fav.tipo === 'rompimento' && (px - fav.entrada) * d < 0) mesa.tipo = 'stop';
  $('boletaForm').tipo.value = mesa.tipo;
  $('bPrecoWrap').hidden = mesa.tipo === 'mercado';
  mesa.boleta = { entrada: mesa.tipo === 'mercado' ? px : fav.entrada, stop: fav.stop, alvo: fav.alvo };
  mesa.parecer = null;
  mesa.desenhar = true;
  preencher();
  app.chart.setPlano(planoBoleta());
  app.toast(`Boleta com o cenário do bot: ${fav.titulo.toLowerCase()}.`, 'info');
}

async function pedirParecer() {
  const p = planoBoleta();
  const out = $('boletaParecerOut');
  if (!p || p.stop == null || p.alvo == null) {
    out.innerHTML = '<p class="warn small">Preencha stop e alvo para pedir o parecer.</p>';
    return;
  }
  out.innerHTML = '<div class="skel skel-line"></div><span class="sr-only">Pedindo o parecer…</span>';
  const r = await app
    .api('/api/parecer', { method: 'POST', body: { symbol: app.state.symbol, tf: app.state.tf, ...p } })
    .catch((e) => ({ ok: false, data: { erro: e.message } }));
  if (!r.ok) {
    out.innerHTML = `<p class="warn small">${esc(r.data?.erro || 'O parecer não veio.')}</p>`;
    return;
  }
  mesa.parecer = r.data.veredito;
  contaEmUso().registrarParecer?.(r.data);
  const ko = r.data.motivos.filter((m) => !m.ok).slice(0, 3);
  out.innerHTML = `<p class="verdict-line"><span class="verdict-tag" data-v="${esc(r.data.veredito)}">${esc(r.data.veredito)}</span><span class="small muted">${r.data.favor} a favor, ${r.data.contra} contra</span></p>${ko.length ? `<ul class="motivos">${ko.map((m) => `<li class="ko"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg><span><span class="sr-only">Contra:</span> ${esc(m.texto)}</span></li>`).join('')}</ul>` : ''}<p class="muted small">Avaliação das regras do motor, não é recomendação.</p>`;
  app.refreshInfo();
}

export function renderPrevia() {
  if (!app || !contaEmUso() || !$('boletaPrevia')) return;
  const f = $('boletaForm');
  const conta = app.moduleOn('conta');
  $('contaSwitch').setAttribute('aria-pressed', String(conta));
  $('contaSwitch').querySelector('.sw-label').textContent = conta ? 'Demo ligada' : 'Demo desligada';
  const pv = mesa.boleta
    ? contaEmUso().previaOrdem({
        lado: mesa.lado,
        tipo: mesa.tipo,
        preco: mesa.boleta.entrada,
        stop: mesa.boleta.stop,
        alvo: mesa.boleta.alvo,
        riscoPct: Number(f.riscoPct.value) || 1,
      })
    : { erro: 'Carregando…' };
  mesa.previa = pv;
  const a = app.state.snap?.analysis;
  const forca = a?.pronto ? forcaSinal(a.confluencia.score) : null;
  $('boletaPrevia').innerHTML = pv.erro
    ? `<p class="warn small">${esc(pv.erro)}</p>`
    : `<dl class="pv">
        <div><dt>Quantidade</dt><dd class="num">${esc(pv.lotesTxt)} <small>${esc(pv.unidade)}</small></dd></div>
        <div><dt>Risco (1 R)</dt><dd class="num down">${esc(pv.riscoTxt)}</dd></div>
        <div><dt>Ganho no alvo</dt><dd class="num up">${pv.ganhoTxt ? `${esc(pv.ganhoTxt)} <small>${fmtNum(pv.rr, 2)} R</small>` : '—'}</dd></div>
        <div><dt>Força do sinal</dt><dd>${forca ? `<span class="forca" data-n="${forca.nivel}">${forca.nivel}</span>` : '—'}</dd></div>
      </dl>${pv.rr != null && pv.rr < 1.5 ? `<p class="small muted">${esc(rrTexto(pv.rr, pv.moeda).replace(/^p/, 'P'))}: alvo curto.</p>` : ''}${(!modReplay?.ativo() && contaDemo.avisosDisciplina ? contaDemo.avisosDisciplina(Number(f.riscoPct.value) || 1) : []).map((a) => `<p class="warn small meta-aviso">${esc(a)}</p>`).join('')}`;
  const pode = !pv.erro && (modReplay?.ativo() ? !app.state.snap?.status?.simulado : conta && !app.state.snap?.status?.simulado);
  for (const id of ['btnComprar', 'btnVender', 'dockComprar', 'dockVender']) $(id).setAttribute('aria-disabled', String(!pode));
  $('dockInfo').textContent = pv.erro ? (conta ? pv.erro : 'Ligue a conta demo') : `${pv.lotesTxt} ${pv.unidade} · risco ${pv.riscoTxt}`;
}

export function pedirConfirmacao(lado) {
  if (lado !== mesa.lado) setLado(lado);
  renderPrevia();
  const pv = mesa.previa;
  if (!app.moduleOn('conta') && !modReplay?.ativo()) return app.toast('Ligue a conta demo na boleta para operar.', 'info');
  if (app.state.snap?.status?.simulado) return app.toast('Dados simulados: a conta demo só opera com cotação real.', 'down');
  if (!pv || pv.erro) return app.toast(pv?.erro || 'Boleta incompleta.', 'down');
  if (mesa.cfg.confirmar === false) return enviar();
  const bot = contextoBot(app.state.snap.analysis, mesa.lado);
  $('confTexto').textContent =
    `${LADO[mesa.lado]} ${pv.lotesTxt} ${pv.unidade} de ${app.state.symbol} ${mesa.tipo === 'mercado' ? 'a mercado' : `${mesa.tipo} em ${app.fmtPrice(app.state.symbol, mesa.boleta.entrada)}`}, stop ${app.fmtPrice(app.state.symbol, mesa.boleta.stop)}${mesa.boleta.alvo ? `, alvo ${app.fmtPrice(app.state.symbol, mesa.boleta.alvo)}` : ''}. Risco ${pv.riscoTxt}. ${bot.seguiu === 'seguiu' ? 'A favor do bot.' : bot.seguiu === 'contrariou' ? 'Contra o bot.' : 'Bot sem sinal.'}`;
  $('boletaConf').hidden = false;
  $('boletaConf').dataset.lado = mesa.lado;
  mesa.confirmando = true;
  $('confOk').focus();
}

export function cancelarConfirmacao() {
  $('boletaConf').hidden = true;
  mesa.confirmando = false;
}

function enviar() {
  cancelarConfirmacao();
  try {
    const { bot } = contaEmUso().enviarOrdem({
      lado: mesa.lado,
      tipo: mesa.tipo,
      preco: mesa.boleta.entrada,
      stop: mesa.boleta.stop,
      alvo: mesa.boleta.alvo,
      riscoPct: Number($('boletaForm').riscoPct.value) || 1,
      parecer: mesa.parecer,
    });
    app.toast(
      `${mesa.tipo === 'mercado' ? 'Posição aberta' : 'Ordem criada'} na conta demo · ${SEGUIU_TXT[bot.seguiu].toLowerCase()}.`,
      'up',
    );
    // a gaveta mostra o que acabou de ser criado (antes de a boleta voltar para "a mercado")
    mesa.aba = mesa.tipo === 'mercado' ? 'posicoes' : 'ordens';
    // a posição passa a ser desenhada pela conta demo; a boleta volta ao estado inicial
    mesa.desenhar = false;
    mesa.tipo = 'mercado';
    $('boletaForm').tipo.value = 'mercado';
    $('bPrecoWrap').hidden = true;
    resetBoleta();
    app.chart.setPlano(null);
    abrirGaveta(true);
    renderGaveta();
  } catch (e) {
    app.toast(e.message, 'down');
  }
}

/** Preenche a boleta com uma ordem no preço clicado no gráfico; stop e alvo saem do ATR. Quem envia é você. */
export function operarNoPreco(lado, preco) {
  const px = precoAgora();
  if (px == null) return app.toast('Espere o gráfico carregar.', 'info');
  const d = lado === 'compra' ? 1 : -1;
  const atr = app.state.snap.analysis?.atr || px * 0.002;
  mesa.lado = lado;
  mesa.tipo = (preco - px) * d < 0 ? 'limite' : 'stop';
  $('boletaForm').tipo.value = mesa.tipo;
  $('bPrecoWrap').hidden = false;
  mesa.boleta = { entrada: preco, stop: Number((preco - d * atr).toFixed(dec())), alvo: Number((preco + d * atr * 2).toFixed(dec())) };
  mesa.parecer = null;
  mesa.desenhar = true;
  preencher();
  app.chart.setPlano(planoBoleta());
  app.toast(`Boleta pronta: ${lado} em ${app.fmtPrice(app.state.symbol, preco)}. Confira e envie.`, 'info');
}

export const comprar = () => pedirConfirmacao('compra');
export const vender = () => pedirConfirmacao('venda');
