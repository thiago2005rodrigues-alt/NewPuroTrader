// Radar de personalidades: estudo de evento (o que o preço fez depois de cada fala) + leitura das falas de hoje.
// Nenhum número é inventado: a reação vem das velas diárias reais. Sem fonte real, o estudo diz que não tem dados.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { ROOT, KEYS, BINANCE_REST_URL, FORCE_SIMULATED } from '../config.js';
import { ASSETS } from '../platforms.js';
import { PESSOAS, pessoaPorId, citados } from './registro.js';
import { scoreNews } from '../news/impact.js';

const DIA = 86400e3;
const r2 = (x) => Math.round(x * 100) / 100;

let falasCache = null;
export function falasCuradas() {
  if (!falasCache) {
    try {
      falasCache = JSON.parse(readFileSync(join(ROOT, 'biblioteca', 'falas.json'), 'utf8')).falas || [];
    } catch {
      falasCache = [];
    }
  }
  return falasCache;
}

// ---------- velas diárias históricas (com cache) ----------
const diarioCache = new Map();
let fetchImpl = (...a) => fetch(...a);
export const _setFetch = (f) => {
  fetchImpl = f;
  diarioCache.clear();
};

async function getJSON(url) {
  const r = await fetchImpl(url, { signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

// Devolve [{ t (ms, abertura do dia UTC), o, h, l, c }] ou null quando não há fonte real para o ativo
export async function velasDiarias(symbol, deMs, ateMs) {
  const a = ASSETS[symbol];
  if (!a || FORCE_SIMULATED) return null;
  const k = `${symbol}|${Math.floor(deMs / DIA)}|${Math.floor(ateMs / DIA)}`;
  const hit = diarioCache.get(k);
  if (hit && Date.now() - hit.em < 6 * 3600e3) return hit.v;
  let v = null;
  if (a.binance) {
    const d = await getJSON(
      `${BINANCE_REST_URL}/api/v3/klines?symbol=${a.binance}&interval=1d&startTime=${Math.floor(deMs)}&endTime=${Math.floor(ateMs)}&limit=1000`,
    );
    v = d.map((x) => ({ t: x[0], o: +x[1], h: +x[2], l: +x[3], c: +x[4] }));
  } else if (a.td && KEYS.twelvedata) {
    const ymd = (ms) => new Date(ms).toISOString().slice(0, 10);
    const d = await getJSON(
      `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(a.td)}&interval=1day&start_date=${ymd(deMs)}&end_date=${ymd(ateMs)}&order=ASC&timezone=UTC&apikey=${KEYS.twelvedata}`,
    );
    if (d.status === 'error') throw new Error(`Twelve Data: ${d.message}`);
    v = (d.values || []).map((x) => ({ t: Date.parse(`${x.datetime}T00:00:00Z`), o: +x.open, h: +x.high, l: +x.low, c: +x.close }));
  }
  diarioCache.set(k, { em: Date.now(), v });
  return v;
}

// Variação % do fechamento do dia anterior à fala até 1, 7 e 30 dias depois
export function reacao(velas, tMs) {
  if (!velas?.length) return null;
  const diaFala = Math.floor(tMs / DIA) * DIA;
  const antes = [...velas].reverse().find((v) => v.t < diaFala);
  if (!antes) return null;
  const depois = (dias) => velas.find((v) => v.t >= diaFala + dias * DIA);
  const pct = (v) => (v ? r2(((v.c - antes.c) / antes.c) * 100) : null);
  // d1 = fechamento do próprio dia da fala (ou do primeiro pregão depois dela)
  return { base: antes.c, d1: pct(depois(0)), d7: pct(depois(7)), d30: pct(depois(30)) };
}

// Estudo de evento de uma pessoa num ativo: cada fala com a reação real e o resumo por direção sugerida
export async function estudar(pessoaId, symbol, { falasExtras = [] } = {}) {
  const falas = [...falasCuradas(), ...falasExtras].filter((f) => f.pessoa === pessoaId && f.ativos?.[symbol]);
  if (!falas.length)
    return { pessoa: pessoaId, symbol, falas: [], resumo: null, motivo: 'Nenhuma fala registrada desta pessoa sobre este ativo.' };
  const ts = falas.map((f) => Date.parse(f.data));
  let velas = null;
  let motivo = null;
  try {
    velas = await velasDiarias(symbol, Math.min(...ts) - 10 * DIA, Math.min(Date.now(), Math.max(...ts) + 40 * DIA));
    if (!velas) motivo = 'Sem fonte real de histórico diário para este ativo agora (modo simulado ou sem chave).';
  } catch (e) {
    motivo = `Histórico indisponível: ${e.message}`;
  }
  const lista = falas
    .map((f) => {
      const re = velas ? reacao(velas, Date.parse(f.data)) : null;
      const dir = f.ativos[symbol];
      const acertou = (x) => (x == null ? null : dir === 'alta' ? x > 0 : x < 0);
      return { ...f, direcao: dir, reacao: re, confirmou: re ? { d1: acertou(re.d1), d7: acertou(re.d7), d30: acertou(re.d30) } : null };
    })
    .sort((a, b) => Date.parse(b.data) - Date.parse(a.data));
  return { pessoa: pessoaId, symbol, falas: lista, resumo: resumir(lista), motivo };
}

export function resumir(lista) {
  const out = {};
  for (const dir of ['alta', 'baixa']) {
    const g = lista.filter((f) => f.direcao === dir && f.reacao);
    if (!g.length) continue;
    const m = (k) => {
      const v = g.map((f) => f.reacao[k]).filter((x) => x != null);
      return v.length
        ? {
            media: r2(v.reduce((a, b) => a + b, 0) / v.length),
            subiu: v.filter((x) => x > 0).length,
            caiu: v.filter((x) => x < 0).length,
            n: v.length,
          }
        : null;
    };
    out[dir] = { n: g.length, d1: m('d1'), d7: m('d7'), d30: m('d30') };
  }
  return Object.keys(out).length ? out : null;
}

// ---------- falas de hoje nas notícias ----------
export const idAlerta = (pessoaId, symbol, n) =>
  createHash('sha1')
    .update(`${pessoaId}|${symbol}|${n.url || n.titulo}`)
    .digest('hex')
    .slice(0, 16);

export function detectarNasNoticias(itens, symbol) {
  const out = [];
  for (const n of itens) {
    const texto = `${n.titulo} ${n.resumo || ''}`;
    for (const p of citados(texto)) {
      if (!p.ativos.includes(symbol)) continue;
      const s = n.direcao ? n : scoreNews(n, symbol);
      out.push({
        id: idAlerta(p.id, symbol, n),
        pessoa: p.id,
        nome: p.nome,
        cargo: p.cargo,
        symbol,
        t: n.t,
        titulo: n.titulo,
        url: n.url || null,
        fonte: n.fonte,
        imagem: n.imagem || null,
        direcao: s.direcao === 'alta' || s.direcao === 'baixa' ? s.direcao : null,
        impacto: Math.round((s.impacto || 30) * p.peso),
        temas: s.temas || [],
      });
    }
  }
  // uma entrada por pessoa+notícia, mais recentes primeiro
  const vistos = new Set();
  return out
    .filter((a) => !vistos.has(a.id) && vistos.add(a.id))
    .sort((a, b) => b.t - a.t)
    .slice(0, 12);
}

// Pressão de compra x venda nas últimas velas: volume (ou contagem, sem volume) das velas de alta sobre o total
export function demanda(candles, n = 12) {
  const cs = (candles || []).slice(-n - 1, -1);
  if (!cs.length) return null;
  const temVol = cs.some((c) => c.v > 0);
  let compra = 0;
  let total = 0;
  for (const c of cs) {
    const w = temVol ? c.v : 1;
    total += w;
    if (c.c > c.o) compra += w;
    else if (c.c === c.o) compra += w / 2;
  }
  const pct = total ? Math.round((compra / total) * 100) : 50;
  return {
    compraPct: pct,
    leitura: pct >= 60 ? 'alta demanda de compra' : pct <= 40 ? 'alta demanda de venda' : 'demanda equilibrada',
    base: temVol ? 'volume' : 'número de velas',
  };
}

const fmtPct = (x) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toFixed(1).replace('.', ',')}%`;

// O texto que o newpurotrader fala sobre o alerta
export function narrar(alerta, estudo, agora) {
  const p = pessoaPorId(alerta.pessoa);
  const curto = (ASSETS[alerta.symbol]?.curto || alerta.symbol).toLowerCase();
  const partes = [`${p?.nome || alerta.nome} apareceu nas notícias de ${curto}: "${alerta.titulo.slice(0, 110)}".`];
  if (alerta.direcao) partes.push(`Pelo texto, a fala pesa para ${alerta.direcao}.`);
  const r = alerta.direcao && estudo?.resumo?.[alerta.direcao];
  if (r?.d7) {
    const contrario = alerta.direcao === 'alta' ? r.d7.caiu : r.d7.subiu;
    partes.push(
      `No histórico, em ${r.n} fala${r.n > 1 ? 's' : ''} parecida${r.n > 1 ? 's' : ''} dele, ${curto} ${r.d7.media >= 0 ? 'subiu' : 'caiu'} em média ${fmtPct(r.d7.media)} em 7 dias${contrario ? `, e o mercado foi contra a fala em ${contrario} de ${r.d7.n} vezes` : ''}.`,
    );
  } else if (estudo?.falas?.length)
    partes.push(
      `Há ${estudo.falas.length} fala${estudo.falas.length > 1 ? 's' : ''} dele no histórico, mas sem reação de preço calculada agora${estudo.motivo ? ` (${estudo.motivo.toLowerCase().replace(/\.$/, '')})` : ''}.`,
    );
  else partes.push('Ainda não há falas dele registradas para este ativo: o estudo começa a partir das que você aprovar.');
  if (agora?.demanda)
    partes.push(
      `Agora: ${agora.vies ? `viés ${agora.vies}` : 'sem viés claro'}${agora.forca != null ? ` com força ${agora.forca}` : ''}, e ${agora.demanda.leitura} (${agora.demanda.compraPct}% do ${agora.demanda.base} nas velas de alta).`,
    );
  partes.push('Isto é leitura estatística, não recomendação. Aprove para o escritório usar na decisão.');
  return partes.join(' ');
}

export { PESSOAS };
