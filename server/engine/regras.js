// Aplica as regras de estudo sobre a análise.
// - Regras "ativa": viram fatores da confluência (com a fonte no porquê) ou filtros que bloqueiam cenários.
// - Regras "em teste": aparecem só como observação e NÃO mudam a pontuação.
// - Regras "descartada": ignoradas.
import { marketStatus } from './sessions.js';

const SESS_ORDER = ['asia', 'londres', 'novayork', 'b3futuros', 'b3acoes'];

// Monta os valores que as condições podem consultar
export function contexto(analysis, { candles = [], assetClass = 'fx', date = new Date(), status } = {}) {
  const a = analysis;
  const preco = a.preco;
  const zona = a.zonas?.find((z) => preco >= z.lo && preco <= z.hi) || null;
  const last = candles.at(-1);
  const vols = candles.slice(-21, -1).map((c) => c.v || 0);
  const media = vols.length ? vols.reduce((x, y) => x + y, 0) / vols.length : 0;
  const mkt = status || marketStatus(assetClass, date);
  const abertas = (mkt.sessions || []).filter((s) => s.ativa);
  const fav = a.cenarios?.find((c) => c.favorecido && c.rr != null);
  const desde = abertas.length ? Math.min(...abertas.map((s) => minutesSinceOpen(s.id, date))) : null;
  return {
    estrutura: a.estrutura?.tendencia || 'indefinida',
    vies: a.confluencia?.vies || 'neutro',
    em_zona: zona ? zona.papel : 'nenhuma',
    zona_toques: zona ? zona.toques : 0,
    zona_inversao: Boolean(zona?.flip),
    rompimento: a.rompimentos?.[0]?.tipo || 'nenhum',
    evento_estrutura: a.estrutura?.eventos?.[0]?.tipo || 'nenhum',
    padrao_vies: a.padroes?.find((p) => p.vies !== 'neutro')?.vies || (a.padroes?.length ? 'neutro' : 'nenhum'),
    padrao: (a.padroes || []).map((p) => p.nome),
    rsi: a.rsi ?? 50,
    divergencia: a.divergencia?.tipo || 'nenhuma',
    preco_vs_ema20: preco >= a.ema20 ? 'acima' : 'abaixo',
    ema20_vs_ema50: a.ema20 >= a.ema50 ? 'acima' : 'abaixo',
    sessao: abertas.map((s) => s.id).sort((x, y) => SESS_ORDER.indexOf(x) - SESS_ORDER.indexOf(y)),
    minutos_desde_abertura: desde ?? 9999,
    mercado_aberto: Boolean(mkt.aberto),
    volume_relativo: media > 0 && last ? (last.v || 0) / media : 1,
    rr_cenario: fav?.rr ?? 0,
    amplitude_atr: last && a.atr ? (last.h - last.l) / a.atr : 0,
  };
}

// minutos desde a abertura de uma sessão (horário local da praça)
const OPEN = {
  asia: ['Asia/Tokyo', 540],
  londres: ['Europe/London', 480],
  novayork: ['America/New_York', 480],
  b3futuros: ['America/Sao_Paulo', 540],
  b3acoes: ['America/Sao_Paulo', 600],
};
const FMT_HM = new Map();
function minutesSinceOpen(id, date) {
  const [tz, abre] = OPEN[id] || [];
  if (!tz) return 9999;
  let f = FMT_HM.get(tz);
  if (!f) FMT_HM.set(tz, (f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', hour: '2-digit', minute: '2-digit' })));
  const p = Object.fromEntries(f.formatToParts(date).map((x) => [x.type, x.value]));
  return +p.hour * 60 + +p.minute - abre;
}

export function avalia(cond, ctx) {
  return cond.todos.every(({ campo, op, valor }) => {
    const v = ctx[campo];
    switch (op) {
      case 'igual':
        return v === valor;
      case 'diferente':
        return v !== valor;
      case 'maior':
        return v > valor;
      case 'menor':
        return v < valor;
      case 'maior_igual':
        return v >= valor;
      case 'menor_igual':
        return v <= valor;
      case 'em':
        return Array.isArray(valor) && (Array.isArray(v) ? v.some((x) => valor.includes(x)) : valor.includes(v));
      case 'contem':
        return Array.isArray(v) ? v.includes(valor) : String(v).includes(String(valor));
      default:
        return false;
    }
  });
}

const fonteTexto = (f, r) => {
  if (!f) return 'fonte não encontrada';
  const ref = r.minuto ? ` (min ${r.minuto})` : r.pagina ? ` (p. ${r.pagina})` : '';
  return `${f.autor}, ${f.titulo}${ref}${f.exemplo || r.exemplo ? ' · exemplo' : ''}`;
};

// Devolve uma cópia da análise com as regras aplicadas.
export function applyRules(analysis, biblioteca, opts = {}) {
  if (!analysis?.pronto || !biblioteca?.regras?.length) return analysis;
  const fontes = new Map((biblioteca.fontes || []).map((f) => [f.id, f]));
  const ctx = contexto(analysis, opts);
  const a = {
    ...analysis,
    confluencia: { ...analysis.confluencia, fatores: [...analysis.confluencia.fatores] },
    cenarios: analysis.cenarios.map((c) => ({ ...c })),
  };
  const disparadas = [];
  const observacoes = [];
  const filtros = [];
  for (const r of biblioteca.regras) {
    if (r.status === 'descartada') continue;
    let ok = false;
    try {
      ok = avalia(r.condicao, ctx);
    } catch {
      ok = false;
    }
    if (!ok) continue;
    const fonte = fonteTexto(fontes.get(r.fonte_id), r);
    disparadas.push({ id: r.id, status: r.status, efeito: r.efeito.tipo });
    if (r.status === 'em teste') {
      observacoes.push({ regra: r.id, texto: r.descricao, fonte, efeito: r.efeito });
      continue;
    }
    if (r.efeito.tipo === 'confluencia') {
      a.confluencia.fatores.push({
        peso: r.efeito.direcao === 'alta' ? r.peso : -r.peso,
        texto: `${r.descricao} (fonte: ${fonte})`,
        regra: r.id,
      });
    } else {
      filtros.push({ regra: r.id, bloqueia: r.efeito.bloqueia, texto: r.descricao, fonte });
    }
  }
  // pontuação recalculada só com fatores (base + regras ativas)
  const score = Math.max(
    -100,
    Math.min(
      100,
      a.confluencia.fatores.reduce((s, f) => s + f.peso, 0),
    ),
  );
  const vies = score >= 25 ? 'comprador' : score <= -25 ? 'vendedor' : 'neutro';
  a.confluencia = { ...a.confluencia, score, vies };
  for (const c of a.cenarios) {
    const f = filtros.find((x) => x.bloqueia === 'todos' || x.bloqueia === c.lado);
    if (f && c.lado !== 'aguardar') {
      c.bloqueado = { regra: f.regra, texto: `Bloqueado pela regra: ${f.texto} (fonte: ${f.fonte})` };
      c.favorecido = false;
    } else if (c.lado !== 'aguardar') {
      c.favorecido = (c.lado === 'compra' && vies === 'comprador') || (c.lado === 'venda' && vies === 'vendedor');
    }
  }
  const espera = a.cenarios.find((c) => c.lado === 'aguardar');
  if (espera) espera.favorecido = !a.cenarios.some((c) => c.favorecido && c.lado !== 'aguardar');
  a.regras = { disparadas, observacoes, filtros };
  return a;
}
