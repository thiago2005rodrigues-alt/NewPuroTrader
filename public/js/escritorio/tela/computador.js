// O computador de um funcionário: o gráfico que ele está olhando, o que está pensando agora e o histórico
// de operações com o porquê de cada uma (análise, debate, risco e como terminou).
import { $, esc, LADO, quando } from '../../comum/util.js';
import { openResult } from '../../conta/demo.js';
import { CandleChart } from '../../grafico/velas.js';
import { statsAgente, BANCADAS } from '../agentes.js';
import { descansando, FUNCOES, minutosDescanso } from '../equipe.js';
import { equipeDoAndar, estado, fmtMoeda, hhmm, ideiasDoAndar, opts, tradersDoAndar } from '../estado.js';
import { buscarSnap } from '../motor.js';
import { licoesHtml } from './estudo.js';
import { fmtPx, setHtml } from './util.js';

let grafico = null;
let aba = 'operacoes';
let noGrafico = null; // operação escolhida em "Ver no gráfico"
const abertas = new Set(); // operações com o porquê aberto na tela

const dono = () => [...tradersDoAndar(), ...equipeDoAndar()].find((x) => x.id === estado.computador);
const chaveSnap = (a) => `${a.symbol}|${a.tf}`;
const virg = (n) => String(n).replace('.', ',');

// ---------- o porquê ----------
const lista = (itens) => `<ul>${itens.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;

function porqueHtml(p, lado) {
  if (!p) return '';
  const [favor, contra] = lado === 'compra' ? [p.altista, p.baixista] : [p.baixista, p.altista];
  const debate = favor && contra;
  return `<h4>Por que ${lado === 'compra' ? 'comprou' : 'vendeu'}</h4>${lista(p.tese)}
    ${
      debate
        ? `<h4>O debate da equipe</h4><div class="pc-debate"><div><b class="up">A favor ${favor.conviccao}%</b>${lista(favor.args.length ? favor.args : ['sem argumento forte'])}</div><div><b class="down">Contra ${contra.conviccao}%</b>${lista(contra.args.length ? contra.args : ['ninguém achou motivo contra'])}</div></div>`
        : ''
    }
    ${p.pareceres.length ? `<h4>Quem conferiu</h4>${lista(p.pareceres)}` : ''}`;
}

// operação antiga, de antes de o porquê ser guardado junto: procura a ideia na lista do comitê
const porqueDe = (op) => {
  if (op.projecao?.porque) return op.projecao.porque;
  const i = ideiasDoAndar().find((x) => x.id === op.projecao?.ideia);
  return i && { tese: i.tese, pareceres: i.pareceres || [] };
};

function cartaoOperacao(op, moeda, situacao) {
  const px = (v) => fmtPx(op.symbol, v);
  const p = porqueDe(op);
  const ordem = situacao === 'ordem';
  const id = op.id;
  let resultado = 'esperando o preço';
  let cls = '';
  if (situacao === 'fechada') {
    resultado = fmtMoeda(op.resultado, moeda, true);
    cls = op.resultado >= 0 ? 'up' : 'down';
  } else if (!ordem) {
    const v = estado.snaps.get(`${op.symbol}|${op.tf}`)?.snap.candles.at(-1)?.c;
    const r = v != null ? openResult(op, v) : null;
    resultado = r ? fmtMoeda(r.total, moeda, true) : 'aberta';
    cls = r ? (r.total >= 0 ? 'up' : 'down') : '';
  }
  const fim =
    situacao === 'fechada'
      ? `<h4>Como terminou</h4><p>${esc(op.desfecho.replace(/^./, (c) => c.toUpperCase()))} em ${quando(op.fechada)}${op.r != null ? `, ${virg(op.r)} vez${Math.abs(op.r) === 1 ? '' : 'es'} o risco` : ''}.${op.projecao?.licao ? ` O que aprendeu: ${esc(op.projecao.licao)}` : ''}</p>`
      : '';
  return `<li><details data-op="${esc(id)}" ${abertas.has(id) ? 'open' : ''}><summary>
      <span class="pc-lado ${op.lado}">${LADO[op.lado]}</span><b translate="no">${esc(op.symbol)}</b>
      <span class="pc-res num ${cls}">${esc(resultado)}</span>
      <span class="pc-sub">${situacao === 'fechada' ? `${quando(op.aberta)} · ${esc(op.desfecho)}` : ordem ? `ordem em ${px(op.preco)}` : `aberta desde ${quando(op.aberta)}`} · ${esc(p?.titulo || op.projecao?.cenario || '')}</span></summary>
    <div class="pc-porque">
      <p class="pc-niveis num"><span>Entrada <b>${px(op.entrada ?? op.preco)}</b></span><span>Stop <b>${px(op.stopInicial ?? op.stop)}</b></span><span>Alvo <b>${px(op.alvo)}</b></span></p>
      ${porqueHtml(p, op.lado) || `<p class="muted">Desta operação ficou guardado só o cenário: ${esc(op.projecao?.cenario || 'operação manual')}. O texto completo fica nas 30 mais recentes.</p>`}
      ${fim}
      ${ordem ? '' : `<button type="button" class="chip-btn" data-ver="${esc(id)}">Ver no gráfico</button>`}
    </div></details></li>`;
}

// ---------- as três abas ----------
function operacoes(a) {
  const c = a.conta;
  const itens = [
    ...c.posicoes.map((p) => cartaoOperacao(p, c.moeda, 'aberta')),
    ...c.ordens.map((o) => cartaoOperacao(o, c.moeda, 'ordem')),
    ...[...c.historico]
      .reverse()
      .slice(0, 40)
      .map((h) => cartaoOperacao(h, c.moeda, 'fechada')),
  ];
  return itens.length
    ? `<ol class="pc-lista">${itens.join('')}</ol>`
    : `<p class="pc-vazio"><b>${esc(a.nome)} ainda não operou.</b> A cada vela de ${esc(a.tf)} fechada, ${esc(a.nome)} lê o gráfico e decide se compra, vende ou espera. A primeira operação aparece aqui com o motivo.</p>`;
}

const SITUACAO = { vetada: 'Risco vetou', bloqueada: 'Compliance bloqueou', descartada: 'Perdeu o debate', reprovada: 'Você reprovou', expirada: 'Expirou', recusada: 'Conta recusou', pendente: 'Esperando você' }; // prettier-ignore
const FORA = Object.keys(SITUACAO);

function cartaoIdeia(i) {
  return `<li><details data-op="${esc(i.id)}" ${abertas.has(i.id) ? 'open' : ''}><summary><span class="pc-lado ${i.lado}">${LADO[i.lado]}</span><b translate="no">${esc(i.symbol)}</b><span class="pc-res">${esc(SITUACAO[i.status] || (i.status === 'fechada' ? 'Fechada' : 'Executada'))}</span><span class="pc-sub">${hhmm(i.t)} · ${esc(i.titulo)}</span></summary>
    <div class="pc-porque">${i.motivoFinal ? `<h4>Motivo</h4><p>${esc(i.motivoFinal)}</p>` : ''}<h4>O que foi analisado</h4>${lista(i.tese)}</div></details></li>`;
}

function deFora(a) {
  const l = ideiasDoAndar().filter((i) => i.traderId === a.id && FORA.includes(i.status));
  return l.length
    ? `<ol class="pc-lista">${[...l].reverse().slice(0, 25).map(cartaoIdeia).join('')}</ol>`
    : '<p class="pc-vazio">Nenhuma ideia barrada até agora. Quando o risco, o compliance ou o debate derrubam uma entrada, o motivo aparece aqui.</p>';
}

const registro = (l, vazio) =>
  l?.length
    ? `<ol class="esc-log">${[...l]
        .reverse()
        .slice(0, 30)
        .map((x) => `<li><time>${hhmm(x.t)}</time>${esc(x.texto)}</li>`)
        .join('')}</ol>`
    : `<p class="pc-vazio">${vazio}</p>`;

// ---------- gráfico ----------
function desenharGrafico(a) {
  const snap = estado.snaps.get(chaveSnap(a))?.snap;
  $('pcGraficoAviso').textContent = !snap
    ? 'Carregando o gráfico…'
    : snap.status?.simulado
      ? 'Cotação simulada: ninguém opera até a cotação real voltar.'
      : '';
  if (!snap?.candles?.length) return;
  grafico ||= new CandleChart($('pcCanvas'));
  grafico.layers = { medias: true, zonas: true, rsi: false };
  grafico.setData(snap.candles, snap.analysis, snap.spec?.decimals ?? 2);
  const c = a.conta;
  const escolhida = noGrafico && [...c.posicoes, ...c.historico].find((x) => x.id === noGrafico);
  const mostrar = escolhida ? [escolhida] : c.posicoes.filter((p) => p.symbol === a.symbol);
  grafico.marks = mostrar.flatMap((o) => [
    { tipo: 'entrada', t: o.aberta, preco: o.entrada, lado: o.lado },
    ...(o.fechada ? [{ tipo: 'saida', t: o.fechada, preco: o.parciais.at(-1).preco, ok: o.resultado >= 0 }] : []),
  ]);
  grafico.setProjections(
    mostrar.map((o) => ({
      lado: o.lado,
      entrada: o.entrada,
      stop: o.stop,
      alvo: o.alvo,
      t0: o.aberta,
      t1: o.fechada ?? null,
      estado: 'ativa',
      destaque: true,
      rotulo: `${LADO[o.lado]} de ${a.nome}`,
    })),
  );
}

function verNoGrafico(id) {
  const a = dono();
  noGrafico = id;
  desenharGrafico(a);
  const o = [...a.conta.posicoes, ...a.conta.historico].find((x) => x.id === id);
  const velas = estado.snaps.get(chaveSnap(a))?.snap?.candles;
  if (!o || !velas?.length) return;
  if (o.symbol !== a.symbol || o.aberta < velas[0].t)
    $('pcGraficoAviso').textContent = 'Essa operação é mais antiga que as velas carregadas no gráfico.';
  else grafico.jumpTo(o.aberta);
  $('pcCanvas').scrollIntoView({ block: 'nearest' });
}

// ---------- janela ----------
export function renderComputador() {
  if (!$('computador').open) return;
  const a = dono();
  if (!a) return $('computador').close();
  const equipe = Boolean(a.funcao);
  const now = Date.now();
  $('pcTitulo').textContent = `Computador de ${a.nome}`;
  $('computador').classList.toggle('sem-grafico', equipe || a.fonte === 'mt5');
  const abas = equipe
    ? [
        ['operacoes', 'O que fez'],
        ['fora', 'Ideias do comitê'],
      ]
    : [
        ['operacoes', 'Operações'],
        ['fora', 'Ficou de fora'],
        ['licoes', 'O que aprendeu'],
      ];
  if (!abas.some(([k]) => k === aba)) aba = 'operacoes';
  setHtml(
    $('pcAbas'),
    a.fonte === 'mt5'
      ? ''
      : abas.map(([k, n]) => `<button type="button" data-pc-aba="${k}" aria-pressed="${k === aba}">${n}</button>`).join(''),
  );
  let corpo;
  let agora;
  if (equipe) {
    $('pcSub').textContent = FUNCOES[a.funcao].cargo;
    setHtml($('pcNumeros'), '');
    agora = a.ultimaAcao ? `${hhmm(a.ultimaAcao.t)} · ${a.ultimaAcao.texto}` : 'Esperando a próxima ideia para analisar.';
    const ideias = [...ideiasDoAndar()].reverse().slice(0, 25);
    corpo =
      aba === 'fora'
        ? ideias.length
          ? `<ol class="pc-lista">${ideias.map(cartaoIdeia).join('')}</ol>`
          : '<p class="pc-vazio">O comitê ainda não analisou nenhuma ideia.</p>'
        : registro(a.log, 'Nenhuma ação ainda. Tudo o que esta pessoa analisar, aprovar ou vetar aparece aqui.');
  } else {
    const s = statsAgente(a, opts());
    $('pcSub').textContent =
      a.fonte === 'mt5' ? 'Conta do seu MetaTrader 5, somente leitura' : `${a.symbol} · ${a.tf} · ${BANCADAS[a.bancada].nome} · conta demo`;
    const v = (n) => `<b class="num ${n > 0 ? 'up' : n < 0 ? 'down' : ''}">${fmtMoeda(n, s.moeda, true)}</b>`;
    setHtml(
      $('pcNumeros'),
      `<span>Saldo <b class="num">${fmtMoeda(s.saldo, s.moeda)}</b></span><span>Hoje ${v(s.fechadoHoje + s.aberto)}</span><span>Total ${v(s.total)}</span><span>Acerto <b class="num">${s.acerto == null ? '—' : `${Math.round(s.acerto * 100)}% de ${s.operacoes}`}</b></span>`,
    );
    if (a.fonte === 'mt5') {
      agora = 'Esta conta é operada pelo seu MetaTrader 5. Ele manda só o resultado, então o motivo de cada operação não chega aqui.';
      corpo = (a.deals || []).length
        ? `<ol class="esc-log">${[...a.deals]
            .reverse()
            .slice(0, 40)
            .map(
              (d) =>
                `<li><time>${quando(d.t)}</time><b class="num ${d.resultado >= 0 ? 'up' : 'down'}">${fmtMoeda(d.resultado, a.moeda, true)}</b></li>`,
            )
            .join('')}</ol>`
        : '<p class="pc-vazio">Nenhuma operação recebida ainda.</p>';
    } else {
      const d = a.ultimaDecisao;
      agora = descansando(a, now)
        ? `No descanso por mais ${minutosDescanso(a, now)} min.`
        : a.ligado === false
          ? 'Está sem abrir operação nova: você desligou.'
          : d
            ? `${hhmm(d.t)} · ${d.entrou ? 'Entrou: ' : 'Ficou de fora: '}${d.motivo}`
            : `Olhando o gráfico, à espera de uma vela de ${a.tf} fechar para decidir.`;
      corpo =
        aba === 'fora'
          ? deFora(a)
          : aba === 'licoes'
            ? `<h3>Com os seus vídeos e e-books</h3>${licoesHtml() ? `<ul class="est-licoes">${licoesHtml()}</ul>` : '<p class="pc-vazio">Nada ainda. Use "Ensinar a equipe", no menu Mais.</p>'}<h3>Com as próprias operações</h3>${registro(a.cerebro?.licoes, 'Nenhuma lição ainda: ela vem depois da primeira operação fechada.')}`
            : operacoes(a);
      desenharGrafico(a);
    }
  }
  $('pcAgora').textContent = agora;
  const foco = document.activeElement?.closest?.('#pcCorpo details')?.dataset.op;
  const antes = $('pcCorpo').dataset.html;
  setHtml($('pcCorpo'), corpo);
  if (foco && antes !== $('pcCorpo').dataset.html)
    $('pcCorpo')
      .querySelector(`[data-op="${CSS.escape(foco)}"] summary`)
      ?.focus();
}

export async function abrirComputador(id) {
  estado.computador = id;
  noGrafico = null;
  aba = 'operacoes';
  abertas.clear();
  const a = dono();
  if (!a) return;
  // a operação mais recente já aparece com o porquê aberto
  const ultima = a.conta && (a.conta.posicoes.at(-1) || a.conta.historico.at(-1));
  if (ultima) abertas.add(ultima.id);
  if (!$('computador').open) $('computador').showModal();
  renderComputador();
  if (a.symbol) {
    await buscarSnap(chaveSnap(a));
    renderComputador();
  }
}

export function ligarComputador() {
  const j = $('computador');
  $('pcFechar').onclick = () => j.close();
  j.addEventListener('click', (e) => e.target === j && j.close());
  j.addEventListener('close', () => (estado.computador = null));
  $('pcAbas').addEventListener('click', (e) => {
    const b = e.target.closest('[data-pc-aba]');
    if (!b) return;
    aba = b.dataset.pcAba;
    renderComputador();
    $('pcAbas').querySelector(`[data-pc-aba="${aba}"]`)?.focus();
  });
  $('pcCorpo').addEventListener(
    'toggle',
    (e) => {
      const id = e.target.dataset?.op;
      if (id) abertas[e.target.open ? 'add' : 'delete'](id);
    },
    true,
  );
  $('pcCorpo').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ver]');
    if (b) verNoGrafico(b.dataset.ver);
  });
}
