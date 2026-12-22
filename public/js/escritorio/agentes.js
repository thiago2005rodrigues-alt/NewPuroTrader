// Escritório do newpurotrader: cada trader é um bot com a própria conta demo, um ativo, um tempo gráfico e um estilo.
// Lógica pura (sem DOM): roda no navegador e nos testes do Node.
// Nada aqui envia ordem a corretora. Contas MT5 reais só aparecem quando o próprio MT5 do usuário manda o relatório
// (EA NewPuroTrader_Relatorio, somente leitura).
import { normalizeBot, decide } from '../conta/bot.js';
import { createAccount, processCandles, processLive, sizeByRisk, openPosition, placeOrder, openResult } from '../conta/demo.js';

export const BANCADAS = {
  scalpers: { nome: 'Scalpers', desc: 'Operações curtas em M1 e M5, alvo perto e stop curto.', cor: '#9b7bff' },
  daytraders: { nome: 'Daytraders', desc: 'Operam o dia em M15 e H1 e não dormem posicionados.', cor: '#38bfd1' },
  holders: { nome: 'Holders', desc: 'Seguram a tendência em H4 e D1, com poucas operações.', cor: '#3ccf91' },
};

// Estilos: ajustes do bot por bancada (o motor de leitura é o mesmo do site; muda o filtro e o risco)
export const ESTILOS = {
  scalpers: {
    pontuacaoMin: 25,
    rrMin: 1.2,
    riscoPct: 0.5,
    maxPosicoes: 1,
    horaInicio: '00:00',
    horaFim: '23:59',
    pausaAposPerdas: 4,
    perdaDiariaMaxPct: 2,
  },
  daytraders: {
    pontuacaoMin: 35,
    rrMin: 1.5,
    riscoPct: 1,
    maxPosicoes: 1,
    horaInicio: '00:00',
    horaFim: '23:59',
    pausaAposPerdas: 3,
    perdaDiariaMaxPct: 3,
  },
  holders: {
    pontuacaoMin: 45,
    rrMin: 2,
    riscoPct: 1,
    maxPosicoes: 1,
    horaInicio: '00:00',
    horaFim: '23:59',
    pausaAposPerdas: 3,
    perdaDiariaMaxPct: 3,
  },
};

// Andares = plataformas. Cada andar tem a própria moeda, então os totais nunca misturam dólar com real.
export const AGENTES_PADRAO = {
  mt5: [
    { numero: 7, nome: 'Vitor', bancada: 'scalpers', symbol: 'XAU/USD', tf: 'M5', cor: '#9b7bff' },
    { numero: 12, nome: 'Alice', bancada: 'scalpers', symbol: 'EUR/USD', tf: 'M5', cor: '#c084fc' },
    { numero: 21, nome: 'Otávio', bancada: 'daytraders', symbol: 'XAU/USD', tf: 'M15', cor: '#38bfd1' },
    { numero: 33, nome: 'Nina', bancada: 'daytraders', symbol: 'NDX', tf: 'H1', cor: '#0ea5e9' },
    { numero: 77, nome: 'Hugo', bancada: 'holders', symbol: 'XAU/USD', tf: 'H4', cor: '#2563eb' },
  ],
  b3: [
    { numero: 8, nome: 'Caio', bancada: 'scalpers', symbol: 'WIN', tf: 'M5', cor: '#9b7bff' },
    { numero: 14, nome: 'Lívia', bancada: 'scalpers', symbol: 'WDO', tf: 'M5', cor: '#c084fc' },
    { numero: 40, nome: 'Pedro', bancada: 'daytraders', symbol: 'PETR4', tf: 'H1', cor: '#38bfd1' },
    { numero: 55, nome: 'Helena', bancada: 'holders', symbol: 'BOVA11', tf: 'D1', cor: '#2563eb' },
  ],
  cripto: [
    { numero: 61, nome: 'Davi', bancada: 'scalpers', symbol: 'BTC/USD', tf: 'M5', cor: '#9b7bff' },
    { numero: 62, nome: 'Yara', bancada: 'scalpers', symbol: 'ETH/USD', tf: 'M5', cor: '#c084fc' },
    { numero: 70, nome: 'Samuel', bancada: 'daytraders', symbol: 'SOL/USD', tf: 'M15', cor: '#38bfd1' },
    { numero: 99, nome: 'Breno', bancada: 'holders', symbol: 'BTC/USD', tf: 'H4', cor: '#2563eb' },
  ],
  nasdaq: [
    { numero: 44, nome: 'Clara', bancada: 'daytraders', symbol: 'QQQ', tf: 'H1', cor: '#38bfd1' },
    { numero: 46, nome: 'Igor', bancada: 'daytraders', symbol: 'NVDA', tf: 'H1', cor: '#0ea5e9' },
    { numero: 48, nome: 'Marta', bancada: 'holders', symbol: 'AAPL', tf: 'H4', cor: '#2563eb' },
  ],
};

// Antes os traders tinham nome de função; quem já tem o escritório salvo recebe o nome novo (nome escolhido por você não muda)
const NOME_DE_GENTE = {
  'Scalper Ouro': 'Vitor',
  'Scalper Euro': 'Alice',
  'Day Ouro': 'Otávio',
  'Day Nasdaq': 'Nina',
  'Hold Ouro': 'Hugo',
  'Scalper WIN': 'Caio',
  'Scalper WDO': 'Lívia',
  'Day Petrobras': 'Pedro',
  'Hold BOVA11': 'Helena',
  'Scalper BTC': 'Davi',
  'Scalper ETH': 'Yara',
  'Day Solana': 'Samuel',
  'Hold BTC': 'Breno',
  'Day QQQ': 'Clara',
  'Day Nvidia': 'Igor',
  'Hold Apple': 'Marta',
};
export const nomeDeGente = (nome) => NOME_DE_GENTE[nome] || nome;

export const MAX_AGENTES = 12;
const r2 = (x) => Math.round(x * 100) / 100;

export function createAgente(def, { plataforma, moeda }) {
  const bancada = BANCADAS[def.bancada] ? def.bancada : 'daytraders';
  return {
    versao: 1,
    id: def.id || `${plataforma}-${def.numero}`,
    numero: Math.max(1, Math.min(999, Math.round(Number(def.numero) || 1))),
    nome: String(def.nome || 'Agente').slice(0, 24),
    bancada,
    plataforma,
    symbol: def.symbol,
    tf: def.tf,
    cor: /^#[0-9a-f]{6}$/i.test(def.cor || '') ? def.cor : BANCADAS[bancada].cor,
    acessorio: def.acessorio || 'nenhum',
    ligado: def.ligado !== false,
    cfg: normalizeBot({ ...ESTILOS[bancada], ...(def.cfg || {}) }),
    fonte: 'demo',
    conta: createAccount({ moeda }),
    log: [],
    ultimaDecisao: null,
    criado: Date.now(),
  };
}

export function andarPadrao(plataforma, moeda) {
  return (AGENTES_PADRAO[plataforma] || []).map((d) => createAgente(d, { plataforma, moeda }));
}

function logar(ag, t, texto) {
  ag.log.push({ t, texto });
  if (ag.log.length > 60) ag.log.splice(0, ag.log.length - 60);
}

// Um passo do agente com o snapshot mais recente do ativo dele.
// ctx: { contrato, agora: 'HH:MM' (Brasília), hojeInicioMs, mercadoAberto, nowMs }
export function stepAgente(ag, snap, ctx) {
  const eventos = [];
  if (!snap?.candles?.length) return eventos;
  const closed = snap.candles.slice(0, -1);
  const live = snap.candles.at(-1);
  const acc = ag.conta;
  const now = ctx.nowMs ?? Date.now();

  // 1) stop, alvo e ordens pendentes, vela a vela (inclusive as velas perdidas com a aba fechada)
  for (const e of processCandles(acc, ag.symbol, closed)) eventos.push(e);
  if (live) for (const e of processLive(acc, ag.symbol, live)) eventos.push(e);
  for (const e of eventos) {
    if (e.tipo === 'fechada')
      logar(
        ag,
        now,
        `${e.desfecho === 'alvo atingido' ? 'Alvo atingido' : e.desfecho === 'stop atingido' ? 'Stop atingido' : 'Posição encerrada'} em ${ag.symbol}: ${e.resultado >= 0 ? '+' : ''}${e.resultado.toFixed(2)}.`,
      );
    if (e.tipo === 'executada') logar(ag, now, `Ordem executada em ${ag.symbol}.`);
    if (e.tipo === 'expirada') logar(ag, now, 'Ordem pendente expirou sem executar.');
  }

  // 2) decisão de entrada (agente desligado só gerencia o que já está aberto)
  if (!ag.ligado) return eventos;
  const lastT = closed.at(-1)?.t;
  if (lastT == null || ag.ultimaVelaDecidida === lastT) return eventos; // decide uma vez por vela fechada
  ag.ultimaVelaDecidida = lastT;
  const d = decide({
    analysis: snap.analysis,
    conta: acc,
    cfg: ag.cfg,
    symbol: ag.symbol,
    agora: ctx.agora,
    hojeInicioMs: ctx.hojeInicioMs,
    mercadoAberto: ctx.mercadoAberto !== false,
  });
  ag.ultimaDecisao = { t: now, entrou: d.entrar, motivo: d.motivo };
  if (!d.entrar) return eventos;
  const c = d.cenario;
  try {
    const lotes = sizeByRisk({ saldo: acc.saldo, riscoPct: d.riscoPct, entrada: c.entrada, stop: c.stop, contrato: ctx.contrato });
    const preco = live?.c ?? closed.at(-1).c;
    const dir = c.lado === 'compra' ? 1 : -1;
    const projecao = { entrada: c.entrada, stop: c.stop, alvo: c.alvo, t: lastT, vies: snap.analysis.confluencia?.vies, cenario: c.titulo };
    const tSec = Math.floor(now / 1000);
    if ((preco - c.entrada) * dir <= 0)
      openPosition(acc, {
        symbol: ag.symbol,
        lado: c.lado,
        lotes,
        preco,
        stop: c.stop,
        alvo: c.alvo,
        t: tSec,
        contrato: ctx.contrato,
        origem: 'agente',
        projecao,
        tf: ag.tf,
      });
    else
      placeOrder(acc, {
        symbol: ag.symbol,
        lado: c.lado,
        tipo: 'limite',
        preco: c.entrada,
        lotes,
        stop: c.stop,
        alvo: c.alvo,
        t: lastT,
        contrato: ctx.contrato,
        origem: 'agente',
        projecao,
        tf: ag.tf,
        validadeVelas: 12,
      });
    logar(ag, now, `${c.lado === 'compra' ? 'Compra' : 'Venda'} em ${ag.symbol}: ${d.motivo}`);
    eventos.push({ tipo: 'entrada', lado: c.lado });
  } catch (e) {
    ag.ultimaDecisao = { t: now, entrou: false, motivo: e.message };
  }
  return eventos;
}

// ---------- números do agente ----------
function curvaDoDia(fechamentos, inicioMs) {
  // fechamentos: [{ t (ms), v }] em ordem; devolve a curva acumulada do dia começando em zero
  const pts = [{ t: inicioMs, v: 0 }];
  let acc = 0;
  for (const f of fechamentos) {
    acc = r2(acc + f.v);
    pts.push({ t: f.t, v: acc });
  }
  let pico = 0;
  let dd = 0;
  let maior = 0;
  let menor = 0;
  const ddSerie = [];
  for (const p of pts) {
    pico = Math.max(pico, p.v);
    dd = Math.max(dd, pico - p.v);
    maior = Math.max(maior, p.v);
    menor = Math.min(menor, p.v);
    ddSerie.push({ t: p.t, v: r2(p.v - pico) });
  }
  return { curva: pts, ddSerie, maior: r2(maior), menor: r2(menor), ddMax: r2(dd) };
}

export function statsAgente(ag, { precos = {}, hojeInicioMs, semanaInicioMs }) {
  if (ag.fonte === 'mt5') return statsMt5(ag, { hojeInicioMs, semanaInicioMs });
  const acc = ag.conta;
  const fech = acc.historico.map((h) => ({ t: h.fechada * 1000, v: h.resultado })).sort((a, b) => a.t - b.t);
  const hoje = fech.filter((f) => f.t >= hojeInicioMs);
  const semana = fech.filter((f) => f.t >= semanaInicioMs);
  let aberto = 0;
  for (const p of acc.posicoes) if (precos[p.symbol] != null) aberto += openResult(p, precos[p.symbol]).aberto;
  aberto = r2(aberto);
  const dia = curvaDoDia(hoje, hojeInicioMs);
  return {
    moeda: acc.moeda,
    saldo: acc.saldo,
    equity: r2(acc.saldo + aberto),
    aberto,
    fechadoHoje: r2(hoje.reduce((s, f) => s + f.v, 0)),
    semana: r2(semana.reduce((s, f) => s + f.v, 0)),
    total: r2(acc.saldo - acc.saldoInicial),
    lancamentosHoje: hoje.length,
    operacoes: fech.length,
    acerto: fech.length ? fech.filter((f) => f.v > 0).length / fech.length : null,
    posicoes: acc.posicoes.length,
    ordens: acc.ordens.length,
    status: acc.posicoes.length || acc.ordens.length ? 'operando' : 'descanso',
    ...dia,
  };
}

// Conta MT5 que o EA de relatório mandou (somente leitura). deals: [{ t (s), resultado }]
function statsMt5(ag, { hojeInicioMs, semanaInicioMs }) {
  const fech = (ag.deals || []).map((d) => ({ t: d.t * 1000, v: d.resultado })).sort((a, b) => a.t - b.t);
  const hoje = fech.filter((f) => f.t >= hojeInicioMs);
  const dia = curvaDoDia(hoje, hojeInicioMs);
  return {
    moeda: ag.moeda || 'USD',
    saldo: ag.saldo,
    equity: ag.equity,
    aberto: r2((ag.equity ?? 0) - (ag.saldo ?? 0)),
    fechadoHoje: r2(hoje.reduce((s, f) => s + f.v, 0)),
    semana: r2(fech.filter((f) => f.t >= semanaInicioMs).reduce((s, f) => s + f.v, 0)),
    total: ag.lucroTotal ?? r2(fech.reduce((s, f) => s + f.v, 0)),
    lancamentosHoje: hoje.length,
    operacoes: fech.length,
    acerto: fech.length ? fech.filter((f) => f.v > 0).length / fech.length : null,
    posicoes: ag.posicoesAbertas || 0,
    ordens: 0,
    status: ag.posicoesAbertas > 0 ? 'operando' : 'descanso',
    desatualizado: ag.recebido ? Date.now() - ag.recebido > 5 * 60e3 : true,
    ...dia,
  };
}

// Totais do andar: soma dos agentes e curva única com todos os fechamentos do dia
export function statsAndar(agentes, opts) {
  const lista = agentes.map((a) => ({ a, s: statsAgente(a, opts) }));
  const fech = [];
  for (const { a } of lista) {
    if (a.fonte === 'mt5') for (const d of a.deals || []) fech.push({ t: d.t * 1000, v: d.resultado });
    else for (const h of a.conta.historico) fech.push({ t: h.fechada * 1000, v: h.resultado });
  }
  fech.sort((x, y) => x.t - y.t);
  const hoje = fech.filter((f) => f.t >= opts.hojeInicioMs);
  const soma = (k) => r2(lista.reduce((s, x) => s + (x.s[k] || 0), 0));
  return {
    fechadoHoje: soma('fechadoHoje'),
    aberto: soma('aberto'),
    semana: soma('semana'),
    total: soma('total'),
    equity: soma('equity'),
    lancamentosHoje: hoje.length,
    operando: lista.filter((x) => x.s.status === 'operando').length,
    descanso: lista.filter((x) => x.s.status !== 'operando').length,
    porAgente: Object.fromEntries(lista.map((x) => [x.a.id, x.s])),
    ...curvaDoDia(hoje, opts.hojeInicioMs),
  };
}

// Converte o relatório do EA (formato do servidor) em agente somente leitura
export function agenteMt5(conta, idx = 0) {
  return {
    versao: 1,
    id: `mt5-${conta.login}`,
    numero: conta.numero || Number(String(conta.login).slice(-2)) || idx + 1,
    nome: conta.apelido || `Conta ${String(conta.login).slice(-4)}`,
    bancada: BANCADAS[conta.bancada] ? conta.bancada : 'holders',
    plataforma: 'mt5',
    symbol: conta.simbolo || 'MT5',
    tf: '',
    cor: conta.cor || '#f5c542',
    acessorio: 'nenhum',
    ligado: true,
    fonte: 'mt5',
    oculta: true,
    conta: null,
    real: conta.tipoConta === 'real',
    servidor: conta.servidor,
    moeda: conta.moeda,
    saldo: conta.saldo,
    equity: conta.equity,
    lucroTotal: conta.lucroTotal,
    posicoesAbertas: conta.posicoesAbertas,
    deals: conta.deals || [],
    recebido: conta.recebido,
    log: [],
  };
}

// Persistência: só o que é preciso (a conta demo inteira, sem o log longo)
export function serializarAndar(agentes) {
  return JSON.stringify({ versao: 1, agentes: agentes.filter((a) => a.fonte !== 'mt5') });
}

export function carregarAndar(raw, plataforma, moeda) {
  try {
    const d = JSON.parse(raw);
    if (d?.versao !== 1 || !Array.isArray(d.agentes)) throw new Error('formato');
    return d.agentes.filter((a) => a?.conta && a.symbol).slice(0, MAX_AGENTES);
  } catch {
    return andarPadrao(plataforma, moeda);
  }
}

// Início do dia e da semana em Brasília (o pregão e o "fechado hoje" seguem o relógio do trader)
export function inicioDiaBrasilia(nowMs = Date.now()) {
  const brt = nowMs - 3 * 3600e3; // Brasília não tem horário de verão desde 2019
  const d = new Date(brt);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) + 3 * 3600e3;
}

export function inicioSemanaBrasilia(nowMs = Date.now()) {
  const dia = inicioDiaBrasilia(nowMs);
  const dow = new Date(dia - 3 * 3600e3).getUTCDay(); // 0 = domingo
  return dia - ((dow + 6) % 7) * 86400e3; // segunda-feira
}

export function horaBrasilia(nowMs = Date.now()) {
  const d = new Date(nowMs - 3 * 3600e3);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}
