// Quem aparece em cada TV das salas: uma operação por TV, da mais nova para a mais antiga.
// Sobrou TV? Mostra quem está analisando. Tem operação demais? As TVs revezam.
import { LADO } from '../../comum/util.js';
import { openResult } from '../../conta/demo.js';
import { descansando, minutosDescanso } from '../equipe.js';
import { estado, fmtMoeda, tradersDoAndar } from '../estado.js';
import { fmtPx } from './util.js';

export const N_TVS = 5;
const REVEZA = 10e3;

const velasDe = (symbol, tf) => (estado.snaps.get(`${symbol}|${tf}`)?.snap.candles || []).slice(-48);

export function montarTeloes(now = Date.now()) {
  const traders = tradersDoAndar().filter((t) => t.fonte !== 'mt5');
  const base = (t, symbol, tf) => ({ id: t.id, nome: t.nome, cor: t.cor, symbol, tf, velas: velasDe(symbol, tf) });
  const px = fmtPx;
  const ops = traders.flatMap((t) => [
    ...t.conta.posicoes.map((p) => {
      const b = base(t, p.symbol, p.tf);
      const agora = b.velas.at(-1)?.c;
      const r = agora != null ? openResult(p, agora).total || 0 : null; // || 0: sem "-0,00"
      return {
        ...b,
        tipo: 'aberta',
        em: p.aberta,
        lado: p.lado,
        titulo: `${LADO[p.lado].toUpperCase()} ${p.symbol}`,
        valor: r == null ? '—' : fmtMoeda(r, t.conta.moeda, true),
        positivo: r ? r > 0 : null,
        nova: now / 1000 - p.aberta < 180,
        niveis: { entrada: p.entrada, stop: p.stop, alvo: p.alvo },
        rodape: `Entrou em ${px(p.symbol, p.entrada)}${p.alvo != null ? ` · alvo ${px(p.symbol, p.alvo)}` : ''}`,
      };
    }),
    ...t.conta.ordens.map((o) => ({
      ...base(t, o.symbol, o.tf),
      tipo: 'ordem',
      em: o.criada || 0,
      lado: o.lado,
      titulo: `${LADO[o.lado].toUpperCase()} ${o.symbol}`,
      valor: `em ${px(o.symbol, o.preco)}`,
      positivo: null,
      nova: false,
      niveis: { entrada: o.preco, stop: o.stop, alvo: o.alvo },
      rodape: 'Esperando o preço chegar',
    })),
  ]);
  // posição aberta vem antes de ordem parada; dentro de cada grupo, a mais nova primeiro
  ops.sort((a, b) => (a.tipo === 'ordem') - (b.tipo === 'ordem') || b.em - a.em);
  const operando = new Set(ops.map((o) => o.id));
  const livres = traders
    .filter((t) => !operando.has(t.id))
    .map((t) => ({
      ...base(t, t.symbol, t.tf),
      tipo: 'livre',
      titulo: `${t.symbol} ${t.tf}`,
      valor: descansando(t, now) ? `Descanso, ${minutosDescanso(t, now)} min` : t.ligado === false ? 'Fora da mesa' : 'Analisando',
      positivo: null,
      rodape: 'Esperando um sinal',
    }));
  const todas = [...ops, ...(ops.length < N_TVS ? livres.slice(0, N_TVS - ops.length) : [])];
  const paginas = Math.max(1, Math.ceil(todas.length / N_TVS));
  const p = Math.floor(now / REVEZA) % paginas;
  return todas.slice(p * N_TVS, (p + 1) * N_TVS);
}
