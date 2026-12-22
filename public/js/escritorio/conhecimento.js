// O que a equipe aprendeu com os seus vídeos e e-books, e como isso entra na decisão.
// Lógica pura: roda no navegador, no turno 24 h e nos testes. O texto do material nunca fica guardado, só as lições.
//
// Cada lição do catálogo sabe uma de duas coisas:
// - argumento(f, lado): diz se o gráfico de agora está a favor ou contra a operação (vira voto no debate);
// - limite: deixa a gestão de risco mais apertada (nunca mais solta) com o número que o material ensinou.
const compra = (lado) => lado === 'compra';
// valor "de alta" a favor da compra, "de baixa" a favor da venda; qualquer outro não opina
const direcao = (valor, alta, baixa) => (lado) =>
  valor === alta ? (compra(lado) ? 'favor' : 'contra') : valor === baixa ? (compra(lado) ? 'contra' : 'favor') : null;

export const LICOES = {
  tendencia: {
    titulo: 'Operar a favor da tendência',
    como: 'Compra só ganha força com estrutura de alta; venda, com estrutura de baixa.',
    peso: 14,
    argumento: (f, lado) => direcao(f.estrutura, 'alta', 'baixa')(lado),
  },
  lateral: {
    titulo: 'Cuidado com mercado lateral',
    como: 'Sem direção clara, a operação perde pontos no debate.',
    peso: 10,
    argumento: (f) => (f.estrutura === 'lateral' ? 'contra' : null),
  },
  suporte_resistencia: {
    titulo: 'Comprar no suporte e vender na resistência',
    como: 'Zona com 2 toques ou mais dá pontos para o lado certo e tira do lado errado.',
    peso: 14,
    argumento: (f, lado) => (f.toques >= 2 ? direcao(f.zona, 'suporte', 'resistencia')(lado) : null),
  },
  inversao: {
    titulo: 'Resistência rompida vira suporte (e o contrário)',
    como: 'Zona que trocou de papel e foi testada de novo dá pontos.',
    peso: 12,
    argumento: (f, lado) => (f.inversao ? direcao(f.zona, 'suporte', 'resistencia')(lado) : null),
  },
  rompimento: {
    titulo: 'Rompimento só vale com a vela fechada',
    como: 'Rompimento confirmado no fechamento dá pontos na direção dele.',
    peso: 12,
    argumento: (f, lado) => direcao(f.rompimento, 'rompimento_alta', 'rompimento_baixa')(lado),
  },
  falso_rompimento: {
    titulo: 'Falso rompimento joga para o outro lado',
    como: 'Rompeu para cima e voltou: pontos para a venda. Rompeu para baixo e voltou: pontos para a compra.',
    peso: 14,
    argumento: (f, lado) => direcao(f.rompimento, 'falso_rompimento_baixa', 'falso_rompimento_alta')(lado),
  },
  mudanca_estrutura: {
    titulo: 'Quebra e mudança de estrutura',
    como: 'BOS e CHoCH recentes dão pontos na direção deles.',
    peso: 12,
    argumento: (f, lado) =>
      /_alta$/.test(f.evento) ? (compra(lado) ? 'favor' : 'contra') : /_baixa$/.test(f.evento) ? (compra(lado) ? 'contra' : 'favor') : null,
  },
  velas: {
    titulo: 'Vela de confirmação antes de entrar',
    como: 'Martelo, engolfo, estrela e parecidos dão pontos na direção do padrão.',
    peso: 10,
    argumento: (f, lado) => direcao(f.padrao, 'alta', 'baixa')(lado),
  },
  divergencia: {
    titulo: 'Divergência entre preço e RSI',
    como: 'Divergência de alta dá pontos para a compra; de baixa, para a venda.',
    peso: 10,
    argumento: (f, lado) => direcao(f.divergencia, 'alta', 'baixa')(lado),
  },
  rsi_extremo: {
    titulo: 'Não comprar sobrecomprado nem vender sobrevendido',
    como: 'RSI acima de 70 pesa contra a compra; abaixo de 30, contra a venda.',
    peso: 12,
    argumento: (f, lado) => ((f.rsi >= 70 && compra(lado)) || (f.rsi <= 30 && !compra(lado)) ? 'contra' : null),
  },
  medias: {
    titulo: 'Médias móveis como filtro',
    como: 'Preço e média curta acima da longa ajudam a compra; abaixo, a venda.',
    peso: 8,
    argumento: (f, lado) => direcao(f.medias, 'alta', 'baixa')(lado),
  },
  volume: {
    titulo: 'Volume confirma o movimento',
    como: 'Vela com volume 1,5 vez a média dá pontos na direção dela.',
    peso: 10,
    argumento: (f, lado) => (f.volume >= 1.5 ? direcao(f.vela, 'alta', 'baixa')(lado) : null),
  },
  nao_perseguir: {
    titulo: 'Não correr atrás do preço',
    como: 'Última vela maior que 2 vezes o normal pesa contra entrar agora.',
    peso: 12,
    argumento: (f) => (f.amplitude >= 2 ? 'contra' : null),
  },
  horario: {
    titulo: 'Operar nos horários de mais movimento',
    como: 'Em moedas, ouro e índices, fora de Londres e Nova York a operação perde pontos.',
    peso: 8,
    argumento: (f) =>
      f.sessoes.length && !f.sessoes.some((s) => ['londres', 'novayork', 'b3futuros', 'b3acoes'].includes(s)) ? 'contra' : null,
  },
  noticias: {
    titulo: 'Ficar fora de notícia forte',
    como: 'Não entra contra notícia de alto impacto, e o bloqueio antes do dado sobe de 30 para 60 minutos.',
  },
  risco_por_operacao: {
    titulo: 'Risco máximo por operação',
    como: 'O risco de cada operação não passa do que o material ensina.',
    limite: { campo: 'riscoPct', aperta: Math.min, min: 0.1, max: 5, texto: (v) => `até ${num(v)}% do saldo` },
  },
  risco_retorno: {
    titulo: 'Alvo maior que o risco',
    como: 'Só entra se o alvo pagar pelo menos o que o material pede.',
    limite: { campo: 'rrMin', aperta: Math.max, min: 1, max: 3, texto: (v) => `alvo de ${num(v)} vezes o risco ou mais` },
  },
  parar_perdas: {
    titulo: 'Parar depois de perdas seguidas',
    como: 'O trader para quando chega nesse número de perdas seguidas.',
    limite: { campo: 'pausaAposPerdas', aperta: Math.min, min: 1, max: 10, inteiro: true, texto: (v) => `para com ${v} seguidas` },
  },
  perda_diaria: {
    titulo: 'Limite de perda do dia',
    como: 'O trader para quando a perda do dia chega nesse ponto.',
    limite: { campo: 'perdaDiariaMaxPct', aperta: Math.min, min: 0.5, max: 10, texto: (v) => `até ${num(v)}% no dia` },
  },
};

const num = (v) => String(v).replace('.', ',');
const AMOSTRA = 20; // operações antes de a prática poder pausar uma lição

export const conhecimentoNovo = () => ({ em: 0, materiais: [], placar: {} });

/** Limpa o que veio de fora (navegador, servidor ou estado antigo): só ids do catálogo, números no limite e nomes curtos. */
export function normalizarConhecimento(c) {
  const materiais = (Array.isArray(c?.materiais) ? c.materiais : [])
    .slice(-40)
    .map((m) => ({
      id: String(m?.id || '').replace(/[^a-z0-9]/g, '').slice(0, 24), // prettier-ignore
      nome: String(m?.nome || 'Material').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, 80), // prettier-ignore
      tipo: ['video', 'audio', 'livro', 'texto'].includes(m?.tipo) ? m.tipo : 'texto',
      em: Number(m?.em) || 0,
      palavras: Math.max(0, Math.round(Number(m?.palavras) || 0)),
      licoes: (Array.isArray(m?.licoes) ? m.licoes : [])
        .filter((l) => Object.hasOwn(LICOES, l?.id))
        .slice(0, 40)
        .map((l) => ({ id: l.id, vezes: Math.max(1, Math.round(Number(l.vezes) || 1)), ...valorDe(l) }))
        .filter((l) => !LICOES[l.id].limite || l.valor != null),
    }))
    .filter((m) => m.id && m.licoes.length);
  const placar = {};
  for (const [id, p] of Object.entries(c?.placar || {}))
    if (Object.hasOwn(LICOES, id))
      placar[id] = { n: Math.max(0, Number(p?.n) || 0), ganhos: Math.max(0, Number(p?.ganhos) || 0), somaR: Number(p?.somaR) || 0 };
  return { em: Number(c?.em) || 0, materiais, placar };
}
function valorDe(l) {
  const lim = LICOES[l.id].limite;
  const v = Number(l.valor);
  if (!lim || !Number.isFinite(v)) return {};
  const x = Math.min(lim.max, Math.max(lim.min, v));
  return { valor: lim.inteiro ? Math.round(x) : Math.round(x * 100) / 100 };
}

export const pausada = (c, id) => {
  const p = c?.placar?.[id];
  return Boolean(p && p.n >= AMOSTRA && p.somaR / p.n < -0.1);
};

/** Junta as lições de todos os materiais. Em limites, vale o mais apertado. */
export function licoesAprendidas(c) {
  const por = new Map();
  for (const m of c?.materiais || [])
    for (const l of m.licoes) {
      const a = por.get(l.id);
      if (!a) por.set(l.id, { id: l.id, vezes: l.vezes, valor: l.valor, materiais: [m.nome] });
      else {
        a.vezes += l.vezes;
        a.materiais.push(m.nome);
        const lim = LICOES[l.id].limite;
        if (lim) a.valor = lim.aperta(a.valor, l.valor);
      }
    }
  return [...por.values()].map((l) => ({ ...l, ...LICOES[l.id], pausada: pausada(c, l.id), placar: c.placar?.[l.id] || null }));
}
export const temLicao = (c, id) => (c?.materiais || []).some((m) => m.licoes.some((l) => l.id === id));

/** Regras de risco do trader com os limites do estudo: só ficam mais apertadas. */
export function cfgComEstudo(cfg, c) {
  const novo = { ...cfg };
  for (const l of licoesAprendidas(c)) if (l.limite) novo[l.limite.campo] = l.limite.aperta(cfg[l.limite.campo], l.valor);
  return novo;
}

/** O que o gráfico mostra agora, na forma que as lições consultam. */
export function fatosDoGrafico(snap) {
  const a = snap?.analysis || {};
  const velas = (snap?.candles || []).slice(0, -1); // só velas fechadas
  const ult = velas.at(-1);
  const zona = (a.zonas || []).find((z) => a.preco >= z.lo && a.preco <= z.hi);
  const vols = velas.slice(-21, -1).map((v) => v.v || 0);
  const media = vols.length ? vols.reduce((x, y) => x + y, 0) / vols.length : 0;
  const temMedias = Number.isFinite(a.ema20) && Number.isFinite(a.ema50) && Number.isFinite(a.preco);
  return {
    estrutura: a.estrutura?.tendencia || 'indefinida',
    zona: zona?.papel || 'nenhuma',
    toques: zona?.toques || 0,
    inversao: Boolean(zona?.flip),
    rompimento: a.rompimentos?.[0]?.tipo || 'nenhum',
    evento: a.estrutura?.eventos?.[0]?.tipo || 'nenhum',
    padrao: (a.padroes || []).find((p) => p.vies !== 'neutro')?.vies || 'nenhum',
    divergencia: a.divergencia?.tipo || 'nenhuma',
    rsi: a.rsi ?? 50,
    medias: !temMedias
      ? 'nenhuma'
      : a.preco > a.ema20 && a.ema20 > a.ema50
        ? 'alta'
        : a.preco < a.ema20 && a.ema20 < a.ema50
          ? 'baixa'
          : 'nenhuma',
    volume: media > 0 && ult ? (ult.v || 0) / media : 0,
    vela: ult ? (ult.c > ult.o ? 'alta' : ult.c < ult.o ? 'baixa' : 'nenhuma') : 'nenhuma',
    amplitude: ult && a.atr ? (ult.h - ult.l) / a.atr : 0,
    sessoes: (snap?.status?.mercado?.sessions || []).filter((s) => s.ativa).map((s) => s.id),
  };
}

/** O que o estudo diz desta operação: { favor: [...], contra: [...] }, cada item { id, texto, peso }. */
export function votoDoEstudo(c, snap, lado) {
  const f = fatosDoGrafico(snap);
  const out = { favor: [], contra: [] };
  for (const l of licoesAprendidas(c)) {
    if (!l.argumento || l.pausada) continue;
    const v = l.argumento(f, lado);
    if (v) out[v].push({ id: l.id, texto: `Estudo: ${l.titulo.toLowerCase()} ("${l.materiais[0]}")`, peso: l.peso });
  }
  return out;
}

/** Prática: o resultado das operações que seguiram a lição. Devolve o aviso quando ela é pausada. */
export function pontuarEstudo(c, ids, { r, resultado }) {
  const avisos = [];
  for (const id of ids || []) {
    if (!Object.hasOwn(LICOES, id)) continue;
    const antes = pausada(c, id);
    const p = (c.placar[id] = c.placar[id] || { n: 0, ganhos: 0, somaR: 0 });
    p.n++;
    if (resultado > 0) p.ganhos++;
    p.somaR = Math.round((p.somaR + (r ?? 0)) * 100) / 100;
    if (!antes && pausada(c, id))
      avisos.push(
        `Lição "${LICOES[id].titulo}" pausada: ${p.n} operações com ela perderam, em média, ${num(Math.abs(p.somaR / p.n).toFixed(2))} vez o risco.`,
      );
  }
  return avisos;
}
