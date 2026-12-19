// Cérebro: estatística do próprio histórico (não é uma IA treinando sozinha nem garantia de resultado).
// Registra contexto e desfecho de cada projeção (operação da conta demo ou cenário rastreado),
// calcula a taxa de acerto por contexto e sugere ajustes que o usuário decide aplicar.

export function createBrain() {
  return { versao: 1, registros: [], virtuais: [], atualizado: Date.now() };
}

// Contexto congelado no momento da projeção
export function contextOf(analysis, { symbol, tf, sessoes = [] } = {}) {
  return {
    symbol,
    tf,
    sessao: sessoes.length ? sessoes.join('+') : 'fora de sessão',
    vies: analysis?.confluencia?.vies || 'neutro',
    estrutura: analysis?.estrutura?.tendencia || 'indefinida',
    padroes: (analysis?.padroes || []).map((p) => p.nome),
    regras: (analysis?.regras?.disparadas || []).map((r) => r.id),
  };
}

export function record(brain, { contexto, resultado, r = null, origem, t, cenario }) {
  if (!['acerto', 'erro'].includes(resultado)) return;
  brain.registros.push({ ...contexto, resultado, r, origem, t, cenario });
  if (brain.registros.length > 5000) brain.registros = brain.registros.slice(-5000);
  brain.atualizado = Date.now();
}

// ---------- cenário favorecido rastreado como projeção virtual ----------
// Entra quando o preço toca a entrada em até `validade` velas; resolve no stop ou no alvo.
export function trackScenario(brain, { cenario, contexto, t, validade = 12 }) {
  if (!cenario || cenario.entrada == null || cenario.stop == null || cenario.alvo == null || cenario.bloqueado) return null;
  const ja = brain.virtuais.find((v) => v.contexto.symbol === contexto.symbol && v.contexto.tf === contexto.tf);
  if (ja) return null; // um rastreado por ativo e tempo gráfico de cada vez
  const v = { id: `v${t}-${contexto.symbol}-${contexto.tf}`, lado: cenario.lado, entrada: cenario.entrada, stop: cenario.stop, alvo: cenario.alvo, titulo: cenario.titulo, contexto, criado: t, ultimaVela: t, velas: 0, validade, ativa: false };
  brain.virtuais.push(v);
  brain.atualizado = Date.now();
  return v;
}

export function advanceVirtual(brain, symbol, tf, candles) {
  const fechados = [];
  for (const v of brain.virtuais.filter((x) => x.contexto.symbol === symbol && x.contexto.tf === tf)) {
    const d = v.lado === 'compra' ? 1 : -1;
    for (const c of candles) {
      if (c.t <= v.ultimaVela) continue;
      v.ultimaVela = c.t;
      if (!v.ativa) {
        v.velas++;
        if (d > 0 ? c.l <= v.entrada : c.h >= v.entrada) v.ativa = true;
        else if (v.velas >= v.validade) {
          v.expirada = true;
          break;
        }
      }
      if (v.ativa) {
        const stop = d > 0 ? c.l <= v.stop : c.h >= v.stop;
        const alvo = d > 0 ? c.h >= v.alvo : c.l <= v.alvo;
        if (stop || alvo) {
          const resultado = stop ? 'erro' : 'acerto'; // stop e alvo na mesma vela contam como erro (conservador)
          const r = stop ? -1 : Math.abs(v.alvo - v.entrada) / Math.abs(v.entrada - v.stop);
          record(brain, { contexto: v.contexto, resultado, r: Number(r.toFixed(2)), origem: 'rastreado', t: c.t, cenario: v.titulo });
          v.fim = { resultado, t: c.t };
          fechados.push(v);
          break;
        }
      }
    }
  }
  brain.virtuais = brain.virtuais.filter((v) => !v.fim && !v.expirada);
  if (fechados.length) brain.atualizado = Date.now();
  return fechados;
}

// ---------- o que aprendeu ----------
const DIMS = {
  symbol: 'Ativo',
  tf: 'Tempo gráfico',
  sessao: 'Sessão',
  vies: 'Viés',
  estrutura: 'Estrutura',
  padrao: 'Padrão de vela',
  regra: 'Regra de estudo',
};

export function stats(brain, { amostraMinima = 30 } = {}) {
  const regs = brain.registros;
  const grupos = {};
  const add = (dim, valor, r) => {
    const k = `${dim}=${valor}`;
    const g = (grupos[k] ||= { dim, nome: DIMS[dim], valor, acertos: 0, erros: 0, somaR: 0, nR: 0 });
    g[r.resultado === 'acerto' ? 'acertos' : 'erros']++;
    if (r.r != null) {
      g.somaR += r.r;
      g.nR++;
    }
  };
  for (const r of regs) {
    for (const dim of ['symbol', 'tf', 'sessao', 'vies', 'estrutura']) add(dim, r[dim], r);
    for (const p of r.padroes || []) add('padrao', p, r);
    for (const id of r.regras || []) add('regra', id, r);
  }
  const lista = Object.values(grupos).map((g) => {
    const n = g.acertos + g.erros;
    return { ...g, amostra: n, taxa: n ? g.acertos / n : null, mediaR: g.nR ? Number((g.somaR / g.nR).toFixed(2)) : null, amostraPequena: n < amostraMinima };
  });
  lista.sort((a, b) => b.amostra - a.amostra);
  const total = regs.length;
  const acertos = regs.filter((r) => r.resultado === 'acerto').length;
  return { total, acertos, erros: total - acertos, taxa: total ? acertos / total : null, porContexto: lista, amostraMinima };
}

// Sugestões (nunca aplicadas sozinhas): só com amostra mínima e resultado claramente diferente.
export function suggestions(brain, { amostraMinima = 30 } = {}) {
  const s = stats(brain, { amostraMinima });
  const out = [];
  for (const g of s.porContexto) {
    if (g.amostraPequena || g.taxa == null) continue;
    const expect = g.mediaR != null ? g.mediaR : null;
    if (expect != null && expect < 0) out.push({ tipo: 'filtrar', dim: g.dim, valor: g.valor, texto: `Em "${g.nome}: ${g.valor}", ${g.amostra} projeções tiveram resultado médio de ${String(expect).replace('.', ',')} R (taxa ${(g.taxa * 100).toFixed(0)}%). Considere filtrar os cenários nesse contexto.`, amostra: g.amostra, taxa: g.taxa });
    else if (expect != null && expect > 0.3) out.push({ tipo: 'favoravel', dim: g.dim, valor: g.valor, texto: `Em "${g.nome}: ${g.valor}", ${g.amostra} projeções tiveram resultado médio de +${String(expect).replace('.', ',')} R (taxa ${(g.taxa * 100).toFixed(0)}%). Contexto favorável no seu histórico até aqui.`, amostra: g.amostra, taxa: g.taxa });
  }
  return out.slice(0, 12);
}
