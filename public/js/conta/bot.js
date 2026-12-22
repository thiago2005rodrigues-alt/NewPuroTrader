// Bot da conta demo: decide, com regras simples e explicadas, se entra no cenário favorecido.
// Só simula. Nunca envia ordem a corretora real.
import { forcaSinal, rrTexto } from '../comum/explica.js';
import { metrics, resultadoDoDia } from './demo.js';

export const BOT_PADRAO = {
  pontuacaoMin: 35,
  riscoPct: 1,
  maxPosicoes: 2,
  horaInicio: '09:00',
  horaFim: '17:30',
  pausaAposPerdas: 3,
  perdaDiariaMaxPct: 3,
  soRegrasAtivas: false,
  rrMin: 1.5,
};

export function normalizeBot(raw = {}) {
  const n = (v, d, a, b) => (Number.isFinite(+v) ? Math.min(b, Math.max(a, +v)) : d);
  const h = (v, d) => (/^\d{2}:\d{2}$/.test(v || '') ? v : d);
  return {
    pontuacaoMin: n(raw.pontuacaoMin, BOT_PADRAO.pontuacaoMin, 0, 100),
    riscoPct: n(raw.riscoPct, BOT_PADRAO.riscoPct, 0.1, 5),
    maxPosicoes: Math.round(n(raw.maxPosicoes, BOT_PADRAO.maxPosicoes, 1, 10)),
    horaInicio: h(raw.horaInicio, BOT_PADRAO.horaInicio),
    horaFim: h(raw.horaFim, BOT_PADRAO.horaFim),
    pausaAposPerdas: Math.round(n(raw.pausaAposPerdas, BOT_PADRAO.pausaAposPerdas, 1, 20)),
    perdaDiariaMaxPct: n(raw.perdaDiariaMaxPct, BOT_PADRAO.perdaDiariaMaxPct, 0.1, 20),
    soRegrasAtivas: Boolean(raw.soRegrasAtivas),
    rrMin: n(raw.rrMin, BOT_PADRAO.rrMin, 1, 10),
  };
}

// Devolve { entrar: bool, motivo, cenario? }. `agora` = "HH:MM" no horário de Brasília.
export function decide({ analysis, conta, cfg, symbol, agora, hojeInicioMs, mercadoAberto = true }) {
  const c = normalizeBot(cfg);
  const no = (motivo) => ({ entrar: false, motivo });
  if (!analysis?.pronto) return no('Análise ainda não está pronta.');
  if (!mercadoAberto) return no('Mercado fechado para este ativo.');
  if (agora < c.horaInicio || agora > c.horaFim) return no(`Fora do horário permitido (${c.horaInicio} às ${c.horaFim}).`);
  const m = metrics(conta);
  if (m.perdasSeguidasAgora >= c.pausaAposPerdas)
    return no(`Pausado: ${m.perdasSeguidasAgora} perdas seguidas (limite ${c.pausaAposPerdas}).`);
  const dia = resultadoDoDia(conta, hojeInicioMs);
  if (dia < 0 && -dia >= (conta.saldoInicial * c.perdaDiariaMaxPct) / 100)
    return no(`Pausado: perda do dia de ${Math.abs(dia).toFixed(2)} passou do limite de ${c.perdaDiariaMaxPct}%.`);
  if (conta.posicoes.length + conta.ordens.length >= c.maxPosicoes)
    return no(`Já há ${conta.posicoes.length + conta.ordens.length} posições ou ordens (máximo ${c.maxPosicoes}).`);
  if (conta.posicoes.some((p) => p.symbol === symbol) || conta.ordens.some((o) => o.symbol === symbol))
    return no('Já existe posição ou ordem neste ativo.');
  const fav = analysis.cenarios.find((x) => x.favorecido && x.lado !== 'aguardar' && !x.bloqueado);
  if (!fav) return no('Nenhum cenário favorecido (o favorecido é "ficar de fora" ou foi bloqueado por regra).');
  const score = Math.abs(analysis.confluencia.score);
  if (score < c.pontuacaoMin)
    return no(`Força do sinal ${score} (${forcaSinal(score).nivel.toLowerCase()}) abaixo do mínimo de ${c.pontuacaoMin}.`);
  if (!(fav.rr >= c.rrMin))
    return no(`Alvo de ${String(fav.rr).replace('.', ',')} vez o risco, abaixo do mínimo de ${String(c.rrMin).replace('.', ',')}.`);
  if (c.soRegrasAtivas && !analysis.confluencia.fatores.some((f) => f.regra))
    return no('Nenhuma regra de estudo ativa confirmou o cenário.');
  return {
    entrar: true,
    motivo: `${fav.titulo}: força do sinal ${forcaSinal(score).nivel.toLowerCase()} (${score}), ${rrTexto(fav.rr, symbol && /^(WIN|WDO|IBOV|PETR4|VALE3|ITUB4|BOVA11)$/.test(symbol) ? 'BRL' : 'USD')}${analysis.confluencia.fatores.some((f) => f.regra) ? ', com regra de estudo ativa' : ''}.`,
    cenario: fav,
    riscoPct: c.riscoPct,
  };
}
