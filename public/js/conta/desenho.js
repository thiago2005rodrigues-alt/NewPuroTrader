// Desenha no gráfico as posições, as ordens, as últimas operações e o cenário favorecido.
import { LADO } from '../comum/util.js';
import { openResult } from './demo.js';
import { app, dados, moduloLigado, qty, money } from './estado.js';

// ---------- gráfico ----------
export function updateChart() {
  const st = app.state;
  const list = [];
  const sym = st.symbol;
  const acc = dados.demo.contas[st.platform];
  const preco = st.snap?.candles?.at(-1)?.c;
  const mesa = st.view === 'mesa';
  const marks = [];
  if (moduloLigado('projecoes') || mesa) {
    for (const p of acc?.posicoes.filter((x) => x.symbol === sym) || []) {
      const r = preco != null ? openResult(p, preco) : null;
      list.push({
        id: p.id,
        tipo: 'posicao',
        arrastavel: mesa,
        lado: p.lado,
        entrada: p.entrada,
        stop: p.stop,
        alvo: p.alvo,
        t0: p.projecao.t ?? p.aberta,
        estado: 'ativa',
        pnl: r?.total ?? null,
        rotulo: `${LADO[p.lado]} ${qty(p.lotes)} · ${r ? `${money(r.total, acc.moeda)} · ${String(r.r ?? '—').replace('.', ',')} R` : ''}`,
      });
      marks.push({ t: p.aberta, preco: p.entrada, tipo: 'entrada', lado: p.lado });
    }
    for (const o of acc?.ordens.filter((x) => x.symbol === sym) || [])
      list.push({
        id: o.id,
        tipo: 'ordem',
        arrastavel: mesa,
        lado: o.lado,
        entrada: o.preco,
        stop: o.stop,
        alvo: o.alvo,
        t0: o.criada,
        estado: 'ativa',
        tracejada: true,
        rotulo: `Ordem ${o.tipo} · ${LADO[o.lado].toLowerCase()} ${qty(o.lotes)}`,
      });
    for (const h of (acc?.historico || []).filter((x) => x.symbol === sym).slice(-20)) {
      marks.push({ t: h.aberta, preco: h.entrada, tipo: 'entrada', lado: h.lado });
      const saida = h.parciais?.at(-1)?.preco ?? h.entrada;
      marks.push({ t: h.fechada, preco: saida, tipo: 'saida', lado: h.lado, ok: h.resultado >= 0 });
    }
    for (const h of (acc?.historico || []).filter((x) => x.symbol === sym).slice(-3)) {
      list.push({
        lado: h.lado,
        entrada: h.projecao.entrada,
        stop: h.stopInicial,
        alvo: h.alvo,
        t0: h.projecao.t ?? h.aberta,
        t1: h.fechada,
        estado: h.motivo,
        destaque: dados.review === h.id,
        rotulo: `${h.desfecho} · ${money(h.resultado, acc.moeda)}${h.r != null ? ` · ${String(h.r).replace('.', ',')} R` : ''}`,
      });
    }
    for (const v of dados.brain.virtuais.filter((x) => !x.parecerId && x.contexto.symbol === sym && x.contexto.tf === st.tf))
      list.push({
        lado: v.lado,
        entrada: v.entrada,
        stop: v.stop,
        alvo: v.alvo,
        t0: v.criado,
        estado: 'virtual',
        tracejada: true,
        rotulo: `Rastreado pelo cérebro${v.ativa ? ' · em andamento' : ' · aguardando entrada'}`,
      });
    const fav = st.snap?.analysis?.cenarios?.find((c) => c.favorecido && c.entrada != null && !c.bloqueado);
    if (fav && !list.some((x) => x.estado === 'virtual'))
      list.push({
        lado: fav.lado,
        entrada: fav.entrada,
        stop: fav.stop,
        alvo: fav.alvo,
        t0: st.snap.candles.at(-2)?.t,
        estado: 'virtual',
        tracejada: true,
        rotulo: `Cenário favorecido · ${fav.titulo}`,
      });
  }
  app.chart.marks = marks;
  app.chart.setProjections(list);
  app.onTrading?.();
}
