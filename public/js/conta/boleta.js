// Ordens da boleta da Mesa: prévia → envio → zero a zero, mover linhas, cancelar e fechar.
// Tudo é simulação: nenhuma ordem vai para corretora.
import { forcaSinal, contextoBot } from '../comum/explica.js';
import { LADO } from '../comum/util.js';
import { handleEvents } from './acompanhar.js';
import { sizeByRisk, openPosition, placeOrder, closePosition, breakeven, cancelOrder, moverNiveis, moverOrdem } from './demo.js';
import { updateChart } from './desenho.js';
import { app, conta, money, qty, moduloLigado, save, fmtPx, precoAtual } from './estado.js';
import { contratoDe, ctxAgora } from './operar.js';
import { renderAll } from './telas/index.js';

// Prévia da boleta: lote pelo risco, risco e ganho em moeda e em R
export function previaOrdem({ lado, tipo, preco, stop, alvo, riscoPct }) {
  const st = app.state;
  const acc = conta();
  const contrato = contratoDe(st.symbol);
  const atual = st.snap?.candles?.at(-1)?.c;
  const entrada = tipo === 'mercado' ? atual : preco;
  if (!(entrada > 0) || !(stop > 0)) return { erro: 'Informe o stop (e o preço da ordem pendente).' };
  if ((stop - entrada) * (lado === 'compra' ? 1 : -1) >= 0)
    return { erro: lado === 'compra' ? 'Na compra, o stop fica abaixo da entrada.' : 'Na venda, o stop fica acima da entrada.' };
  try {
    const lotes = sizeByRisk({ saldo: acc.saldo, riscoPct, entrada, stop, contrato });
    const risco = Math.abs(entrada - stop) * lotes * contrato.valorPorPontoPorLote;
    const ganho = alvo ? Math.abs(alvo - entrada) * lotes * contrato.valorPorPontoPorLote : null;
    return {
      entrada,
      lotes,
      unidade:
        lotes === 1
          ? contrato.unidade
          : { lote: 'lotes', contrato: 'contratos', ação: 'ações', cota: 'cotas' }[contrato.unidade] || contrato.unidade,
      risco,
      ganho,
      rr: ganho ? ganho / risco : null,
      moeda: acc.moeda,
      riscoTxt: money(risco, acc.moeda),
      ganhoTxt: ganho != null ? money(ganho, acc.moeda) : null,
      lotesTxt: qty(lotes),
      forca: st.snap?.analysis?.pronto ? forcaSinal(st.snap.analysis.confluencia.score).nivel : null,
    };
  } catch (e) {
    return { erro: e.message };
  }
}

export function enviarOrdem({ lado, tipo, preco, stop, alvo, riscoPct, parecer = null }) {
  const st = app.state;
  if (!moduloLigado('conta')) throw new Error('Ligue a Conta demo para operar (interruptor na boleta).');
  if (st.snap?.status?.simulado) throw new Error('Os dados estão simulados: a conta demo só opera com cotação real.');
  const pv = previaOrdem({ lado, tipo, preco, stop, alvo, riscoPct });
  if (pv.erro) throw new Error(pv.erro);
  const acc = conta();
  const contrato = contratoDe(st.symbol);
  const a = st.snap.analysis;
  const lastT = st.snap.candles.at(-2)?.t;
  const bot = contextoBot(a, lado, { parecer });
  const projecao = {
    riscoPct,
    saldo: acc.saldo,
    entrada: pv.entrada,
    stop,
    alvo: alvo || null,
    t: lastT,
    tf: st.tf,
    vies: a?.confluencia?.vies,
    cenario: 'Boleta da Mesa',
    regras: (a?.regras?.disparadas || []).filter((r) => r.status === 'ativa').map((r) => r.id),
    contexto: ctxAgora(lado, parecer),
    bot,
  };
  const item =
    tipo === 'mercado'
      ? openPosition(acc, {
          symbol: st.symbol,
          lado,
          lotes: pv.lotes,
          preco: pv.entrada,
          stop,
          alvo: alvo || null,
          t: Math.floor(Date.now() / 1000),
          contrato,
          origem: 'mesa',
          projecao,
          tf: st.tf,
        })
      : placeOrder(acc, {
          symbol: st.symbol,
          lado,
          tipo,
          preco,
          lotes: pv.lotes,
          stop,
          alvo: alvo || null,
          t: lastT,
          contrato,
          origem: 'mesa',
          projecao,
          tf: st.tf,
        });
  save('demo');
  app.addMsg(
    `Conta demo: ${tipo === 'mercado' ? 'posição aberta' : `ordem ${tipo} criada`} (${LADO[lado].toLowerCase()} ${qty(pv.lotes)} ${contrato.unidade} de ${st.symbol}, stop ${fmtPx(st.symbol, stop)}${alvo ? `, alvo ${fmtPx(st.symbol, alvo)}` : ''}). ${bot.seguiu === 'seguiu' ? 'A favor do bot.' : bot.seguiu === 'contrariou' ? 'Contra o bot.' : 'O bot estava sem sinal.'}`,
    'ia',
    Date.now(),
    false,
  );
  updateChart();
  renderAll();
  return { item, bot };
}

function agoraT() {
  return Math.floor(Date.now() / 1000);
}

export function fecharPos(id) {
  const acc = conta();
  const p = acc.posicoes.find((x) => x.id === id);
  const px = precoAtual(p?.symbol);
  if (px == null) throw new Error('Sem preço atual deste ativo: abra o gráfico dele para fechar.');
  handleEvents([{ tipo: 'fechada', ...closePosition(acc, id, px, agoraT(), 'manual') }], acc, app.state.platform);
  save('demo');
  updateChart();
}

export function zeroAZero(id) {
  breakeven(conta(), id);
  save('demo');
  updateChart();
  renderAll();
}

export function cancelarOrdem(id) {
  cancelOrder(conta(), id);
  save('demo');
  updateChart();
  renderAll();
}

// arrastar linhas no gráfico
export function moverLinha(item, campo, preco) {
  const acc = conta();
  if (item.tipo === 'posicao') moverNiveis(acc, item.id, { [campo]: preco });
  else moverOrdem(acc, item.id, { [campo === 'entrada' ? 'preco' : campo]: preco });
  save('demo');
  updateChart();
  renderAll();
}
