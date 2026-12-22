// Metas e disciplina do trader na conta demo. Mede se você seguiu o próprio plano, NÃO o lucro:
// arriscar mais nunca aumenta a pontuação, e não há prêmio por número de operações.
import { isoWeek } from './diario.js';

export const METAS_PADRAO = { riscoMaxPct: 1, opsMaxDia: 5, perdaDiaMaxPct: 3 };

export function normalizarMetas(m = {}) {
  const n = (v, d, a, b) => (Number.isFinite(+v) ? Math.min(b, Math.max(a, +v)) : d);
  return {
    riscoMaxPct: n(m.riscoMaxPct, METAS_PADRAO.riscoMaxPct, 0.1, 5),
    opsMaxDia: Math.round(n(m.opsMaxDia, METAS_PADRAO.opsMaxDia, 1, 50)),
    perdaDiaMaxPct: n(m.perdaDiaMaxPct, METAS_PADRAO.perdaDiaMaxPct, 0.5, 20),
  };
}

const diaBrt = (tSec) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(tSec * 1000));

// risco % da operação na entrada: o que ficou guardado na hora ou, nas antigas, a conta pelo saldo inicial
export function riscoPctDe(t, saldoRef) {
  if (Number.isFinite(t.projecao?.riscoPct)) return t.projecao.riscoPct;
  const risco = Math.abs((t.entradaPlano ?? t.entrada) - (t.stopInicial ?? t.stop)) * (t.lotesIniciais ?? t.lotes) * (t.valorPonto ?? 1);
  const saldo = t.projecao?.saldo || saldoRef;
  return saldo > 0 ? Number(((risco / saldo) * 100).toFixed(2)) : null;
}

// Uma operação respeitou o plano? Stop desde a entrada, risco dentro da meta e stop nunca afastado.
export function avaliarOperacao(t, metas, { saldoRef } = {}) {
  const m = normalizarMetas(metas);
  const violacoes = [];
  const r = riscoPctDe(t, saldoRef);
  if (r != null && r > m.riscoMaxPct + 1e-9)
    violacoes.push(`risco de ${String(r).replace('.', ',')}% acima da meta de ${String(m.riscoMaxPct).replace('.', ',')}%`);
  if (t.stopAfastado) violacoes.push('stop afastado da entrada depois de abrir');
  if (t.stopInicial == null && t.stop == null) violacoes.push('operação sem stop');
  return { ok: violacoes.length === 0, violacoes, riscoPct: r };
}

// Resumo: hoje, por semana e o "ranking" das suas semanas por disciplina (não por lucro)
export function resumoDisciplina(trades, metas, { agora = Date.now(), saldoRef = 10000, abertasHoje = 0 } = {}) {
  const m = normalizarMetas(metas);
  const hoje = diaBrt(agora / 1000);
  const porDia = {};
  for (const t of trades) {
    const d = diaBrt(t.aberta);
    (porDia[d] ||= { ops: 0, resultado: 0 }).ops++;
    porDia[d].resultado += t.resultado || 0;
  }
  const semanas = {};
  for (const t of trades) {
    const w = isoWeek(t.fechada || t.aberta);
    const s = (semanas[w] ||= { semana: w, ops: 0, respeitadas: 0, violacoes: {}, diasAcima: new Set() });
    s.ops++;
    const a = avaliarOperacao(t, m, { saldoRef });
    if (a.ok) s.respeitadas++;
    for (const v of a.violacoes) {
      const k = v.replace(/ de [\d,]+% acima/, ' acima');
      s.violacoes[k] = (s.violacoes[k] || 0) + 1;
    }
    const d = diaBrt(t.aberta);
    if (porDia[d].ops > m.opsMaxDia) s.diasAcima.add(d);
  }
  const lista = Object.values(semanas)
    .map((s) => ({
      semana: s.semana,
      ops: s.ops,
      respeitadas: s.respeitadas,
      pct: s.ops ? s.respeitadas / s.ops : null,
      diasAcimaDoLimite: s.diasAcima.size,
      violacoes: Object.entries(s.violacoes).map(([texto, n]) => ({ texto, n })),
    }))
    .sort((a, b) => b.semana.localeCompare(a.semana));
  // ranking: mais disciplina primeiro; empate = menos dias acima do limite de operações. Lucro não entra.
  const ranking = [...lista]
    .filter((s) => s.ops >= 3)
    .sort((a, b) => b.pct - a.pct || a.diasAcimaDoLimite - b.diasAcimaDoLimite || b.semana.localeCompare(a.semana));
  const h = porDia[hoje] || { ops: 0, resultado: 0 };
  const opsHoje = h.ops + abertasHoje;
  const perdaHojePct = h.resultado < 0 ? (-h.resultado / saldoRef) * 100 : 0;
  return {
    metas: m,
    hoje: {
      ops: opsHoje,
      resultado: h.resultado,
      perdaPct: Number(perdaHojePct.toFixed(2)),
      opsRestantes: Math.max(0, m.opsMaxDia - opsHoje),
      parar: opsHoje >= m.opsMaxDia || perdaHojePct >= m.perdaDiaMaxPct,
    },
    semanas: lista,
    ranking,
  };
}

// Aviso da boleta antes de enviar (não bloqueia: a decisão é do trader)
export function avisoBoleta({ riscoPct, metas, hoje }) {
  const m = normalizarMetas(metas);
  const avisos = [];
  if (riscoPct > m.riscoMaxPct + 1e-9)
    avisos.push(`Risco de ${String(riscoPct).replace('.', ',')}% acima da sua meta de ${String(m.riscoMaxPct).replace('.', ',')}%.`);
  if (hoje && hoje.ops >= m.opsMaxDia) avisos.push(`Você já fez ${hoje.ops} operações hoje (meta: até ${m.opsMaxDia}).`);
  if (hoje && hoje.perdaPct >= m.perdaDiaMaxPct)
    avisos.push(
      `A perda do dia (${String(hoje.perdaPct).replace('.', ',')}%) passou da sua meta de ${String(m.perdaDiaMaxPct).replace('.', ',')}%: a meta diz para parar hoje.`,
    );
  return avisos;
}
