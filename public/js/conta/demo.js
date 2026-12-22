// Conta demo: lógica pura (sem DOM), roda no navegador e nos testes do Node.
// Nada aqui envia ordem a corretora: é uma simulação com as regras de contrato da plataforma.

export const SALDO_PADRAO = { USD: 10000, BRL: 50000 };

const r2 = (x) => Math.round(x * 100) / 100;
const roundStep = (x, step) => Number((Math.floor(x / step + 1e-9) * step).toFixed(8));

export function createAccount({ moeda = 'USD', saldoInicial, custos = {} } = {}) {
  const s = saldoInicial ?? SALDO_PADRAO[moeda] ?? 10000;
  return {
    versao: 1,
    moeda,
    saldoInicial: s,
    saldo: s,
    custos: { comissaoPorLote: Number(custos.comissaoPorLote) || 0, slippagePontos: Number(custos.slippagePontos) || 0 },
    posicoes: [],
    ordens: [],
    historico: [],
    curva: [{ t: Date.now(), saldo: s }],
    seq: 1,
    atualizado: Date.now(),
  };
}

// Lote pelo risco: mesma conta da calculadora do servidor
export function sizeByRisk({ saldo, riscoPct, entrada, stop, contrato }) {
  if (!contrato) throw new Error('Este ativo não é negociável diretamente (índice). Use WIN ou BOVA11.');
  const dist = Math.abs(entrada - stop);
  if (!(dist > 0)) throw new Error('Entrada e stop precisam ser diferentes.');
  if (!(riscoPct > 0 && riscoPct <= 5)) throw new Error('Use risco entre 0,1% e 5% por operação.');
  const lotes = roundStep((saldo * riscoPct) / 100 / (dist * contrato.valorPorPontoPorLote), contrato.passo);
  if (lotes < contrato.loteMin)
    throw new Error(
      `O stop está largo demais para esse risco: o mínimo (${contrato.loteMin} ${contrato.unidade}) arriscaria mais que ${String(riscoPct).replace('.', ',')}% do saldo.`,
    );
  return lotes;
}

const dirOf = (lado) => (lado === 'compra' ? 1 : -1);
const pnlOf = (p, saida, lotes = p.lotes) => (saida - p.entrada) * dirOf(p.lado) * lotes * p.valorPonto;
const riscoInicial = (p) => Math.abs(p.entradaPlano - p.stopInicial) * p.lotesIniciais * p.valorPonto;

function validarNiveis(lado, preco, stop, alvo) {
  const d = dirOf(lado);
  if (stop != null && (stop - preco) * d >= 0)
    throw new Error(lado === 'compra' ? 'Na compra, o stop fica abaixo da entrada.' : 'Na venda, o stop fica acima da entrada.');
  if (alvo != null && (alvo - preco) * d <= 0)
    throw new Error(lado === 'compra' ? 'Na compra, o alvo fica acima da entrada.' : 'Na venda, o alvo fica abaixo da entrada.');
}

function custoEntrada(acc, lotes) {
  return r2(acc.custos.comissaoPorLote * lotes);
}

// Abre posição a mercado. `projecao` é o plano congelado (entrada, stop, alvo, viés, cenário, regras, contexto).
export function openPosition(acc, { symbol, lado, lotes, preco, stop, alvo, t, contrato, origem = 'manual', projecao = null, tf = null }) {
  if (!['compra', 'venda'].includes(lado)) throw new Error('Lado inválido.');
  if (!(lotes > 0)) throw new Error('Quantidade inválida.');
  if (!contrato) throw new Error('Ativo sem especificação de contrato.');
  if (stop == null) throw new Error('Toda operação precisa de stop.');
  const entrada = preco + dirOf(lado) * acc.custos.slippagePontos;
  validarNiveis(lado, entrada, stop, alvo);
  const p = {
    id: `p${acc.seq++}`,
    symbol,
    tf,
    lado,
    lotes,
    lotesIniciais: lotes,
    entrada,
    entradaPlano: projecao?.entrada ?? entrada,
    stop,
    stopInicial: stop,
    alvo: alvo ?? null,
    aberta: t,
    ultimaVela: t,
    valorPonto: contrato.valorPorPontoPorLote,
    unidade: contrato.unidade,
    origem,
    realizado: -custoEntrada(acc, lotes),
    parciais: [],
    projecao: projecao
      ? { ...projecao, entrada: projecao.entrada ?? entrada, stop: projecao.stop ?? stop, alvo: projecao.alvo ?? alvo, t: projecao.t ?? t }
      : { entrada, stop, alvo, t, vies: null, cenario: 'Operação manual' },
  };
  acc.saldo = r2(acc.saldo - custoEntrada(acc, lotes));
  acc.posicoes.push(p);
  acc.atualizado = Date.now();
  return p;
}

export function placeOrder(
  acc,
  { symbol, lado, tipo, preco, lotes, stop, alvo, t, contrato, origem = 'manual', projecao = null, tf = null, validadeVelas = null },
) {
  if (!['limite', 'stop'].includes(tipo)) throw new Error('Tipo de ordem inválido (limite ou stop).');
  if (!(preco > 0)) throw new Error('Informe o preço da ordem.');
  if (stop == null) throw new Error('Toda operação precisa de stop.');
  validarNiveis(lado, preco, stop, alvo);
  const o = {
    id: `o${acc.seq++}`,
    symbol,
    tf,
    lado,
    tipo,
    preco,
    lotes,
    stop,
    alvo: alvo ?? null,
    criada: t,
    ultimaVela: t,
    contrato,
    origem,
    projecao,
    validadeVelas,
    velas: 0,
  };
  acc.ordens.push(o);
  acc.atualizado = Date.now();
  return o;
}

export function cancelOrder(acc, id) {
  acc.ordens = acc.ordens.filter((o) => o.id !== id);
  acc.atualizado = Date.now();
}

function closePart(acc, p, lotes, preco, t, motivo) {
  const saida = preco - dirOf(p.lado) * acc.custos.slippagePontos;
  const bruto = pnlOf(p, saida, lotes);
  const custo = custoEntrada(acc, lotes);
  const liquido = r2(bruto - custo);
  p.realizado = r2(p.realizado + liquido);
  p.lotes = Number((p.lotes - lotes).toFixed(8));
  acc.saldo = r2(acc.saldo + liquido);
  p.parciais.push({ t, preco: saida, lotes, resultado: liquido, motivo });
  return saida;
}

function finalize(acc, p, t, motivo) {
  acc.posicoes = acc.posicoes.filter((x) => x.id !== p.id);
  const risco = riscoInicial(p);
  const h = {
    ...p,
    fechada: t,
    motivo,
    resultado: p.realizado,
    r: risco > 0 ? Number((p.realizado / risco).toFixed(2)) : null,
    desfecho:
      motivo === 'alvo'
        ? 'alvo atingido'
        : motivo === 'stop'
          ? p.stop === p.entrada
            ? 'zero a zero'
            : 'stop atingido'
          : 'fechada manualmente',
  };
  acc.historico.push(h);
  acc.curva.push({ t: t * 1000 || Date.now(), saldo: acc.saldo });
  acc.atualizado = Date.now();
  return h;
}

export function closePosition(acc, id, preco, t, motivo = 'manual') {
  const p = acc.posicoes.find((x) => x.id === id);
  if (!p) throw new Error('Posição não encontrada.');
  closePart(acc, p, p.lotes, preco, t, motivo);
  return finalize(acc, p, t, motivo);
}

export function partialClose(acc, id, fracao, preco, t, passo = 0.01) {
  const p = acc.posicoes.find((x) => x.id === id);
  if (!p) throw new Error('Posição não encontrada.');
  const lotes = roundStep(p.lotes * fracao, passo);
  if (lotes <= 0 || lotes >= p.lotes) throw new Error('A parcial precisa ser menor que a posição e maior que o lote mínimo.');
  closePart(acc, p, lotes, preco, t, 'parcial');
  acc.atualizado = Date.now();
  return p;
}

// Move stop e/ou alvo de uma posição aberta (arrastando a linha no gráfico ou digitando na boleta)
export function moverNiveis(acc, id, { stop, alvo } = {}) {
  const p = acc.posicoes.find((x) => x.id === id);
  if (!p) throw new Error('Posição não encontrada.');
  const d = dirOf(p.lado);
  const novoStop = stop ?? p.stop;
  const novoAlvo = alvo === undefined ? p.alvo : alvo;
  if (!(novoStop > 0)) throw new Error('Toda operação precisa de stop.');
  if (novoAlvo != null && (novoAlvo - p.entrada) * d <= 0)
    throw new Error(`O alvo precisa ficar ${d > 0 ? 'acima' : 'abaixo'} da entrada.`);
  if (novoAlvo != null && (novoAlvo - novoStop) * d <= 0) throw new Error('O stop precisa ficar do outro lado do alvo.');
  // disciplina: afastar o stop da entrada (aumentar o risco) depois de abrir fica registrado
  if ((p.stop - novoStop) * d > 1e-12 && Math.abs(p.entrada - novoStop) > Math.abs(p.entrada - p.stop)) p.stopAfastado = true;
  p.stop = novoStop;
  p.alvo = novoAlvo;
  acc.atualizado = Date.now();
  return p;
}

// Move preço, stop ou alvo de uma ordem pendente
export function moverOrdem(acc, id, { preco, stop, alvo } = {}) {
  const o = acc.ordens.find((x) => x.id === id);
  if (!o) throw new Error('Ordem não encontrada.');
  const n = { preco: preco ?? o.preco, stop: stop ?? o.stop, alvo: alvo === undefined ? o.alvo : alvo };
  validarNiveis(o.lado, n.preco, n.stop, n.alvo);
  Object.assign(o, n);
  acc.atualizado = Date.now();
  return o;
}

export function breakeven(acc, id) {
  const p = acc.posicoes.find((x) => x.id === id);
  if (!p) throw new Error('Posição não encontrada.');
  p.stop = p.entrada;
  acc.atualizado = Date.now();
  return p;
}

// Processa velas (inclusive as perdidas com a aba fechada) para um ativo:
// 1) executa ordens pendentes; 2) fecha posições por stop ou alvo usando máxima e mínima.
// Se stop e alvo cabem na mesma vela, conta o stop (conservador). Gap além do stop executa na abertura.
export function processCandles(acc, symbol, candles) {
  const eventos = [];
  for (const c of candles) {
    for (const o of acc.ordens.filter((x) => x.symbol === symbol && c.t > x.ultimaVela)) {
      o.ultimaVela = c.t;
      o.velas++;
      const d = dirOf(o.lado);
      const toca = o.tipo === 'limite' ? (d > 0 ? c.l <= o.preco : c.h >= o.preco) : d > 0 ? c.h >= o.preco : c.l <= o.preco;
      if (toca) {
        // limite com gap a favor executa na abertura; stop com gap executa na abertura (pior preço)
        let px = o.preco;
        if (o.tipo === 'limite' && (d > 0 ? c.o < o.preco : c.o > o.preco)) px = c.o;
        if (o.tipo === 'stop' && (d > 0 ? c.o > o.preco : c.o < o.preco)) px = c.o;
        acc.ordens = acc.ordens.filter((x) => x.id !== o.id);
        try {
          const p = openPosition(acc, {
            symbol,
            lado: o.lado,
            lotes: o.lotes,
            preco: px,
            stop: o.stop,
            alvo: o.alvo,
            t: c.t,
            contrato: o.contrato,
            origem: o.origem,
            projecao: o.projecao,
            tf: o.tf,
          });
          p.ultimaVela = c.t - 1; // a vela da entrada também vale para stop e alvo
          eventos.push({ tipo: 'executada', ordem: o.id, posicao: p.id });
        } catch (e) {
          eventos.push({ tipo: 'recusada', ordem: o.id, motivo: e.message });
        }
      } else if (o.validadeVelas && o.velas >= o.validadeVelas) {
        acc.ordens = acc.ordens.filter((x) => x.id !== o.id);
        eventos.push({ tipo: 'expirada', ordem: o.id });
      }
    }
    for (const p of acc.posicoes.filter((x) => x.symbol === symbol && c.t > x.ultimaVela)) {
      p.ultimaVela = c.t;
      const d = dirOf(p.lado);
      const bateuStop = d > 0 ? c.l <= p.stop : c.h >= p.stop;
      const bateuAlvo = p.alvo != null && (d > 0 ? c.h >= p.alvo : c.l <= p.alvo);
      if (bateuStop) {
        const gap = d > 0 ? c.o < p.stop : c.o > p.stop;
        eventos.push({ tipo: 'fechada', ...closePosition(acc, p.id, gap ? c.o : p.stop, c.t, 'stop') });
      } else if (bateuAlvo) {
        const gap = d > 0 ? c.o > p.alvo : c.o < p.alvo;
        eventos.push({ tipo: 'fechada', ...closePosition(acc, p.id, gap ? c.o : p.alvo, c.t, 'alvo') });
      }
    }
  }
  return eventos;
}

// Resultado em aberto (moeda e múltiplos de R)
export function openResult(p, preco) {
  const aberto = pnlOf(p, preco);
  const total = p.realizado + aberto;
  const risco = riscoInicial(p);
  return { aberto: r2(aberto), total: r2(total), r: risco > 0 ? Number((total / risco).toFixed(2)) : null };
}

export function equity(acc, precos = {}) {
  return r2(acc.saldo + acc.posicoes.reduce((s, p) => s + (precos[p.symbol] != null ? pnlOf(p, precos[p.symbol]) : 0), 0));
}

export function metrics(acc) {
  const h = acc.historico;
  const ganhos = h.filter((x) => x.resultado > 0);
  const perdas = h.filter((x) => x.resultado < 0);
  const somaG = ganhos.reduce((s, x) => s + x.resultado, 0);
  const somaP = -perdas.reduce((s, x) => s + x.resultado, 0);
  let pico = acc.saldoInicial;
  let dd = 0;
  for (const c of acc.curva) {
    pico = Math.max(pico, c.saldo);
    dd = Math.max(dd, pico ? (pico - c.saldo) / pico : 0);
  }
  let seqG = 0;
  let seqP = 0;
  let curG = 0;
  let curP = 0;
  for (const x of h) {
    if (x.resultado > 0) {
      curG++;
      curP = 0;
    } else if (x.resultado < 0) {
      curP++;
      curG = 0;
    }
    seqG = Math.max(seqG, curG);
    seqP = Math.max(seqP, curP);
  }
  const rs = h.map((x) => x.r).filter((x) => x != null);
  return {
    operacoes: h.length,
    acerto: h.length ? ganhos.length / h.length : null,
    expectativa: h.length ? r2((somaG - somaP) / h.length) : null,
    expectativaR: rs.length ? Number((rs.reduce((a, b) => a + b, 0) / rs.length).toFixed(2)) : null,
    fatorLucro: somaP > 0 ? Number((somaG / somaP).toFixed(2)) : somaG > 0 ? Infinity : null,
    maiorRebaixamento: Number((dd * 100).toFixed(2)),
    maiorSequenciaGanhos: seqG,
    maiorSequenciaPerdas: seqP,
    perdasSeguidasAgora: curP,
    resultado: r2(acc.saldo - acc.saldoInicial),
  };
}

export function resultadoDoDia(acc, hojeInicioMs) {
  return r2(acc.historico.filter((x) => x.fechada * 1000 >= hojeInicioMs).reduce((s, x) => s + x.resultado, 0));
}

export function toCSV(acc) {
  const cols = [
    'id',
    'ativo',
    'lado',
    'quantidade',
    'entrada',
    'stop_inicial',
    'alvo',
    'saida_motivo',
    'desfecho',
    'resultado',
    'r',
    'aberta',
    'fechada',
    'origem',
    'cenario',
  ];
  const q = (v) => {
    const s = String(v ?? '');
    return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const iso = (t) => (t ? new Date(t * 1000).toISOString() : '');
  const rows = acc.historico.map((h) =>
    [
      h.id,
      h.symbol,
      h.lado,
      h.lotesIniciais,
      h.entrada,
      h.stopInicial,
      h.alvo,
      h.motivo,
      h.desfecho,
      h.resultado,
      h.r,
      iso(h.aberta),
      iso(h.fechada),
      h.origem,
      h.projecao?.cenario,
    ]
      .map(q)
      .join(','),
  );
  return [cols.join(','), ...rows].join('\n');
}

// Junta a cópia local com a do servidor: vale a mais recente
export function pickNewer(local, remoto) {
  if (!remoto) return local;
  if (!local) return remoto;
  return (remoto.atualizado || 0) > (local.atualizado || 0) ? remoto : local;
}

// Confere o preço ao vivo (vela em formação) sem marcar a vela como processada:
// assim a mesma vela é conferida de novo quando fechar.
export function processLive(acc, symbol, c) {
  const eventos = [];
  for (const o of acc.ordens.filter((x) => x.symbol === symbol)) {
    const d = dirOf(o.lado);
    const toca = o.tipo === 'limite' ? (d > 0 ? c.l <= o.preco : c.h >= o.preco) : d > 0 ? c.h >= o.preco : c.l <= o.preco;
    if (!toca) continue;
    acc.ordens = acc.ordens.filter((x) => x.id !== o.id);
    try {
      const p = openPosition(acc, {
        symbol,
        lado: o.lado,
        lotes: o.lotes,
        preco: o.preco,
        stop: o.stop,
        alvo: o.alvo,
        t: c.t,
        contrato: o.contrato,
        origem: o.origem,
        projecao: o.projecao,
        tf: o.tf,
      });
      p.ultimaVela = c.t - 1;
      eventos.push({ tipo: 'executada', ordem: o.id, posicao: p.id });
    } catch (e) {
      eventos.push({ tipo: 'recusada', ordem: o.id, motivo: e.message });
    }
  }
  for (const p of acc.posicoes.filter((x) => x.symbol === symbol)) {
    const d = dirOf(p.lado);
    if (d > 0 ? c.l <= p.stop : c.h >= p.stop) eventos.push({ tipo: 'fechada', ...closePosition(acc, p.id, p.stop, c.t, 'stop') });
    else if (p.alvo != null && (d > 0 ? c.h >= p.alvo : c.l <= p.alvo))
      eventos.push({ tipo: 'fechada', ...closePosition(acc, p.id, p.alvo, c.t, 'alvo') });
  }
  return eventos;
}
