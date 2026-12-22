// Motor de leitura de gráfico: estrutura, zonas SNR, rompimentos, padrões de vela e cenários.
// Saída é determinística e explicável: cada conclusão traz o motivo.
import { ema, rsi, atr, last } from './indicators.js';
import { forcaSinal, LADO_VIES } from '../../public/js/comum/explica.js';

// números no padrão brasileiro (4.123,72): o mesmo texto vai para a tela e para a voz
const fmt = (n, d) => (n == null ? '-' : new Intl.NumberFormat('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }).format(n));

// ---------- Pivôs (fractais) ----------
export function findSwings(candles, left = 3, right = 3) {
  const highs = [];
  const lows = [];
  for (let i = left; i < candles.length - right; i++) {
    let isH = true;
    let isL = true;
    for (let j = i - left; j <= i + right; j++) {
      if (j === i) continue;
      // empate só é aceito à direita (topo/fundo duplo conta no primeiro toque)
      if (j < i ? candles[j].h >= candles[i].h : candles[j].h > candles[i].h) isH = false;
      if (j < i ? candles[j].l <= candles[i].l : candles[j].l < candles[i].l) isL = false;
    }
    if (isH) highs.push({ i, price: candles[i].h, t: candles[i].t });
    if (isL) lows.push({ i, price: candles[i].l, t: candles[i].t });
  }
  return { highs, lows };
}

// ---------- Estrutura de mercado (Dow / SMC) ----------
export function marketStructure(candles, swings) {
  const { highs, lows } = swings;
  if (highs.length < 2 || lows.length < 2) return { tendencia: 'indefinida', motivo: 'Poucos pivôs para ler estrutura.', eventos: [] };
  const [h1, h2] = highs.slice(-2);
  const [l1, l2] = lows.slice(-2);
  let tendencia = 'lateral';
  let motivo = 'Topos e fundos sem sequência clara.';
  if (h2.price > h1.price && l2.price > l1.price) {
    tendencia = 'alta';
    motivo = 'Topos e fundos ascendentes (HH + HL).';
  } else if (h2.price < h1.price && l2.price < l1.price) {
    tendencia = 'baixa';
    motivo = 'Topos e fundos descendentes (LH + LL).';
  }

  // BOS / CHoCH: fechamento rompendo o último pivô
  const eventos = [];
  const lastClose = candles.at(-1).c;
  const lastH = highs.at(-1);
  const lastL = lows.at(-1);
  if (lastClose > lastH.price) {
    eventos.push({
      tipo: tendencia === 'baixa' ? 'CHoCH_alta' : 'BOS_alta',
      nivel: lastH.price,
      texto:
        tendencia === 'baixa'
          ? `Mudança de caráter: fechou acima do último topo ${fmt(lastH.price, 2)} contra a tendência de baixa.`
          : `Quebra de estrutura para cima: fechou acima do topo ${fmt(lastH.price, 2)}.`,
    });
  }
  if (lastClose < lastL.price) {
    eventos.push({
      tipo: tendencia === 'alta' ? 'CHoCH_baixa' : 'BOS_baixa',
      nivel: lastL.price,
      texto:
        tendencia === 'alta'
          ? `Mudança de caráter: fechou abaixo do último fundo ${fmt(lastL.price, 2)} contra a tendência de alta.`
          : `Quebra de estrutura para baixo: fechou abaixo do fundo ${fmt(lastL.price, 2)}.`,
    });
  }
  return { tendencia, motivo, eventos, ultimoTopo: lastH.price, ultimoFundo: lastL.price };
}

// ---------- Zonas de suporte e resistência (SNR) ----------
// Agrupa pivôs próximos (dentro de 0,6 ATR). Força = número de toques. Zona "flip" = já foi resistência e virou suporte (ou o contrário).
export function snrZones(candles, swings, atrValue, maxZones = 6) {
  if (!atrValue) return [];
  const pts = [...swings.highs.map((s) => ({ ...s, kind: 'topo' })), ...swings.lows.map((s) => ({ ...s, kind: 'fundo' }))].sort(
    (a, b) => a.price - b.price,
  );
  const tol = atrValue * 0.6;
  const maxWidth = atrValue * 1.2; // zona nunca fica mais larga que ~1 ATR
  const clusters = [];
  for (const p of pts) {
    const c = clusters.at(-1);
    if (c && p.price - c.max <= tol && p.price - c.min <= maxWidth) {
      c.items.push(p);
      c.max = Math.max(c.max, p.price);
      c.min = Math.min(c.min, p.price);
    } else clusters.push({ min: p.price, max: p.price, items: [p] });
  }
  const price = candles.at(-1).c;
  const n = candles.length;
  const zones = clusters.map((c) => {
    const pad = atrValue * 0.15;
    const lo = c.min - pad;
    const hi = c.max + pad;
    const mid = (lo + hi) / 2;
    const lastIdx = Math.max(...c.items.map((x) => x.i));
    const recencia = lastIdx / n; // 0..1
    const papel = mid < price ? 'suporte' : 'resistencia';
    // inversão (SNR flip): o primeiro toque foi do papel oposto ao atual
    const primeiro = [...c.items].sort((x, y) => x.i - y.i)[0].kind;
    const flip = c.items.length >= 2 && ((papel === 'suporte' && primeiro === 'topo') || (papel === 'resistencia' && primeiro === 'fundo'));
    const forca = c.items.length + recencia * 1.5 + (flip ? 1.5 : 0);
    return {
      lo,
      hi,
      mid,
      toques: c.items.length,
      flip,
      papel,
      forca: Number(forca.toFixed(2)),
      desde: Math.min(...c.items.map((x) => x.t)),
    };
  });
  // Mantém as mais fortes e mais próximas do preço
  return zones
    .map((z) => ({ ...z, dist: Math.abs(z.mid - price) / atrValue }))
    .filter((z) => z.dist <= 8) // zona longe demais não serve para entrada nem alvo
    .sort((a, b) => b.forca - a.forca || a.dist - b.dist)
    .slice(0, maxZones)
    .sort((a, b) => a.mid - b.mid);
}

// ---------- Padrões de vela ----------
export function candlePatterns(candles, atrValue) {
  const out = [];
  if (candles.length < 3 || !atrValue) return out;
  const [a, b, c] = candles.slice(-3);
  const body = (k) => Math.abs(k.c - k.o);
  const range = (k) => k.h - k.l || 1e-9;
  const upper = (k) => k.h - Math.max(k.o, k.c);
  const lower = (k) => Math.min(k.o, k.c) - k.l;
  const bull = (k) => k.c > k.o;
  const bear = (k) => k.c < k.o;

  if (body(c) / range(c) < 0.1)
    out.push({ nome: 'Doji', vies: 'neutro', texto: 'Doji: indecisão. Vale mais quando aparece em zona de suporte ou resistência.' });
  if (lower(c) >= 2 * body(c) && upper(c) <= body(c) * 0.6 && range(c) > atrValue * 0.6)
    out.push({
      nome: 'Martelo / Pin bar de alta',
      vies: 'alta',
      texto: 'Pavio inferior longo: o preço foi rejeitado embaixo (compradores defenderam).',
    });
  if (upper(c) >= 2 * body(c) && lower(c) <= body(c) * 0.6 && range(c) > atrValue * 0.6)
    out.push({
      nome: 'Estrela cadente / Pin bar de baixa',
      vies: 'baixa',
      texto: 'Pavio superior longo: o preço foi rejeitado em cima (vendedores defenderam).',
    });
  if (bear(b) && bull(c) && c.c >= b.o && c.o <= b.c && body(c) > body(b))
    out.push({ nome: 'Engolfo de alta', vies: 'alta', texto: 'Corpo de alta engoliu o corpo de baixa anterior.' });
  if (bull(b) && bear(c) && c.c <= b.o && c.o >= b.c && body(c) > body(b))
    out.push({ nome: 'Engolfo de baixa', vies: 'baixa', texto: 'Corpo de baixa engoliu o corpo de alta anterior.' });
  if (body(c) / range(c) > 0.85 && range(c) > atrValue * 1.3)
    out.push({
      nome: bull(c) ? 'Marubozu de alta' : 'Marubozu de baixa',
      vies: bull(c) ? 'alta' : 'baixa',
      texto: 'Vela cheia, quase sem pavio e maior que o normal: impulso forte. Evite entrar contra; evite também perseguir sem recuo.',
    });
  if (c.h < b.h && c.l > b.l)
    out.push({
      nome: 'Inside bar',
      vies: 'neutro',
      texto: 'Vela dentro da anterior: compressão. O rompimento da máxima ou mínima da mãe costuma definir a direção.',
    });
  if (bear(a) && body(b) < body(a) * 0.4 && bull(c) && c.c > (a.o + a.c) / 2)
    out.push({
      nome: 'Estrela da manhã',
      vies: 'alta',
      texto: 'Três velas: queda, pausa e retomada compradora acima da metade da primeira.',
    });
  if (bull(a) && body(b) < body(a) * 0.4 && bear(c) && c.c < (a.o + a.c) / 2)
    out.push({
      nome: 'Estrela da noite',
      vies: 'baixa',
      texto: 'Três velas: alta, pausa e retomada vendedora abaixo da metade da primeira.',
    });
  return out;
}

// ---------- Rompimentos e falsos rompimentos ----------
export function breakouts(candles, zones, atrValue) {
  const out = [];
  if (!atrValue || candles.length < 2) return out;
  const c = candles.at(-1);
  const p = candles.at(-2);
  for (const z of zones) {
    // rompimento para cima: fechou acima da zona, veio de dentro/abaixo, corpo relevante
    if (p.c <= z.hi && c.c > z.hi + atrValue * 0.1 && c.c - c.o > atrValue * 0.5)
      out.push({
        tipo: 'rompimento_alta',
        zona: z,
        texto: `Rompimento para cima da zona ${fmt(z.lo, 2)}–${fmt(z.hi, 2)} com vela de força. Ideal: esperar reteste da zona como suporte.`,
      });
    if (p.c >= z.lo && c.c < z.lo - atrValue * 0.1 && c.o - c.c > atrValue * 0.5)
      out.push({
        tipo: 'rompimento_baixa',
        zona: z,
        texto: `Rompimento para baixo da zona ${fmt(z.lo, 2)}–${fmt(z.hi, 2)} com vela de força. Ideal: esperar reteste da zona como resistência.`,
      });
    // varredura de liquidez: pavio passa da zona e fecha de volta
    if (c.h > z.hi + atrValue * 0.15 && c.c < z.hi && z.papel === 'resistencia')
      out.push({
        tipo: 'falso_rompimento_alta',
        zona: z,
        texto: `Falso rompimento / varredura de liquidez acima de ${fmt(z.hi, 2)}: pavio passou e fechou de volta. Sinal de fraqueza compradora.`,
      });
    if (c.l < z.lo - atrValue * 0.15 && c.c > z.lo && z.papel === 'suporte')
      out.push({
        tipo: 'falso_rompimento_baixa',
        zona: z,
        texto: `Falso rompimento / varredura de liquidez abaixo de ${fmt(z.lo, 2)}: pavio furou e fechou de volta. Sinal de força compradora.`,
      });
  }
  return out;
}

// ---------- Divergência de RSI ----------
function rsiDivergence(swings, rsiArr) {
  const { highs, lows } = swings;
  if (highs.length >= 2) {
    const [h1, h2] = highs.slice(-2);
    if (h2.price > h1.price && rsiArr[h2.i] != null && rsiArr[h1.i] != null && rsiArr[h2.i] < rsiArr[h1.i] - 2)
      return {
        tipo: 'baixa',
        texto: 'Divergência de baixa: preço fez topo mais alto e o RSI fez topo mais baixo. Impulso comprador perdendo força.',
      };
  }
  if (lows.length >= 2) {
    const [l1, l2] = lows.slice(-2);
    if (l2.price < l1.price && rsiArr[l2.i] != null && rsiArr[l1.i] != null && rsiArr[l2.i] > rsiArr[l1.i] + 2)
      return {
        tipo: 'alta',
        texto: 'Divergência de alta: preço fez fundo mais baixo e o RSI fez fundo mais alto. Impulso vendedor perdendo força.',
      };
  }
  return null;
}

// ---------- Análise completa + cenários ----------
export function analyze(candles, { decimals = 2, assetClass = 'fx', minVelas = 60 } = {}) {
  const min = Math.max(60, minVelas);
  if (!candles || candles.length < min) return { pronto: false, motivo: `Aguardando pelo menos ${min} velas.` };
  const closes = candles.map((c) => c.c);
  const e20 = ema(closes, 20);
  const e50 = ema(closes, 50);
  const r = rsi(closes, 14);
  const a = atr(candles, 14);
  const atrV = last(a);
  const rsiV = last(r);
  const price = closes.at(-1);
  const swings = findSwings(candles);
  const estrutura = marketStructure(candles, swings);
  const zonas = snrZones(candles, swings, atrV);
  const padroes = candlePatterns(candles, atrV);
  const romp = breakouts(candles, zonas, atrV);
  const divergencia = rsiDivergence(swings, r);

  // Pontuação de confluência (-100..+100). Não é probabilidade: mede quantos fatores apontam para o mesmo lado.
  const fatores = [];
  const add = (peso, texto) => fatores.push({ peso, texto });
  const E20 = last(e20);
  const E50 = last(e50);
  if (E20 > E50 && price > E20) add(20, 'Preço acima das médias 20 e 50, com a 20 acima da 50.');
  else if (E20 < E50 && price < E20) add(-20, 'Preço abaixo das médias 20 e 50, com a 20 abaixo da 50.');
  if (estrutura.tendencia === 'alta') add(25, estrutura.motivo);
  if (estrutura.tendencia === 'baixa') add(-25, estrutura.motivo);
  for (const ev of estrutura.eventos) add(ev.tipo.endsWith('alta') ? 15 : -15, ev.texto);
  for (const p of padroes) if (p.vies !== 'neutro') add(p.vies === 'alta' ? 10 : -10, p.nome);
  for (const b of romp) add(b.tipo === 'rompimento_alta' || b.tipo === 'falso_rompimento_baixa' ? 15 : -15, b.texto);
  if (divergencia) add(divergencia.tipo === 'alta' ? 10 : -10, divergencia.texto);
  if (rsiV > 70) add(-5, `RSI ${fmt(rsiV, 1)} sobrecomprado: comprar aqui é perseguir preço.`);
  if (rsiV < 30) add(5, `RSI ${fmt(rsiV, 1)} sobrevendido: vender aqui é perseguir preço.`);
  const score = Math.max(
    -100,
    Math.min(
      100,
      fatores.reduce((s, f) => s + f.peso, 0),
    ),
  );
  const vies = score >= 25 ? 'comprador' : score <= -25 ? 'vendedor' : 'neutro';

  const suporte = [...zonas].filter((z) => z.hi < price).sort((x, y) => y.hi - x.hi)[0];
  const resist = [...zonas].filter((z) => z.lo > price).sort((x, y) => x.lo - y.lo)[0];
  const cenarios = buildScenarios({ price, atrV, suporte, resist, vies, rsiV, decimals });

  return {
    pronto: true,
    preco: price,
    atr: atrV,
    rsi: rsiV,
    ema20: E20,
    ema50: E50,
    estrutura,
    zonas,
    padroes,
    rompimentos: romp,
    divergencia,
    confluencia: { score, vies, fatores },
    cenarios,
    swings: { highs: swings.highs.slice(-8), lows: swings.lows.slice(-8) },
    series: { ema20: e20, ema50: e50, rsi: r },
    assetClass,
  };
}

function buildScenarios({ price, atrV, suporte, resist, vies, rsiV, decimals }) {
  const f = (n) => fmt(n, decimals);
  const out = [];
  const stopPad = atrV * 0.3;
  if (suporte) {
    const entrada = suporte.hi;
    const stop = suporte.lo - stopPad;
    const alvo = resist ? resist.lo : price + atrV * 2;
    out.push({
      lado: 'compra',
      tipo: 'reteste',
      nivelInvalidacao: suporte.lo,
      titulo: 'Compra no reteste do suporte',
      gatilho: `Preço recua até ${f(suporte.lo)}–${f(suporte.hi)} e mostra rejeição (pavio inferior, engolfo de alta ou martelo) no fechamento da vela.`,
      entrada,
      stop,
      alvo,
      rr: (alvo - entrada) / (entrada - stop),
      invalidacao: `Fechamento abaixo de ${f(suporte.lo)} anula o cenário.`,
      favorecido: vies === 'comprador',
    });
  }
  if (resist) {
    const entrada = resist.lo;
    const stop = resist.hi + stopPad;
    const alvo = suporte ? suporte.hi : price - atrV * 2;
    out.push({
      lado: 'venda',
      tipo: 'rejeicao',
      nivelInvalidacao: resist.hi,
      titulo: 'Venda na rejeição da resistência',
      gatilho: `Preço sobe até ${f(resist.lo)}–${f(resist.hi)} e mostra rejeição (pavio superior, engolfo de baixa ou estrela cadente) no fechamento da vela.`,
      entrada,
      stop,
      alvo,
      rr: (entrada - alvo) / (stop - entrada),
      invalidacao: `Fechamento acima de ${f(resist.hi)} anula o cenário.`,
      favorecido: vies === 'vendedor',
    });
    out.push({
      lado: 'compra',
      tipo: 'rompimento',
      nivelInvalidacao: resist.lo,
      titulo: 'Compra no rompimento + reteste da resistência',
      gatilho: `Vela de força fecha acima de ${f(resist.hi)} e depois volta a testar a zona por cima sem fechar dentro dela.`,
      entrada: resist.hi,
      stop: resist.lo - stopPad,
      alvo: resist.hi + atrV * 3,
      rr: (atrV * 3) / (resist.hi - resist.lo + stopPad),
      invalidacao: `Voltar a fechar abaixo de ${f(resist.lo)} vira falso rompimento.`,
      favorecido: vies === 'comprador',
    });
  }
  const espera = {
    lado: 'aguardar',
    titulo: 'Ficar de fora',
    gatilho:
      rsiV > 70 || rsiV < 30
        ? `RSI em ${fmt(rsiV, 1)}: preço esticado. Melhor esperar recuo até uma zona do que entrar no meio do movimento.`
        : 'Preço no meio entre zonas: a relação risco/retorno é ruim aqui. Esperar o preço chegar em uma das zonas.',
    favorecido: vies === 'neutro',
  };
  out.push(espera);
  return out.map((s) => (s.rr != null ? { ...s, rr: Number(s.rr.toFixed(2)) } : s));
}

const forcaTxt = (score) => `Força do sinal ${forcaSinal(score).nivel.toLowerCase()}`;
const viesTxt = (c) =>
  c.vies === 'neutro'
    ? `Sem viés claro (aguardar), força do sinal ${forcaSinal(c.score).nivel.toLowerCase()}`
    : `Viés de ${LADO_VIES[c.vies]}, força do sinal ${forcaSinal(c.score).nivel.toLowerCase()}`;

// ---------- Narração: compara análise anterior x atual e gera frases novas ----------
export function narrate(prev, cur, { symbol, tf, decimals = 2 } = {}) {
  if (!cur?.pronto) return [];
  const f = (n) => fmt(n, decimals);
  const msgs = [];
  if (!prev?.pronto) {
    msgs.push(`${symbol} em ${tf}: preço ${f(cur.preco)}. Estrutura ${cur.estrutura.tendencia}. ${viesTxt(cur.confluencia)}.`);
    return msgs;
  }
  if (prev.estrutura.tendencia !== cur.estrutura.tendencia)
    msgs.push(`Estrutura mudou de ${prev.estrutura.tendencia} para ${cur.estrutura.tendencia}. ${cur.estrutura.motivo}`);
  if (prev.confluencia.vies !== cur.confluencia.vies)
    msgs.push(
      `Viés mudou de ${LADO_VIES[prev.confluencia.vies]} para ${LADO_VIES[cur.confluencia.vies]}. ${forcaTxt(cur.confluencia.score)}.`,
    );
  const key = (x) => x.tipo + Math.round(x.zona?.mid ?? x.nivel ?? 0);
  const prevR = new Set(prev.rompimentos.map(key));
  for (const b of cur.rompimentos) if (!prevR.has(key(b))) msgs.push(b.texto);
  const prevE = new Set(prev.estrutura.eventos.map(key));
  for (const e of cur.estrutura.eventos) if (!prevE.has(key(e))) msgs.push(e.texto);
  const prevP = new Set(prev.padroes.map((p) => p.nome));
  for (const p of cur.padroes) if (!prevP.has(p.nome)) msgs.push(`Vela fechada: ${p.nome}. ${p.texto}`);
  if (prev.rsi <= 70 && cur.rsi > 70) msgs.push(`RSI entrou em sobrecompra (${fmt(cur.rsi, 1)}).`);
  if (prev.rsi >= 30 && cur.rsi < 30) msgs.push(`RSI entrou em sobrevenda (${fmt(cur.rsi, 1)}).`);
  if (cur.divergencia && cur.divergencia.tipo !== prev.divergencia?.tipo) msgs.push(cur.divergencia.texto);
  for (const z of cur.zonas) {
    const inside = cur.preco >= z.lo && cur.preco <= z.hi;
    const wasInside = prev.preco >= z.lo && prev.preco <= z.hi;
    if (inside && !wasInside)
      msgs.push(
        `Preço entrou na zona de ${z.papel} ${f(z.lo)}–${f(z.hi)} (${z.toques} toques${z.flip ? ', zona de inversão' : ''}). Observe a reação no fechamento.`,
      );
  }
  return msgs;
}
