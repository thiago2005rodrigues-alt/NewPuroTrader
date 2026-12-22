// Desenha a tela do Escritório a cada ciclo: totais, lista da equipe e telões da cena 3D.
import { $, esc } from '../../comum/util.js';
import { statsAndar, MAX_AGENTES, inicioDiaBrasilia } from '../agentes.js';
import { FUNCOES, minutosDescanso, descansando, AREAS } from '../equipe.js';
import {
  estado,
  fmtMoeda,
  tradersDoAndar,
  equipeDoAndar,
  opts,
  moedaDe,
  pendentesHead,
  alertasPendentes,
  ideiasDoAndar,
  platCfg,
} from '../estado.js';
import { renderComputador } from './computador.js';
import { renderEstudo } from './estudo.js';
import { montarTeloes } from './teloes.js';
import { renderMural } from './mural.js';
import { renderPainel } from './painel.js';
import { renderPredio, renderRecepcao, areaLigada } from './predio.js';
import { setHtml } from './util.js';

// ---------- renderização ----------
function labelEquipe(m, now) {
  const f = FUNCOES[m.funcao];
  const min = minutosDescanso(m, now);
  return {
    numero: f.sigla,
    nome: m.nome,
    v: 0,
    valor: min ? `☕ ${min} min` : '',
    cls: 'rest',
    aria: `${m.nome}, ${f.cargo}, ${min ? `descansando ${min} minutos` : 'trabalhando'}. Abrir o computador.`,
  };
}

function labelDe(a, s) {
  const now = Date.now();
  if (descansando(a, now))
    return {
      numero: a.numero,
      nome: a.nome,
      v: 0,
      valor: `☕ ${minutosDescanso(a, now)} min`,
      cls: 'rest',
      aria: `${a.nome} descansando. Abrir o computador.`,
    };
  const valor = s.fechadoHoje + s.aberto;
  const mostra = s.status === 'operando' || valor !== 0;
  return {
    numero: a.numero,
    nome: `${a.nome}`,
    v: valor,
    valor: mostra ? fmtMoeda(valor, s.moeda, true) : '',
    aria: `${a.numero}, ${a.nome}, ${s.status === 'operando' ? 'em operação' : 'em descanso'}, hoje ${fmtMoeda(s.fechadoHoje, s.moeda)}. Abrir o computador.`,
  };
}

export function render() {
  if (!estado.cfg) return;
  const now = Date.now();
  const ags = tradersDoAndar();
  const eq = equipeDoAndar();
  const st = statsAndar(ags, opts());
  const moeda = moedaDe();
  const total = st.fechadoHoje + st.aberto;
  const fora = [...ags, ...eq].filter((a) => descansando(a, now)).length;
  $('hojeValor').textContent = fmtMoeda(total, moeda, true);
  $('hojeValor').className = `num ${total < 0 ? 'down' : total > 0 ? 'up' : ''}`;
  $('statusTexto').textContent = [
    `${st.operando} operando`,
    fora && `${fora} no descanso`,
    estado.autonomia === 'total' ? 'bots decidem' : 'você aprova',
  ]
    .filter(Boolean)
    .join(' · ');
  const pend = pendentesHead();
  $('headBadge').hidden = !pend;
  $('headBadge').textContent = String(pend);
  const alertas = alertasPendentes().length;
  $('radarBadge').hidden = !alertas;
  $('radarBadge').textContent = String(alertas);
  estado.cena?.setHeadPendentes(pend);
  // só o que muda o que você pode esperar da equipe; o resto está em "Sobre os dados"
  const aviso = estado.desligado
    ? 'Escritório desligado na recepção.'
    : estado.mercadoOff[estado.plat]
      ? 'Este mercado está desligado na recepção.'
      : estado.simulado
        ? 'Sem cotação real em algum ativo: quem opera nele espera.'
        : '';
  $('aviso').textContent = aviso;
  $('aviso').hidden = !aviso;
  $('modoTurno').classList.toggle('local', !estado.modo24h);
  $('modoTurno').innerHTML = estado.modo24h
    ? `<b>● Turno 24 h ligado</b>: a equipe trabalha no servidor mesmo com o site fechado. Último turno há ${estado.estado24h?.idadeMin ?? 0} min.`
    : `<b>● Modo local</b>: a equipe trabalha enquanto esta página está aberta; ao voltar, confere stop e alvo nas velas que passaram.${estado.estado24h?.motivo ? ` ${esc(estado.estado24h.motivo)}` : ''}`;

  // lista acessível
  const itemTrader = (a) => {
    const s = st.porAgente[a.id];
    const rest = descansando(a, now);
    return `<li><button type="button" data-ag="${esc(a.id)}" aria-current="${estado.aberto === a.id}">
      <span class="cor" style="background:${esc(a.cor)}"></span><span class="nm">${a.numero} · ${esc(a.nome)}</span>
      <span class="v ${s.fechadoHoje < 0 ? 'down' : s.fechadoHoje > 0 ? 'up' : ''}">${fmtMoeda(s.fechadoHoje, s.moeda, true)}</span>
      <span class="sub">${a.fonte === 'mt5' ? `MT5 ${a.real ? 'real' : 'demo'}` : `${esc(a.symbol)} ${esc(a.tf)}`} · <i class="${s.status === 'operando' && !rest ? '' : 'off'}">${rest ? `☕ ${minutosDescanso(a, now)} min` : s.status === 'operando' ? 'operando' : a.ligado === false ? 'desligado' : 'na mesa'}</i></span>
    </button></li>`;
  };
  const itemEq = (m) => {
    const f = FUNCOES[m.funcao];
    const rest = descansando(m, now);
    return `<li><button type="button" data-ag="${esc(m.id)}" aria-current="${estado.aberto === m.id}">
      <span class="cor" style="background:${esc(m.cor)}"></span><span class="nm">${esc(m.nome)} · ${esc(f.sigla)}</span>
      <span class="v">Nv ${m.humor?.nivel || 1}</span>
      <span class="sub">${esc(f.cargo)} · <i class="${rest ? 'off' : ''}">${rest ? `☕ ${minutosDescanso(m, now)} min` : 'trabalhando'}</i></span>
    </button></li>`;
  };
  const grupo = (t) => `<li class="grupo" aria-hidden="true">${t}</li>`;
  setHtml(
    $('escLista'),
    grupo('Execução') +
      (ags.map(itemTrader).join('') || '<li class="muted" style="padding:8px">Nenhum trader neste andar.</li>') +
      ['research', 'risco', 'diretoria']
        .map(
          (ar) =>
            grupo(AREAS[ar].nome) +
            eq
              .filter((m) => m.area === ar)
              .map(itemEq)
              .join(''),
        )
        .join(''),
  );
  $('btnNovo').disabled = (estado.andares[estado.plat] || []).length >= MAX_AGENTES;

  // cena e elevador: quem trabalha fica no andar da função; quem descansa (ou foi desligado) pega o elevador até o lounge
  const pausado = estado.desligado || estado.mercadoOff[estado.plat];
  const pessoas = [
    ...ags.map((a) => ({
      id: a.id,
      cor: a.cor,
      bancada: a.bancada,
      real: a.real,
      desligado: pausado || a.ligado === false,
      status:
        descansando(a, now) || ((pausado || a.ligado === false) && st.porAgente[a.id].status !== 'operando') ? 'descanso' : 'operando',
      label: labelDe(a, st.porAgente[a.id]),
    })),
    ...eq.map((m) => ({
      id: m.id,
      cor: m.cor,
      bancada: ['altista', 'baixista'].includes(m.funcao) ? 'debate' : m.area,
      desligado: estado.desligado || m.ligado === false,
      status: estado.desligado || m.ligado === false || descansando(m, now) ? 'descanso' : 'operando',
      label: labelEquipe(m, now),
    })),
  ];
  renderPredio(pessoas, pend);
  if (estado.piso === 'recepcao') renderRecepcao();
  if (estado.cena) {
    estado.cena.atualizarAgentes(pessoas);
    const ud = [...ideiasDoAndar()].reverse().find((i) => i.debate);
    const chaveDebate = ud ? `${ud.id}` : '';
    if (estado.chaveDebate !== chaveDebate) {
      estado.chaveDebate = chaveDebate;
      estado.cena.desenharDebate(ud ? { ...ud.debate, symbol: `${ud.symbol} ${ud.tf}` } : null);
    }
    const saldo = (estado.andares[estado.plat] || []).reduce((x, a) => x + a.conta.saldoInicial, 0) || 1;
    const hoje = inicioDiaBrasilia(now);
    const risco = {
      titulo: platCfg().nome,
      perdaPct: (Math.max(0, -st.fechadoHoje) / saldo) * 100,
      posicoes: (estado.andares[estado.plat] || []).reduce((x, a) => x + a.conta.posicoes.length, 0),
      vetos: ideiasDoAndar().filter((i) => ['vetada', 'bloqueada'].includes(i.status) && i.t >= hoje).length,
    };
    risco.parada = risco.perdaPct >= 3;
    const chaveRisco = JSON.stringify(risco);
    if (estado.chaveRisco !== chaveRisco) {
      estado.chaveRisco = chaveRisco;
      estado.cena.desenharRisco(risco);
    }
    estado.cena.setChaves({
      tudo: !estado.desligado,
      modo24h: estado.modo24h,
      itens: [
        ...estado.cfg.plataformas.map((p) => ({ nome: p.nome, ligado: !estado.desligado && !estado.mercadoOff[p.id] })),
        ...['research', 'risco', 'diretoria'].map((ar) => ({ nome: AREAS[ar].nome, ligado: !estado.desligado && areaLigada(ar) })),
      ],
    });
    const acerto = ags.reduce((s, a) => s + (st.porAgente[a.id].operacoes || 0), 0);
    estado.cena.desenharTelao({
      titulo: `${platCfg().nome} · fechado hoje`,
      valor: fmtMoeda(st.fechadoHoje, moeda),
      positivo: st.fechadoHoje >= 0,
      curva: st.curva,
      linhas: [
        ['Em aberto', fmtMoeda(st.aberto, moeda, true), st.aberto >= 0 ? '#3ccf91' : '#f0727a'],
        ['Lançamentos hoje', String(st.lancamentosHoje)],
        ['Semana', fmtMoeda(st.semana, moeda, true), st.semana >= 0 ? '#3ccf91' : '#f0727a'],
        ['Traders', `${st.operando} / ${ags.length} posicionados`],
        ['Operações no total', String(acerto)],
      ],
    });
    estado.cena.desenharOperacoes(montarTeloes(now));
    estado.cena.desenharFaixa(
      ags.map((a) => ({
        nome: `${a.numero} · ${a.nome.toUpperCase()} · HOJE`,
        valor: fmtMoeda(st.porAgente[a.id].fechadoHoje, moeda, true),
        v: st.porAgente[a.id].fechadoHoje,
      })),
    );
  }
  if (estado.aberto) renderPainel();
  if (estado.computador) renderComputador();
  renderEstudo();
  if (!$('mural').hidden) renderMural(st);
}
