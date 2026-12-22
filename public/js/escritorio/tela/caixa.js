// Caixa do Head: aprovar ou rejeitar ideias, falas e sugestões.
import { api } from '../../comum/api.js';
import { esc, $ } from '../../comum/util.js';
import { AUTONOMIAS } from '../equipe.js';
import { hhmm, estado, ideiasDoAndar, alertasPendentes, fmtMoeda, moedaDe, ativo, membro } from '../estado.js';
import { salvar } from '../guardar.js';
import { logEq } from '../motor.js';
import { render } from './index.js';
import { renderRadar } from './radar.js';
import { pct, fmtPx, toast } from './util.js';
import { executarIdeia } from '../turno.js';

function chipsEstudo(a) {
  const r = a.direcao && a.estudo?.[a.direcao];
  if (!r) return `<span class="chip">${esc(a.motivoEstudo || 'Sem histórico desta pessoa para este ativo ainda.')}</span>`;
  return ['d1', 'd7', 'd30']
    .map((k) =>
      r[k]
        ? `<span class="chip ${r[k].media >= 0 ? 'up' : 'down'}">${k === 'd1' ? '1 dia' : k === 'd7' ? '7 dias' : '30 dias'}: ${pct(r[k].media)} · subiu ${r[k].subiu}, caiu ${r[k].caiu}</span>`
        : '',
    )
    .join('');
}

export function cardFala(a, comBotoes = true) {
  const dec = a.decisao;
  return `<article class="esc-card ${a.direcao === 'alta' ? 'compra' : a.direcao === 'baixa' ? 'venda' : ''}">
    <div class="topo"><b>${esc(a.nome)} · ${esc(a.symbol)}</b><small>${esc(a.cargo)} · ${hhmm(a.t)}</small></div>
    <p>${a.url ? `<a href="${esc(a.url)}" target="_blank" rel="noopener noreferrer">${esc(a.titulo)}</a>` : esc(a.titulo)}${a.fonte ? ` <span class="muted">(${esc(a.fonte)})</span>` : ''}</p>
    <div class="chips"><span class="chip ${a.direcao === 'alta' ? 'up' : a.direcao === 'baixa' ? 'down' : ''}">Fala pesa para ${esc(a.direcao || 'nenhum lado claro')}</span><span class="chip">impacto ${a.impacto}</span>${chipsEstudo(a)}</div>
    <p>${esc(a.texto)}</p>
    ${dec ? `<p class="decidido ${dec.decisao === 'aprovado' ? 'up' : 'down'}">${dec.decisao === 'aprovado' ? 'Aprovada' : 'Não aprovada'} por ${esc(dec.por)} às ${hhmm(dec.em)}.</p>` : comBotoes ? `<div class="acoes"><button class="btn aprovar" type="button" data-fala="${esc(a.id)}" data-ok="1">Aprovar</button><button class="btn btn-ghost reprovar" type="button" data-fala="${esc(a.id)}" data-ok="0">Não aprovar</button></div>` : ''}
  </article>`;
}

export function renderCaixa() {
  document.querySelectorAll('input[name="autonomia"]').forEach((r) => (r.checked = r.value === estado.autonomia));
  $('autonomiaTexto').textContent = AUTONOMIAS[estado.autonomia];
  const pend = ideiasDoAndar().filter((i) => i.status === 'pendente');
  $('caixaIdeias').innerHTML =
    pend
      .map((i) => {
        const t = (estado.andares[estado.plat] || []).find((x) => x.id === i.traderId);
        return `<article class="esc-card ${i.lado}">
      <div class="topo"><b>${i.lado === 'compra' ? 'Compra' : 'Venda'} ${esc(i.symbol)} ${esc(i.tf)}</b><small>para ${esc(t?.nome || 'trader')} · ${hhmm(i.t)}</small></div>
      <div class="niveis"><span>Entrada <b>${fmtPx(i.symbol, i.entrada)}</b></span><span>Stop <b>${fmtPx(i.symbol, i.stop)}</b></span><span>Alvo <b>${fmtPx(i.symbol, i.alvo)}</b></span><span>Alvo/risco <b>${String(i.rr).replace('.', ',')}×</b></span><span>Força <b>${i.forca}</b></span><span>Risco <b>${String(i.riscoPct).replace('.', ',')}%</b></span></div>
      <ul>${[...i.tese, ...i.pareceres].map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      <div class="acoes"><button class="btn aprovar" type="button" data-ideia="${esc(i.id)}" data-ok="1">Aprovar e executar na demo</button><button class="btn btn-ghost reprovar" type="button" data-ideia="${esc(i.id)}" data-ok="0">Não aprovar</button></div>
    </article>`;
      })
      .join('') || '<p class="esc-vazio">Nenhuma ideia esperando você agora.</p>';
  $('caixaFalas').innerHTML =
    alertasPendentes()
      .map((a) => cardFala(a))
      .join('') || '<p class="esc-vazio">Nenhuma fala nova de personalidade nos ativos deste andar.</p>';
  const sug = (estado.sugestoes[estado.plat] || []).filter((x) => !x.decidida);
  $('caixaSugestoes').innerHTML =
    sug
      .map(
        (x) =>
          `<article class="esc-card"><p>${esc(x.texto)}</p><div class="acoes"><button class="btn aprovar" type="button" data-sug="${esc(x.id)}" data-ok="1">Aplicar</button><button class="btn btn-ghost" type="button" data-sug="${esc(x.id)}" data-ok="0">Ignorar</button></div></article>`,
      )
      .join('') || '<p class="esc-vazio">O Quant ainda não tem sugestão (ele precisa de 10 operações por trader).</p>';
  const st = {
    executada: 'executada',
    fechada: 'fechada',
    vetada: 'vetada pelo risco',
    bloqueada: 'bloqueada',
    reprovada: 'não aprovada por você',
    expirada: 'expirou',
    recusada: 'recusada',
  };
  $('caixaHist').innerHTML =
    ideiasDoAndar()
      .filter((i) => i.status !== 'pendente')
      .slice(-12)
      .reverse()
      .map(
        (i) =>
          `<li><time>${hhmm(i.t)}</time>${i.lado} ${esc(i.symbol)}: ${st[i.status] || i.status}${i.resultado != null ? ` (${fmtMoeda(i.resultado, moedaDe(), true)})` : ''}${i.motivoFinal ? `. ${esc(i.motivoFinal)}` : ''}</li>`,
      )
      .join('') || '<li>Nenhuma decisão ainda.</li>';
}

export async function decidirIdeia(id, ok) {
  const i = ideiasDoAndar().find((x) => x.id === id && x.status === 'pendente');
  if (!i) return;
  const now = Date.now();
  if (estado.modo24h) {
    // o turno 24 h executa: aqui só registramos a decisão
    const r = await api('/api/escritorio/head', { method: 'POST', body: { plat: estado.plat, ideia: id, ok } });
    if (!r.ok) return toast(r.data.erro || 'Não foi possível enviar a decisão.');
    i.status = 'enviada';
    i.motivoFinal = `${ok ? 'Aprovada' : 'Não aprovada'} por você; o turno 24 h aplica em até 5 min.`;
    toast(i.motivoFinal);
    render();
    return renderCaixa();
  }
  if (ok) {
    const t = (estado.andares[estado.plat] || []).find((x) => x.id === i.traderId);
    const snap = estado.snaps.get(`${i.symbol}|${i.tf}`)?.snap;
    if (!t || !snap) return toast('Sem cotação deste ativo agora. Tente de novo em instantes.');
    i.pareceres.push('Head: aprovado.');
    executarIdeia(i, t, snap.candles.at(-1).c, now, ativo(i.symbol)?.contrato);
    toast(i.status === 'executada' ? `Aprovada: ${i.lado} ${i.symbol} executada na demo.` : `Não deu para executar: ${i.motivoFinal}`);
  } else {
    i.status = 'reprovada';
    i.motivoFinal = 'O Head não aprovou.';
    (estado.sombras[estado.plat] = estado.sombras[estado.plat] || []).push({ ...i, vetadoPor: 'head' });
  }
  salvar();
  render();
  renderCaixa();
}

export async function decidirFala(id, ok) {
  const a = Object.values(estado.radar)
    .flatMap((r) => r.alertas || [])
    .find((x) => x.id === id);
  if (!a) return;
  const r = await api('/api/personalidades/decisao', {
    method: 'POST',
    body: {
      id,
      decisao: ok ? 'aprovado' : 'rejeitado',
      alerta: { pessoa: a.pessoa, symbol: a.symbol, titulo: a.titulo, direcao: a.direcao, t: a.t },
    },
  });
  if (!r.ok) return toast(r.data.erro || 'Não foi possível registrar a decisão.');
  a.decisao = r.data.decisao;
  const vip = membro('personalidades');
  if (vip)
    logEq(
      vip,
      Date.now(),
      `Head ${ok ? 'aprovou' : 'não aprovou'} a fala de ${a.nome} em ${a.symbol}.${ok ? ' Ela entra nas próximas ideias e na memória.' : ''}`,
    );
  toast(ok ? `Fala de ${a.nome} aprovada: o comitê passa a considerar.` : `Fala de ${a.nome} ignorada.`);
  render();
  if (!$('caixa').hidden) renderCaixa();
  if (!$('radar').hidden) renderRadar();
}

export async function decidirSugestao(id, ok) {
  const x = (estado.sugestoes[estado.plat] || []).find((y) => y.id === id);
  if (!x) return;
  if (estado.modo24h) {
    const r = await api('/api/escritorio/head', { method: 'POST', body: { tipo: 'sugestao', plat: estado.plat, ideia: id, ok } });
    if (!r.ok) return toast(r.data.erro || 'Não foi possível enviar.');
    x.decidida = ok ? 'aplicada' : 'ignorada';
    toast('Enviado ao turno 24 h (aplica em até 5 min).');
    return renderCaixa();
  }
  x.decidida = ok ? 'aplicada' : 'ignorada';
  const t = (estado.andares[estado.plat] || []).find((a) => a.id === x.agente);
  if (ok && t) {
    t.cfg[x.campo] = x.valor;
    toast(`Aplicado em ${t.nome}.`);
  }
  salvar();
  renderCaixa();
  render();
}
