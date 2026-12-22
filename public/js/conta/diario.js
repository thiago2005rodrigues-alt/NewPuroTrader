// Diário de operações: notas, etiquetas e relatório semanal (lógica pura).

// Semana ISO (segunda a domingo) no fuso de Brasília: "2026-W51"
export function isoWeek(tSec) {
  const d = new Date((tSec - 3 * 3600) * 1000); // desloca para o horário de Brasília
  const day = (d.getUTCDay() + 6) % 7; // 0 = segunda
  const thursday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day + 3));
  const firstThursday = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 4));
  const week = 1 + Math.round(((thursday - firstThursday) / 86400e3 - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7);
  return `${thursday.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

export function parseTags(text) {
  return [
    ...new Set(
      String(text || '')
        .split(/[,;#]/)
        .map((t) => t.trim().toLowerCase())
        .filter((t) => t && t.length <= 30),
    ),
  ].slice(0, 10);
}

export function setNote(diario, tradeId, { nota, etiquetas }) {
  const d = { ...(diario || { versao: 1, notas: {} }) };
  d.notas = { ...(d.notas || {}) };
  const n = String(nota || '').slice(0, 2000);
  const e = Array.isArray(etiquetas) ? etiquetas : parseTags(etiquetas);
  if (!n && !e.length) delete d.notas[tradeId];
  else d.notas[tradeId] = { nota: n, etiquetas: e, editado: Date.now() };
  d.atualizado = Date.now();
  return d;
}

// trades: [{ id, symbol, resultado, r, fechada, moeda, desfecho }]
export function weeklyReport(trades, diario) {
  const notas = diario?.notas || {};
  const semanas = {};
  for (const t of trades) {
    if (!t.fechada) continue;
    const w = isoWeek(t.fechada);
    const s = (semanas[w] ||= {
      semana: w,
      operacoes: 0,
      ganhos: 0,
      perdas: 0,
      resultado: {},
      somaR: 0,
      nR: 0,
      melhor: null,
      pior: null,
      etiquetas: {},
      porAtivo: {},
    });
    s.operacoes++;
    if (t.resultado > 0) s.ganhos++;
    else if (t.resultado < 0) s.perdas++;
    s.resultado[t.moeda] = Math.round(((s.resultado[t.moeda] || 0) + t.resultado) * 100) / 100;
    if (t.r != null) {
      s.somaR += t.r;
      s.nR++;
    }
    if (t.r != null && (!s.melhor || t.r > s.melhor.r)) s.melhor = t;
    if (t.r != null && (!s.pior || t.r < s.pior.r)) s.pior = t;
    s.porAtivo[t.symbol] = (s.porAtivo[t.symbol] || 0) + 1;
    for (const e of notas[t.id]?.etiquetas || []) {
      const x = (s.etiquetas[e] ||= { n: 0, somaR: 0 });
      x.n++;
      x.somaR += t.r || 0;
    }
  }
  return Object.values(semanas)
    .map((s) => ({
      ...s,
      acerto: s.operacoes ? s.ganhos / s.operacoes : null,
      mediaR: s.nR ? Math.round((s.somaR / s.nR) * 100) / 100 : null,
      etiquetas: Object.entries(s.etiquetas)
        .map(([nome, x]) => ({ nome, n: x.n, mediaR: Math.round((x.somaR / x.n) * 100) / 100 }))
        .sort((a, b) => b.n - a.n),
    }))
    .sort((a, b) => b.semana.localeCompare(a.semana));
}
