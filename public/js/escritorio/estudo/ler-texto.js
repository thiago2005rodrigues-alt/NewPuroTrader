// Lê o texto de um material (livro ou fala transcrita, em português ou inglês) e encontra as lições que a equipe sabe aplicar.
// Não é uma IA: procura cada conceito em trechos curtos, conta quantas vezes o autor ensina e desconta quando ele manda evitar.

const PALAVRAS = 40; // tamanho do trecho lido por vez (fala transcrita quase não tem ponto final)

const semAcento = (t) =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

const NUMEROS = { meio: '0.5', um: '1', uma: '1', one: '1', dois: '2', duas: '2', two: '2', tres: '3', three: '3', quatro: '4', four: '4', cinco: '5', five: '5' }; // prettier-ignore
const NUMERO = `(?:\\d+(?:[.,]\\d+)?|${Object.keys(NUMEROS).join('|')})`;
const valor = (t) => Number(NUMEROS[t] ?? t.replace(',', '.'));
const PCT = '\\s*(?:%|por cento|percent)';

// o autor manda NÃO fazer (serve para os conceitos que são "faça"; os de cautela já nascem negativos)
const NEGA = /\b(nunca|jamais|nao (?:opere|compre|venda|use|confie|funciona)|evite|never|avoid|do not|don't|doesn't work|esqueca)\b/;

// cada conceito: todas as expressões da lista precisam aparecer no mesmo trecho; basta uma das listas
const CONCEITOS = {
  tendencia: [
    [/\b(a favor d[ao]|segu\w+ a|respeit\w+ a|with the|follow\w* the)\s+(tendencia|trend)/],
    [/\btrend is your friend\b/],
    [/\bcontra a tendencia|against the trend\b/, /\b(nunca|nao|evite|never|avoid|don't|perigos\w+|risky)\b/],
  ],
  lateral: [
    [
      /\b(lateral\w*|consolida\w+|caixote|ranging|sideways|choppy)\b/,
      /\b(evit\w+|fora|nao oper\w+|cuidado|espere|avoid|stay out|wait|don't)\b/,
    ],
  ],
  suporte_resistencia: [
    [/\b(suporte|support)\b/, /\b(resistencia|resistance)\b/],
    [/\bcompr\w+ (?:n[oa]|em) (?:zona de )?(?:suporte|demanda)|vend\w+ na (?:zona de )?(?:resistencia|oferta)\b/],
    [/\bbuy\w* (?:at|the) (?:support|demand)|sell\w* (?:at|the) (?:resistance|supply)\b/],
  ],
  inversao: [
    [
      /\b(resistencia|suporte|resistance|support)\b.*\b(vir\w+|se torna|passa a ser|becomes?|turns? into)\b.*\b(suporte|resistencia|support|resistance)\b/,
    ],
    [/\b(inversao de (?:papel|polaridade)|role reversal|flip zone)\b/],
  ],
  rompimento: [[/\b(romp\w+|breakout\w*|break out)\b/, /\b(fecham\w+|fech\w+|confirm\w+|reteste|pullback|clos\w+|retest)\b/]],
  falso_rompimento: [
    [
      /\b(falso rompimento|rompimento falso|falsos rompimentos|false break\w*|fakeout\w*|fake out|bull trap|bear trap|armadilha|violinad\w+|stop hunt\w*|captura de liquidez|liquidity (?:grab|sweep))\b/,
    ],
  ],
  mudanca_estrutura: [
    [/\b(bos|choch|quebra de estrutura|mudanca de (?:estrutura|carater)|break of structure|change of character|market structure)\b/],
    [/\b(topos? e fundos? (?:mais altos|ascendentes)|higher highs?)\b/],
  ],
  velas: [
    [
      /\b(martelo|engolfo|estrela cadente|estrela da manha|doji|pin ?bar|hammer|engulfing|shooting star|morning star|padr\w+ de (?:vela|candle)|candlestick pattern\w*)\b/,
    ],
  ],
  divergencia: [[/\b(divergencia|divergence)\b/]],
  rsi_extremo: [[/\b(sobrecomprad\w+|sobrevendid\w+|overbought|oversold)\b/]],
  medias: [[/\b(medias? move(?:l|is)|moving averages?|ema ?\d+|sma ?\d+|media de \d+)\b/]],
  volume: [[/\bvolume\b/, /\b(confirm\w+|aument\w+|alto|forte|acima da media|increas\w+|high|strong|valid\w+)\b/]],
  nao_perseguir: [
    [/\b(corr\w+ atras|persegu\w+ o (?:preco|mercado)|entrar atrasad\w+|chas\w+|fomo|medo de ficar de fora|esticad\w+|overextended)\b/],
  ],
  horario: [
    [
      /\b(sessao|abertura|horario|session|open|killzone)\b/,
      /\b(londres|nova york|nova iorque|london|new york|liquidez|liquidity|volatil\w+)\b/,
    ],
  ],
  noticias: [
    [
      /\b(noticia\w*|payroll|cpi|fomc|copom|news|calendario economico|economic calendar)\b/,
      /\b(evit\w+|fora|nao oper\w+|cuidado|espere|antes|avoid|stay out|don't|wait|volatil\w+)\b/,
    ],
  ],
};

// limites: a expressão captura o número; só conta se fizer sentido
const LIMITES = {
  risco_por_operacao: [
    new RegExp(`\\b(?:(?:ar)?ris[cq]\\w+|risk\\w*)\\b[^.]{0,60}?\\b(${NUMERO})${PCT}[^.]{0,60}?\\b(?:operac\\w+|trades?|capital|conta|saldo|account|banca)\\b`),
    new RegExp(`\\b(${NUMERO})${PCT}[^.]{0,30}?\\b(?:do|da|of|por|per)\\b[^.]{0,20}?\\b(?:capital|conta|saldo|account|banca|operacao|trade)\\b[^.]{0,40}?\\b(?:risc\\w+|risk\\w*|por operacao|per trade)\\b`),
  ],
  risco_retorno: [
    new RegExp(`\\b(?:risco|retorno|risk|reward|payoff)\\b[^.]{0,50}?\\b(${NUMERO})\\s*(?::|x|para|por|to)\\s*(${NUMERO})\\b`),
    new RegExp(`\\b(${NUMERO})\\s*(?::|x|para|por|to)\\s*(${NUMERO})\\b[^.]{0,40}?\\b(?:risco|retorno|risk|reward)\\b`),
    new RegExp(`\\b(${NUMERO})\\s*(?:vezes|times|x)\\s*(?:o|the)\\s*(?:risco|stop|risk)\\b`),
  ],
  parar_perdas: [new RegExp(`\\b(?:par\\w+|deslig\\w+|encerr\\w+|stop trading|walk away)\\b[^.]{0,60}?\\b(${NUMERO})\\s*(?:s?tops?|perdas?|loss\\w*|operacoes perdedoras)\\b`), new RegExp(`\\b(${NUMERO})\\s*(?:s?tops?|perdas?|loss\\w*)\\s*(?:seguid\\w+|consecutiv\\w+|in a row|consecutive|no dia)[^.]{0,60}?\\b(?:par\\w+|deslig\\w+|encerr\\w+|stop trading|walk away)\\b`)],
  perda_diaria: [new RegExp(`\\b(?:perda|limite|loss|limit)\\b[^.]{0,25}?\\b(?:diari\\w+|do dia|no dia|por dia|daily|per day)\\b[^.]{0,30}?\\b(${NUMERO})${PCT}`)],
}; // prettier-ignore

const FAIXA = { risco_por_operacao: [0.1, 5], risco_retorno: [1, 10], parar_perdas: [1, 10], perda_diaria: [0.5, 20] };
const mediana = (l) => [...l].sort((a, b) => a - b)[Math.floor((l.length - 1) / 2)];

/** Divide em trechos: frase inteira quando é curta; pedaços de 40 palavras, com sobra de 10, quando a fala vem corrida. */
export function trechos(texto) {
  const out = [];
  for (const frase of texto.split(/(?<=[.!?…])\s+|\n{2,}/)) {
    const p = frase.trim().split(/\s+/);
    if (p.length <= PALAVRAS) out.push(p.join(' '));
    else for (let i = 0; i < p.length; i += PALAVRAS - 10) out.push(p.slice(i, i + PALAVRAS).join(' '));
  }
  return out.filter(Boolean);
}

/** Devolve { palavras, licoes: [{ id, vezes, valor? }] }, da mais ensinada para a menos. */
export function lerTexto(texto) {
  const limpo = semAcento(String(texto || '').replace(/-\n/g, '').replace(/[ \t]*\n(?!\n)/g, ' ')); // prettier-ignore
  const palavras = (limpo.match(/\S+/g) || []).length;
  const conta = {};
  const valores = {};
  for (const t of trechos(limpo)) {
    for (const [id, listas] of Object.entries(CONCEITOS)) {
      if (!listas.some((l) => l.every((re) => re.test(t)))) continue;
      const cautela = ['tendencia', 'lateral', 'noticias', 'nao_perseguir', 'falso_rompimento', 'rsi_extremo'].includes(id);
      conta[id] = (conta[id] || 0) + (!cautela && NEGA.test(t) ? -1 : 1);
    }
    for (const [id, res] of Object.entries(LIMITES))
      for (const re of res) {
        const m = re.exec(t);
        if (!m) continue;
        let v = valor(m[1]);
        if (id === 'risco_retorno' && m[2]) v = Math.max(v, valor(m[2])) / (Math.min(v, valor(m[2])) || 1); // 1:2, 2:1 ou 2 para 1
        const [mn, mx] = FAIXA[id];
        if (v >= mn && v <= mx) (valores[id] ||= []).push(v);
        break;
      }
  }
  // em material longo, uma menção solta não é ensinamento
  const minimo = palavras > 6000 ? 3 : palavras > 1500 ? 2 : 1;
  const licoes = Object.entries(conta)
    .filter(([, n]) => n >= minimo)
    .map(([id, vezes]) => ({ id, vezes }));
  for (const [id, l] of Object.entries(valores)) licoes.push({ id, vezes: l.length, valor: Math.round(mediana(l) * 100) / 100 });
  return { palavras, licoes: licoes.sort((a, b) => b.vezes - a.vezes) };
}
