// Replay de mercado na Mesa: reproduz um dia passado vela a vela para treinar.
// Usa uma conta de replay separada (não mistura com a conta demo, o cérebro nem os Estudos).
// A leitura de cada vela vem do servidor calculada só com as velas até ela: nada do futuro aparece.
import { createAccount, sizeByRisk, openPosition, placeOrder, cancelOrder, closePosition, breakeven, processCandles, openResult, moverNiveis, moverOrdem } from './demo.js';
import { contextoBot } from './explica.js';

const LADO = { compra: 'Compra', venda: 'Venda' };
let C = null;
const R = { on: false, dados: null, k: 0, timer: null, velocidade: 1, conta: null, symbol: null, tf: null, log: [] };

export const ativo = () => R.on;
export const estado = () => R;

export async function iniciar(ctx, { dia = null } = {}) {
  C = ctx;
  const st = C.state;
  const r = await C.api(`/api/replay?symbol=${encodeURIComponent(st.symbol)}&tf=${st.tf}${dia ? `&dia=${dia}` : ''}`);
  if (!r.ok) throw new Error(r.data?.erro || 'O replay não carregou.');
  const d = r.data;
  const plat = C.plat();
  const saldo = plat.moeda === 'BRL' ? 50000 : 10000;
  Object.assign(R, { on: true, dados: d, k: d.inicio, symbol: st.symbol, tf: st.tf, conta: createAccount({ moeda: plat.moeda, saldoInicial: saldo }), log: [], velocidade: R.velocidade || 1 });
  C.onReplayStart();
  mostrar();
  return d;
}

function snapAtual() {
  const d = R.dados;
  const leitura = d.leituras[R.k - d.inicio];
  const analysis = leitura?.pronto ? { ...leitura, series: d.series } : leitura;
  return {
    symbol: R.symbol,
    tf: R.tf,
    spec: d.spec,
    candles: d.candles.slice(0, R.k + 1),
    analysis,
    status: { simulado: d.simulado, fonte: 'replay', fonteNome: 'Replay', replay: true, motivoFallback: d.motivo, mercado: { aberto: true, sessions: [], eventos: [], observacao: 'Replay de um dia passado.' } },
    narration: [],
    replay: true,
  };
}

function mostrar() {
  const snap = snapAtual();
  // ordens e posições da conta de replay andam com a vela nova
  const ev = processCandles(R.conta, R.symbol, [snap.candles.at(-1)]);
  for (const e of ev) {
    if (e.tipo === 'fechada') C.toast(`Replay: ${LADO[e.lado].toLowerCase()} ${e.desfecho} (${new Intl.NumberFormat('pt-BR', { style: 'currency', currency: R.conta.moeda }).format(e.resultado)})`, e.resultado >= 0 ? 'up' : 'down');
    if (e.tipo === 'executada') C.toast('Replay: ordem executada.', 'info');
  }
  C.onReplayStep(snap);
  desenharConta();
  renderBarra();
}

export function passo(n = 1) {
  if (!R.on) return;
  const fim = R.dados.fim;
  if (R.k >= fim) return pausar();
  R.k = Math.min(fim, R.k + n);
  mostrar();
  if (R.k >= fim) {
    pausar();
    C.toast(`Fim do replay de ${R.dados.dia}. Resultado: ${resultadoTxt()}.`, 'info');
  }
}
export function tocar() {
  if (!R.on) return;
  pausar();
  R.timer = setInterval(() => passo(1), 1000 / R.velocidade);
  renderBarra();
}
export function pausar() {
  clearInterval(R.timer);
  R.timer = null;
  renderBarra();
}
export function setVelocidade(v) {
  R.velocidade = v;
  if (R.timer) tocar();
  renderBarra();
}
export function sair({ retomar = true } = {}) {
  if (!R.on) return;
  pausar();
  R.on = false;
  R.dados = null;
  C?.onReplayEnd({ retomar });
}

const money = (v) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: R.conta?.moeda || 'USD' }).format(v);
function resultadoTxt() {
  return money(R.conta.saldo - R.conta.saldoInicial);
}

function renderBarra() {
  const bar = document.getElementById('replayBar');
  if (!bar || !R.on) return;
  const d = R.dados;
  const c = d.candles[R.k];
  const quando = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(c.t * 1000));
  document.getElementById('rpPos').textContent = `Vela ${R.k - d.inicio + 1} de ${d.fim - d.inicio + 1} · ${quando}`;
  document.getElementById('rpPlay').setAttribute('aria-pressed', String(Boolean(R.timer)));
  document.getElementById('rpPlay').textContent = R.timer ? 'Pausar' : 'Tocar';
  document.getElementById('rpVel').value = String(R.velocidade);
  document.getElementById('rpConta').textContent = `Conta de replay: ${money(R.conta.saldo)} (${resultadoTxt()})`;
  document.getElementById('rpSim').hidden = !d.simulado;
}

function desenharConta() {
  const acc = R.conta;
  const preco = R.dados.candles[R.k].c;
  const list = [];
  const marks = [];
  for (const p of acc.posicoes) {
    const r = openResult(p, preco);
    list.push({ id: p.id, tipo: 'posicao', arrastavel: true, lado: p.lado, entrada: p.entrada, stop: p.stop, alvo: p.alvo, t0: p.aberta, estado: 'ativa', pnl: r.total, rotulo: `${LADO[p.lado]} ${p.lotes} · ${money(r.total)} · ${String(r.r ?? '—').replace('.', ',')} R` });
    marks.push({ t: p.aberta, preco: p.entrada, tipo: 'entrada', lado: p.lado });
  }
  for (const o of acc.ordens) list.push({ id: o.id, tipo: 'ordem', arrastavel: true, lado: o.lado, entrada: o.preco, stop: o.stop, alvo: o.alvo, t0: o.criada, estado: 'ativa', tracejada: true, rotulo: `Ordem ${o.tipo} · ${LADO[o.lado].toLowerCase()} ${o.lotes}` });
  for (const h of acc.historico) {
    marks.push({ t: h.aberta, preco: h.entrada, tipo: 'entrada', lado: h.lado });
    marks.push({ t: h.fechada, preco: h.parciais?.at(-1)?.preco ?? h.entrada, tipo: 'saida', lado: h.lado, ok: h.resultado >= 0 });
  }
  C.chart.marks = marks;
  C.chart.setProjections(list);
}

// ---------- mesma interface da conta demo usada pela boleta e pela gaveta da Mesa ----------
const contrato = () => C.asset()?.contrato || null;
const vela = () => R.dados.candles[R.k];
export const adaptador = {
  mesaDados() {
    const acc = R.conta;
    return { acc, moeda: acc.moeda, posicoes: acc.posicoes, ordens: acc.ordens, historico: acc.historico, botLog: R.log, pareceres: [] };
  },
  resultadoPos(p) {
    return openResult(p, vela().c);
  },
  previaOrdem({ lado, tipo, preco, stop, alvo, riscoPct }) {
    const entrada = tipo === 'mercado' ? vela().c : preco;
    const ct = contrato();
    if (!(entrada > 0) || !(stop > 0)) return { erro: 'Informe o stop (e o preço da ordem pendente).' };
    if ((stop - entrada) * (lado === 'compra' ? 1 : -1) >= 0) return { erro: lado === 'compra' ? 'Na compra, o stop fica abaixo da entrada.' : 'Na venda, o stop fica acima da entrada.' };
    try {
      const lotes = sizeByRisk({ saldo: R.conta.saldo, riscoPct, entrada, stop, contrato: ct });
      const risco = Math.abs(entrada - stop) * lotes * ct.valorPorPontoPorLote;
      const ganho = alvo ? Math.abs(alvo - entrada) * lotes * ct.valorPorPontoPorLote : null;
      return { entrada, lotes, unidade: ct.unidade, risco, ganho, rr: ganho ? ganho / risco : null, moeda: R.conta.moeda, riscoTxt: money(risco), ganhoTxt: ganho != null ? money(ganho) : null, lotesTxt: String(lotes).replace('.', ','), forca: null };
    } catch (e) {
      return { erro: e.message };
    }
  },
  enviarOrdem({ lado, tipo, preco, stop, alvo, riscoPct, parecer = null }) {
    if (R.dados.simulado) throw new Error('O replay está com dados simulados: a conta de replay só opera com histórico real.');
    const pv = adaptador.previaOrdem({ lado, tipo, preco, stop, alvo, riscoPct });
    if (pv.erro) throw new Error(pv.erro);
    const a = snapAtual().analysis;
    const bot = contextoBot(a, lado, { parecer });
    const t = vela().t;
    const projecao = { entrada: pv.entrada, stop, alvo, t, tf: R.tf, cenario: 'Replay', bot };
    const item = tipo === 'mercado'
      ? openPosition(R.conta, { symbol: R.symbol, lado, lotes: pv.lotes, preco: pv.entrada, stop, alvo: alvo || null, t, contrato: contrato(), origem: 'replay', projecao, tf: R.tf })
      : placeOrder(R.conta, { symbol: R.symbol, lado, tipo, preco, lotes: pv.lotes, stop, alvo: alvo || null, t, contrato: contrato(), origem: 'replay', projecao, tf: R.tf });
    R.log.unshift({ t: Date.now(), symbol: R.symbol, tf: R.tf, texto: `${LADO[lado]} ${tipo} na vela das ${new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }).format(new Date(t * 1000))} (${bot.seguiu === 'seguiu' ? 'a favor do bot' : bot.seguiu === 'contrariou' ? 'contra o bot' : 'bot sem sinal'})`, entrou: true });
    desenharConta();
    renderBarra();
    return { item, bot };
  },
  fecharPos(id) {
    closePosition(R.conta, id, vela().c, vela().t, 'manual');
    desenharConta();
    renderBarra();
  },
  zeroAZero(id) {
    breakeven(R.conta, id);
    desenharConta();
  },
  cancelarOrdem(id) {
    cancelOrder(R.conta, id);
    desenharConta();
  },
  moverLinha(item, campo, preco) {
    if (item.tipo === 'posicao') moverNiveis(R.conta, item.id, { [campo]: preco });
    else moverOrdem(R.conta, item.id, { [campo === 'entrada' ? 'preco' : campo]: preco });
    desenharConta();
  },
  registrarParecer() {
    return null; // pareceres do replay não entram no cérebro
  },
};
