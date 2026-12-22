// Replay de mercado na Mesa: reproduz um dia passado vela a vela para treinar.
// Usa uma conta de replay separada (não mistura com a conta demo, o cérebro nem os Estudos).
// A leitura de cada vela vem do servidor calculada só com as velas até ela: nada do futuro aparece.
import { contextoBot } from '../comum/explica.js';
import { LADO } from '../comum/util.js';
import {
  createAccount,
  processCandles,
  openResult,
  sizeByRisk,
  openPosition,
  placeOrder,
  closePosition,
  breakeven,
  cancelOrder,
  moverNiveis,
  moverOrdem,
} from '../conta/demo.js';

let app = null;
const replay = { on: false, dados: null, k: 0, timer: null, velocidade: 1, conta: null, symbol: null, tf: null, log: [] };
export const ativo = () => replay.on;
export const estado = () => replay;

export async function iniciar(ctx, { dia = null } = {}) {
  app = ctx;
  const st = app.state;
  const r = await app.api(`/api/replay?symbol=${encodeURIComponent(st.symbol)}&tf=${st.tf}${dia ? `&dia=${dia}` : ''}`);
  if (!r.ok) throw new Error(r.data?.erro || 'O replay não carregou.');
  const d = r.data;
  const plat = app.plat();
  const saldo = plat.moeda === 'BRL' ? 50000 : 10000;
  Object.assign(replay, {
    on: true,
    dados: d,
    k: d.inicio,
    symbol: st.symbol,
    tf: st.tf,
    conta: createAccount({ moeda: plat.moeda, saldoInicial: saldo }),
    log: [],
    velocidade: replay.velocidade || 1,
  });
  app.onReplayStart();
  mostrar();
  return d;
}

function snapAtual() {
  const d = replay.dados;
  const leitura = d.leituras[replay.k - d.inicio];
  const analysis = leitura?.pronto ? { ...leitura, series: d.series } : leitura;
  return {
    symbol: replay.symbol,
    tf: replay.tf,
    spec: d.spec,
    candles: d.candles.slice(0, replay.k + 1),
    analysis,
    status: {
      simulado: d.simulado,
      fonte: 'replay',
      fonteNome: 'Replay',
      replay: true,
      motivoFallback: d.motivo,
      mercado: { aberto: true, sessions: [], eventos: [], observacao: 'Replay de um dia passado.' },
    },
    narration: [],
    replay: true,
  };
}

function mostrar() {
  const snap = snapAtual();
  // ordens e posições da conta de replay andam com a vela nova
  const ev = processCandles(replay.conta, replay.symbol, [snap.candles.at(-1)]);
  for (const e of ev) {
    if (e.tipo === 'fechada')
      app.toast(
        `Replay: ${LADO[e.lado].toLowerCase()} ${e.desfecho} (${new Intl.NumberFormat('pt-BR', { style: 'currency', currency: replay.conta.moeda }).format(e.resultado)})`,
        e.resultado >= 0 ? 'up' : 'down',
      );
    if (e.tipo === 'executada') app.toast('Replay: ordem executada.', 'info');
  }
  app.onReplayStep(snap);
  desenharConta();
  renderBarra();
}

export function passo(n = 1) {
  if (!replay.on) return;
  const fim = replay.dados.fim;
  if (replay.k >= fim) return pausar();
  replay.k = Math.min(fim, replay.k + n);
  mostrar();
  if (replay.k >= fim) {
    pausar();
    app.toast(`Fim do replay de ${replay.dados.dia}. Resultado: ${resultadoTxt()}.`, 'info');
  }
}

export function tocar() {
  if (!replay.on) return;
  pausar();
  replay.timer = setInterval(() => passo(1), 1000 / replay.velocidade);
  renderBarra();
}

export function pausar() {
  clearInterval(replay.timer);
  replay.timer = null;
  renderBarra();
}

export function setVelocidade(v) {
  replay.velocidade = v;
  if (replay.timer) tocar();
  renderBarra();
}

export function sair({ retomar = true } = {}) {
  if (!replay.on) return;
  pausar();
  replay.on = false;
  replay.dados = null;
  app?.onReplayEnd({ retomar });
}

const money = (v) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: replay.conta?.moeda || 'USD' }).format(v);

function resultadoTxt() {
  return money(replay.conta.saldo - replay.conta.saldoInicial);
}

function renderBarra() {
  const bar = document.getElementById('replayBar');
  if (!bar || !replay.on) return;
  const d = replay.dados;
  const c = d.candles[replay.k];
  const quando = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(c.t * 1000));
  document.getElementById('rpPos').textContent = `Vela ${replay.k - d.inicio + 1} de ${d.fim - d.inicio + 1} · ${quando}`;
  document.getElementById('rpPlay').setAttribute('aria-pressed', String(Boolean(replay.timer)));
  document.getElementById('rpPlay').textContent = replay.timer ? 'Pausar' : 'Tocar';
  document.getElementById('rpVel').value = String(replay.velocidade);
  document.getElementById('rpConta').textContent = `Conta de replay: ${money(replay.conta.saldo)} (${resultadoTxt()})`;
  document.getElementById('rpSim').hidden = !d.simulado;
}

function desenharConta() {
  const acc = replay.conta;
  const preco = replay.dados.candles[replay.k].c;
  const list = [];
  const marks = [];
  for (const p of acc.posicoes) {
    const r = openResult(p, preco);
    list.push({
      id: p.id,
      tipo: 'posicao',
      arrastavel: true,
      lado: p.lado,
      entrada: p.entrada,
      stop: p.stop,
      alvo: p.alvo,
      t0: p.aberta,
      estado: 'ativa',
      pnl: r.total,
      rotulo: `${LADO[p.lado]} ${p.lotes} · ${money(r.total)} · ${String(r.r ?? '—').replace('.', ',')} R`,
    });
    marks.push({ t: p.aberta, preco: p.entrada, tipo: 'entrada', lado: p.lado });
  }
  for (const o of acc.ordens)
    list.push({
      id: o.id,
      tipo: 'ordem',
      arrastavel: true,
      lado: o.lado,
      entrada: o.preco,
      stop: o.stop,
      alvo: o.alvo,
      t0: o.criada,
      estado: 'ativa',
      tracejada: true,
      rotulo: `Ordem ${o.tipo} · ${LADO[o.lado].toLowerCase()} ${o.lotes}`,
    });
  for (const h of acc.historico) {
    marks.push({ t: h.aberta, preco: h.entrada, tipo: 'entrada', lado: h.lado });
    marks.push({ t: h.fechada, preco: h.parciais?.at(-1)?.preco ?? h.entrada, tipo: 'saida', lado: h.lado, ok: h.resultado >= 0 });
  }
  app.chart.marks = marks;
  app.chart.setProjections(list);
}

// ---------- mesma interface da conta demo usada pela boleta e pela gaveta da Mesa ----------
const contrato = () => app.asset()?.contrato || null;

const vela = () => replay.dados.candles[replay.k];

export const adaptador = {
  mesaDados() {
    const acc = replay.conta;
    return {
      acc,
      moeda: acc.moeda,
      posicoes: acc.posicoes,
      ordens: acc.ordens,
      historico: acc.historico,
      botLog: replay.log,
      pareceres: [],
    };
  },
  resultadoPos(p) {
    return openResult(p, vela().c);
  },
  previaOrdem({ lado, tipo, preco, stop, alvo, riscoPct }) {
    const entrada = tipo === 'mercado' ? vela().c : preco;
    const ct = contrato();
    if (!(entrada > 0) || !(stop > 0)) return { erro: 'Informe o stop (e o preço da ordem pendente).' };
    if ((stop - entrada) * (lado === 'compra' ? 1 : -1) >= 0)
      return { erro: lado === 'compra' ? 'Na compra, o stop fica abaixo da entrada.' : 'Na venda, o stop fica acima da entrada.' };
    try {
      const lotes = sizeByRisk({ saldo: replay.conta.saldo, riscoPct, entrada, stop, contrato: ct });
      const risco = Math.abs(entrada - stop) * lotes * ct.valorPorPontoPorLote;
      const ganho = alvo ? Math.abs(alvo - entrada) * lotes * ct.valorPorPontoPorLote : null;
      return {
        entrada,
        lotes,
        unidade: ct.unidade,
        risco,
        ganho,
        rr: ganho ? ganho / risco : null,
        moeda: replay.conta.moeda,
        riscoTxt: money(risco),
        ganhoTxt: ganho != null ? money(ganho) : null,
        lotesTxt: String(lotes).replace('.', ','),
        forca: null,
      };
    } catch (e) {
      return { erro: e.message };
    }
  },
  enviarOrdem({ lado, tipo, preco, stop, alvo, riscoPct, parecer = null }) {
    if (replay.dados.simulado) throw new Error('O replay está com dados simulados: a conta de replay só opera com histórico real.');
    const pv = adaptador.previaOrdem({ lado, tipo, preco, stop, alvo, riscoPct });
    if (pv.erro) throw new Error(pv.erro);
    const a = snapAtual().analysis;
    const bot = contextoBot(a, lado, { parecer });
    const t = vela().t;
    const projecao = { entrada: pv.entrada, stop, alvo, t, tf: replay.tf, cenario: 'Replay', bot };
    const item =
      tipo === 'mercado'
        ? openPosition(replay.conta, {
            symbol: replay.symbol,
            lado,
            lotes: pv.lotes,
            preco: pv.entrada,
            stop,
            alvo: alvo || null,
            t,
            contrato: contrato(),
            origem: 'replay',
            projecao,
            tf: replay.tf,
          })
        : placeOrder(replay.conta, {
            symbol: replay.symbol,
            lado,
            tipo,
            preco,
            lotes: pv.lotes,
            stop,
            alvo: alvo || null,
            t,
            contrato: contrato(),
            origem: 'replay',
            projecao,
            tf: replay.tf,
          });
    replay.log.unshift({
      t: Date.now(),
      symbol: replay.symbol,
      tf: replay.tf,
      texto: `${LADO[lado]} ${tipo} na vela das ${new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }).format(new Date(t * 1000))} (${bot.seguiu === 'seguiu' ? 'a favor do bot' : bot.seguiu === 'contrariou' ? 'contra o bot' : 'bot sem sinal'})`,
      entrou: true,
    });
    desenharConta();
    renderBarra();
    return { item, bot };
  },
  fecharPos(id) {
    closePosition(replay.conta, id, vela().c, vela().t, 'manual');
    desenharConta();
    renderBarra();
  },
  zeroAZero(id) {
    breakeven(replay.conta, id);
    desenharConta();
  },
  cancelarOrdem(id) {
    cancelOrder(replay.conta, id);
    desenharConta();
  },
  moverLinha(item, campo, preco) {
    if (item.tipo === 'posicao') moverNiveis(replay.conta, item.id, { [campo]: preco });
    else moverOrdem(replay.conta, item.id, { [campo === 'entrada' ? 'preco' : campo]: preco });
    desenharConta();
  },
  registrarParecer() {
    return null; // pareceres do replay não entram no cérebro
  },
};
