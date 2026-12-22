// Pontuação de impacto de notícia por ativo.
// Cada regra liga um tema a fatores macro; cada ativo tem exposição a esses fatores.
// Resultado: impacto 0-100, direção para o ativo e o motivo em português.

// Fatores: usd (força do dólar), risco (apetite a risco), refugio (busca por proteção),
// eur, brl, cripto (fluxo específico de cripto), tech (big techs/IA)
const RULES = [
  {
    re: /\b(fomc|federal reserve|the fed|powell|fed (chair|officials?|minutes))\b/i,
    peso: 0.9,
    f: {},
    tema: 'Fed / política monetária dos EUA',
  },
  {
    re: /\b(rate hike|hawkish|higher for longer|raise[sd]? rates|tightening)\b|alta (de|dos) juros/i,
    peso: 0.9,
    f: { usd: 1, risco: -0.6 },
    tema: 'Juros mais altos (tom duro)',
  },
  {
    id: 'adiaCorte',
    re: /\b(cuts?|easing)\b.{0,40}\b(later than expected|delayed|on hold|pushed back)\b|\b(fewer|no|delay(s|ed)?|postpone[sd]?) (rate )?cuts?\b|adia(r|m)? (o )?corte/i,
    peso: 0.9,
    f: { usd: 0.8, risco: -0.5 },
    tema: 'Corte de juros adiado (tom duro)',
  },
  {
    id: 'corte',
    anuladoPor: ['adiaCorte', 'bceDuro', 'bceBrando'],
    re: /\b(rate cuts?|dovish|cut[s]? rates|easing|lower rates)\b|corte (de|dos) juros/i,
    peso: 0.9,
    f: { usd: -1, risco: 0.6 },
    tema: 'Corte de juros (tom brando)',
  },
  { re: /\b(cpi|inflation|pce|ppi)\b|infla[çc][ãa]o/i, peso: 0.8, f: {}, tema: 'Inflação' },
  {
    re: /\b(hotter|higher)[- ]than[- ]expected (inflation|cpi)|inflation (rises|jumps|accelerat)/i,
    peso: 0.85,
    f: { usd: 0.8, risco: -0.5 },
    tema: 'Inflação acima do esperado',
  },
  {
    re: /\b(cooler|lower)[- ]than[- ]expected (inflation|cpi)|inflation (eases|cools|slows)/i,
    peso: 0.85,
    f: { usd: -0.8, risco: 0.5 },
    tema: 'Inflação abaixo do esperado',
  },
  {
    re: /\b(nonfarm|non-farm|payrolls|jobs report|unemployment|jobless claims)\b|payroll/i,
    peso: 0.85,
    f: {},
    tema: 'Emprego nos EUA (NFP)',
  },
  {
    re: /\b(recession|slowdown|contraction|layoffs)\b|recess[ãa]o/i,
    peso: 0.7,
    f: { usd: -0.4, risco: -0.7, refugio: 0.7 },
    tema: 'Risco de recessão',
  },
  {
    re: /\b(war|missile|attack|invasion|conflict|sanctions|geopolitic)\w*/i,
    peso: 0.75,
    f: { refugio: 1, risco: -0.6 },
    tema: 'Tensão geopolítica',
  },
  { re: /\b(tariffs?|trade war|import duties)\b|tarifa/i, peso: 0.7, f: { risco: -0.6, refugio: 0.5 }, tema: 'Tarifas / guerra comercial' },
  { re: /\b(gold|bullion|xau)\b|ouro/i, peso: 0.6, f: {}, tema: 'Ouro' },
  {
    re: /\bcentral banks? (buy|buying|purchases?) gold|gold (etf )?inflows?/i,
    peso: 0.7,
    f: { refugio: 0.8 },
    tema: 'Compra de ouro por bancos centrais / ETFs',
  },
  { re: /\b(ecb|lagarde|eurozone|euro area)\b|bce/i, peso: 0.75, f: {}, tema: 'BCE / zona do euro' },
  { id: 'bceDuro', re: /\becb (hike|raises)|lagarde.*hawkish/i, peso: 0.8, f: { eur: 1 }, tema: 'BCE duro' },
  { id: 'bceBrando', re: /\becb (cut|lowers)|lagarde.*dovish/i, peso: 0.8, f: { eur: -1 }, tema: 'BCE brando' },
  { re: /\b(copom|selic|banco central do brasil|bcb|haddad|lula)\b|fiscal brasil/i, peso: 0.75, f: {}, tema: 'Brasil: juros e fiscal' },
  {
    re: /selic (sobe|alta)|copom (eleva|sobe)|alta da selic/i,
    peso: 0.8,
    f: { brl: 0.8, brasil: -0.5 },
    tema: 'Selic mais alta (atrai capital, pesa na bolsa)',
  },
  {
    id: 'selicCorte',
    re: /corte (da|na) selic|copom (corta|reduz)|selic (cai|recua)/i,
    peso: 0.8,
    f: { brl: -0.4, brasil: 0.8 },
    tema: 'Corte da Selic (bom para a bolsa)',
  },
  { re: /copom (mant[ée]m|segura)|selic mantida/i, peso: 0.6, f: {}, tema: 'Selic mantida' },
  {
    re: /risco fiscal|d[ée]ficit|gastos p[úu]blicos|arcabou[çc]o/i,
    peso: 0.7,
    f: { brl: -0.8, brasil: -0.6 },
    tema: 'Risco fiscal no Brasil',
  },
  {
    re: /dado fiscal melhor|super[áa]vit|fiscal (melhora|surpreende)/i,
    peso: 0.7,
    f: { brl: 0.7, brasil: 0.5 },
    tema: 'Fiscal melhor que o esperado',
  },
  // Bolsa brasileira
  {
    re: /ibovespa (sobe|avan[çc]a|fecha em alta|renova m[áa]xima|dispara)|bolsa (sobe|avan[çc]a)/i,
    peso: 0.7,
    f: { brasil: 1 },
    tema: 'Ibovespa em alta',
  },
  { re: /ibovespa (cai|recua|fecha em queda|despenca|tomba)|bolsa (cai|recua)/i, peso: 0.7, f: { brasil: -1 }, tema: 'Ibovespa em queda' },
  {
    re: /fluxo estrangeiro (positivo|entra)|investidor estrangeiro (compra|aporta)|entrada de capital estrangeiro/i,
    peso: 0.6,
    f: { brasil: 0.7, brl: 0.5 },
    tema: 'Entrada de capital estrangeiro',
  },
  {
    re: /d[óo]lar (sobe|dispara|avan[çc]a|fecha em alta|renova m[áa]xima)/i,
    peso: 0.7,
    f: { brl: -0.9 },
    tema: 'Dólar subindo contra o real',
  },
  { re: /d[óo]lar (cai|recua|fecha em queda|perde for[çc]a)/i, peso: 0.7, f: { brl: 0.9 }, tema: 'Dólar caindo contra o real' },
  // Commodities e empresas
  { re: /\b(petr[óo]leo|brent|wti|opep|opec)\b|\boil\b/i, peso: 0.6, f: {}, tema: 'Petróleo' },
  {
    re: /petr[óo]leo (sobe|dispara|avan[çc]a)|alta do petr[óo]leo|\boil (prices? )?(rises?|jumps?|rall(y|ies)|surges?)/i,
    peso: 0.7,
    f: { petroleo: 1 },
    tema: 'Petróleo em alta',
  },
  {
    re: /petr[óo]leo (cai|recua|despenca)|queda do petr[óo]leo|\boil (prices? )?(falls?|drops?|slides?|slumps?)/i,
    peso: 0.7,
    f: { petroleo: -1 },
    tema: 'Petróleo em queda',
  },
  { re: /min[ée]rio de ferro|iron ore/i, peso: 0.6, f: {}, tema: 'Minério de ferro' },
  {
    re: /min[ée]rio (de ferro )?(sobe|avan[çc]a|dispara)|iron ore (rises|jumps|rallies)|est[íi]mulo (na|da) china|china stimulus/i,
    peso: 0.7,
    f: { minerio: 0.9 },
    tema: 'Minério de ferro / China em alta',
  },
  {
    re: /min[ée]rio (de ferro )?(cai|recua|despenca)|iron ore (falls|drops|slides)/i,
    peso: 0.7,
    f: { minerio: -0.9 },
    tema: 'Minério de ferro em queda',
  },
  { re: /petrobras|petr4/i, peso: 0.6, f: {}, tema: 'Petrobras' },
  {
    re: /petrobras.{0,60}(lucro (recorde|acima|sobe)|dividendos (acima|extraordin|recorde)|supera|aumenta (a )?produ[çc][ãa]o)/i,
    peso: 0.8,
    f: { petr: 0.9 },
    tema: 'Petrobras com notícia positiva',
  },
  {
    re: /petrobras.{0,60}(preju[íi]zo|interfer[êe]ncia|lucro (cai|recua|abaixo)|corta dividendos|reduz dividendos)/i,
    peso: 0.8,
    f: { petr: -0.9 },
    tema: 'Petrobras com notícia negativa',
  },
  { re: /\bvale\b|vale3/i, peso: 0.5, f: {}, tema: 'Vale' },
  {
    re: /\bvale\b.{0,60}(lucro (recorde|acima|sobe)|produ[çc][ãa]o recorde|dividendos|avan[çc]a|sobe)/i,
    peso: 0.7,
    f: { vale: 0.8 },
    tema: 'Vale com notícia positiva',
  },
  {
    re: /\bvale\b.{0,60}(barragem|rompimento|preju[íi]zo|multa|lucro (cai|recua)|cai|recua)/i,
    peso: 0.7,
    f: { vale: -0.8 },
    tema: 'Vale com notícia negativa',
  },
  { re: /ita[úu]|itub4|bancos/i, peso: 0.5, f: {}, tema: 'Itaú / bancos' },
  { re: /ita[úu].{0,60}(lucro recorde|lucro (sobe|acima)|supera)/i, peso: 0.7, f: { itub: 0.8 }, tema: 'Itaú com resultado forte' },
  {
    re: /ita[úu].{0,60}(lucro (cai|recua|abaixo)|inadimpl[êe]ncia (sobe|cresce))|inadimpl[êe]ncia (sobe|cresce)/i,
    peso: 0.7,
    f: { itub: -0.8 },
    tema: 'Itaú / bancos com notícia negativa',
  },
  // Cripto além do BTC
  { re: /\b(ethereum|ether)\b/i, peso: 0.6, f: {}, tema: 'Ethereum' },
  {
    re: /\b(ethereum|ether|eth)\b.{0,40}(etf (inflows?|approv)|upgrade|rall(y|ies)|surges?)/i,
    peso: 0.75,
    f: { eth: 0.9 },
    tema: 'Ethereum com fluxo positivo',
  },
  {
    re: /\b(ethereum|ether|eth)\b.{0,40}(outflows?|hack|exploit|falls?|slumps?)/i,
    peso: 0.75,
    f: { eth: -0.9 },
    tema: 'Ethereum com notícia negativa',
  },
  { re: /\bsolana\b/i, peso: 0.6, f: {}, tema: 'Solana' },
  { re: /\bsolana\b.{0,40}(etf|inflows?|rall(y|ies)|surges?|record)/i, peso: 0.75, f: { sol: 0.9 }, tema: 'Solana com fluxo positivo' },
  { re: /\bsolana\b.{0,40}(outage|halt|hack|exploit|falls?|slumps?)/i, peso: 0.75, f: { sol: -0.9 }, tema: 'Solana com notícia negativa' },
  { re: /\b(bitcoin|btc|crypto|ethereum)\b|cripto/i, peso: 0.6, f: {}, tema: 'Cripto' },
  { re: /\b(etf (inflows?|approval)|spot etf)\b/i, peso: 0.75, f: { cripto: 0.9 }, tema: 'Fluxo de ETF de cripto' },
  {
    re: /\b(etf outflows?|hack|exploit|exchange (collapse|insolven))/i,
    peso: 0.75,
    f: { cripto: -0.9 },
    tema: 'Saída de ETF / hack / quebra',
  },
  {
    re: /\b(sec|regulat\w+|ban)\b.*(crypto|bitcoin)|(crypto|bitcoin).*\b(sec|regulat\w+|ban)\b/i,
    peso: 0.7,
    f: { cripto: -0.4 },
    tema: 'Regulação de cripto',
  },
  {
    re: /\b(nvidia|apple|microsoft|alphabet|amazon|meta|tesla|nasdaq|ai chips?|semiconductor)\b/i,
    peso: 0.6,
    f: {},
    tema: 'Big techs / Nasdaq',
  },
  {
    re: /\b(beats? (estimates|expectations)|record revenue|strong guidance)\b/i,
    peso: 0.6,
    f: { tech: 0.8, risco: 0.3 },
    tema: 'Resultado acima do esperado',
  },
  {
    re: /\b(miss(es|ed)? (estimates|expectations)|weak guidance|cuts? guidance)\b/i,
    peso: 0.6,
    f: { tech: -0.8, risco: -0.3 },
    tema: 'Resultado abaixo do esperado',
  },
  { re: /\b(dollar (rises|strengthens|rallies|gains)|dxy (up|rises))\b/i, peso: 0.6, f: { usd: 0.8 }, tema: 'Dólar se fortalecendo' },
  { re: /\b(dollar (falls|weakens|slides|drops)|dxy (down|falls))\b/i, peso: 0.6, f: { usd: -0.8 }, tema: 'Dólar se enfraquecendo' },
  {
    re: /\b(treasury yields? (rise|jump|climb)|yields? (rise|jump|climb))\b/i,
    peso: 0.65,
    f: { usd: 0.6, risco: -0.4 },
    tema: 'Juros longos dos EUA subindo',
  },
  {
    re: /\b(treasury yields? (fall|drop|slide)|yields? (fall|drop|slide))\b/i,
    peso: 0.65,
    f: { usd: -0.6, risco: 0.4 },
    tema: 'Juros longos dos EUA caindo',
  },
  // empresas e moedas com fator próprio (notícia da própria empresa pesa mais que o setor)
  {
    re: /\b(nvidia|nvda)\b.{0,50}(beats?|record|surges?|jumps?|soars?|rall(y|ies)|upgrades?|inflows?|approv\w*|partnership)/i,
    peso: 0.75,
    f: { nvda: 0.9 },
    tema: 'Nvidia com notícia positiva',
  },
  {
    re: /\b(nvidia|nvda)\b.{0,50}(falls?|slumps?|plunges?|tumbles?|downgrades?|probe|lawsuit|recalls?|miss(es|ed)?|hack|outflows?|bans?)/i,
    peso: 0.75,
    f: { nvda: -0.9 },
    tema: 'Nvidia com notícia negativa',
  },
  {
    re: /\b(apple|aapl|iphone)\b.{0,50}(beats?|record|surges?|jumps?|soars?|rall(y|ies)|upgrades?|inflows?|approv\w*|partnership)/i,
    peso: 0.75,
    f: { aapl: 0.9 },
    tema: 'Apple com notícia positiva',
  },
  {
    re: /\b(apple|aapl|iphone)\b.{0,50}(falls?|slumps?|plunges?|tumbles?|downgrades?|probe|lawsuit|recalls?|miss(es|ed)?|hack|outflows?|bans?)/i,
    peso: 0.75,
    f: { aapl: -0.9 },
    tema: 'Apple com notícia negativa',
  },
  {
    re: /\b(microsoft|msft|azure)\b.{0,50}(beats?|record|surges?|jumps?|soars?|rall(y|ies)|upgrades?|inflows?|approv\w*|partnership)/i,
    peso: 0.75,
    f: { msft: 0.9 },
    tema: 'Microsoft com notícia positiva',
  },
  {
    re: /\b(microsoft|msft|azure)\b.{0,50}(falls?|slumps?|plunges?|tumbles?|downgrades?|probe|lawsuit|recalls?|miss(es|ed)?|hack|outflows?|bans?)/i,
    peso: 0.75,
    f: { msft: -0.9 },
    tema: 'Microsoft com notícia negativa',
  },
  {
    re: /\b(tesla|tsla)\b.{0,50}(beats?|record|surges?|jumps?|soars?|rall(y|ies)|upgrades?|inflows?|approv\w*|partnership)/i,
    peso: 0.75,
    f: { tsla: 0.9 },
    tema: 'Tesla com notícia positiva',
  },
  {
    re: /\b(tesla|tsla)\b.{0,50}(falls?|slumps?|plunges?|tumbles?|downgrades?|probe|lawsuit|recalls?|miss(es|ed)?|hack|outflows?|bans?)/i,
    peso: 0.75,
    f: { tsla: -0.9 },
    tema: 'Tesla com notícia negativa',
  },
  {
    re: /\b(xrp|ripple)\b.{0,50}(beats?|record|surges?|jumps?|soars?|rall(y|ies)|upgrades?|inflows?|approv\w*|partnership)/i,
    peso: 0.75,
    f: { xrp: 0.9 },
    tema: 'XRP com notícia positiva',
  },
  {
    re: /\b(xrp|ripple)\b.{0,50}(falls?|slumps?|plunges?|tumbles?|downgrades?|probe|lawsuit|recalls?|miss(es|ed)?|hack|outflows?|bans?)/i,
    peso: 0.75,
    f: { xrp: -0.9 },
    tema: 'XRP com notícia negativa',
  },
  {
    re: /\b(binance|bnb)\b.{0,50}(beats?|record|surges?|jumps?|soars?|rall(y|ies)|upgrades?|inflows?|approv\w*|partnership)/i,
    peso: 0.75,
    f: { bnb: 0.9 },
    tema: 'BNB com notícia positiva',
  },
  {
    re: /\b(binance|bnb)\b.{0,50}(falls?|slumps?|plunges?|tumbles?|downgrades?|probe|lawsuit|recalls?|miss(es|ed)?|hack|outflows?|bans?)/i,
    peso: 0.75,
    f: { bnb: -0.9 },
    tema: 'BNB com notícia negativa',
  },
];

// Exposição de cada ativo aos fatores (sinal positivo = fator sobe, ativo sobe)
const EXPOSURE = {
  'XAU/USD': { usd: -0.7, refugio: 1, risco: -0.2 },
  'EUR/USD': { usd: -1, eur: 1, risco: 0.1 },
  NDX: { risco: 1, tech: 1, usd: -0.3 },
  'BTC/USD': { risco: 0.8, cripto: 1, usd: -0.3 },
  'USD/BRL': { usd: 0.7, brl: -1, risco: -0.5 },
  'ETH/USD': { risco: 0.8, cripto: 0.9, eth: 1, usd: -0.3 },
  'SOL/USD': { risco: 0.9, cripto: 0.9, sol: 1, usd: -0.3 },
  'BNB/USD': { risco: 0.8, cripto: 0.9, bnb: 1, usd: -0.3 },
  'XRP/USD': { risco: 0.8, cripto: 0.9, xrp: 1, usd: -0.3 },
  QQQ: { risco: 1, tech: 1, usd: -0.3 },
  NVDA: { nvda: 1, tech: 0.9, risco: 0.8 },
  AAPL: { aapl: 1, tech: 0.8, risco: 0.6 },
  MSFT: { msft: 1, tech: 0.8, risco: 0.6 },
  TSLA: { tsla: 1, tech: 0.6, risco: 0.9 },
  // B3 (WIN usa o Ibovespa como referência; WDO segue o dólar contra o real)
  WIN: { brasil: 1, risco: 0.6, brl: 0.4, usd: -0.3, petroleo: 0.2, minerio: 0.2 },
  IBOV: { brasil: 1, risco: 0.6, brl: 0.4, usd: -0.3, petroleo: 0.2, minerio: 0.2 },
  BOVA11: { brasil: 1, risco: 0.6, brl: 0.4, usd: -0.3, petroleo: 0.2, minerio: 0.2 },
  WDO: { usd: 0.7, brl: -1, risco: -0.5 },
  PETR4: { petr: 1, petroleo: 0.9, brasil: 0.5, risco: 0.3 },
  VALE3: { vale: 1, minerio: 0.9, brasil: 0.4, risco: 0.4 },
  ITUB4: { itub: 1, brasil: 0.8, risco: 0.3 },
};

// Palavras que tornam a notícia relevante para cada ativo
const RELEVANCE = {
  'XAU/USD': /gold|bullion|xau|ouro|fed|fomc|inflation|cpi|dollar|yields?|war|geopolit|safe.haven|payrolls?|tariff/i,
  'EUR/USD': /euro|eur\b|ecb|lagarde|eurozone|dollar|fed|fomc|cpi|payrolls?|germany|bce/i,
  NDX: /nasdaq|tech|nvidia|apple|microsoft|alphabet|amazon|meta|tesla|earnings|fed|fomc|cpi|yields?|ai\b|semiconductor|tariff/i,
  'BTC/USD': /bitcoin|btc|crypto|cripto|etf|sec\b|ethereum|stablecoin|fed|fomc|liquidity/i,
  'USD/BRL': /brazil|brasil|real\b|brl|copom|selic|haddad|lula|fiscal|dollar|d[óo]lar|c[âa]mbio|fed|fomc|commodit/i,
  'ETH/USD': /ethereum|ether\b|\beth\b|crypto|cripto|etf|sec\b|stablecoin|fed|fomc|defi/i,
  'SOL/USD': /solana|\bsol\b|crypto|cripto|etf|sec\b|fed|fomc|memecoin/i,
  'BNB/USD': /binance|\bbnb\b|\bcz\b|crypto|cripto|sec\b|fed|fomc/i,
  'XRP/USD': /\bxrp\b|ripple|crypto|cripto|etf|sec\b|fed|fomc/i,
  QQQ: /nasdaq|qqq|tech|nvidia|apple|microsoft|alphabet|amazon|meta|tesla|earnings|fed|fomc|cpi|yields?|ai\b|semiconductor|tariff/i,
  NVDA: /nvidia|nvda|jensen huang|gpus?|chips?|semiconductor|ai\b|data ?cent|export|nasdaq|earnings|fed|fomc/i,
  AAPL: /apple|aapl|iphone|tim cook|app store|tariff|china|nasdaq|earnings|fed|fomc/i,
  MSFT: /microsoft|msft|azure|openai|nadella|cloud|ai\b|nasdaq|earnings|fed|fomc/i,
  TSLA: /tesla|tsla|musk|\bev\b|electric vehicle|robotaxi|deliveries|nasdaq|earnings|fed|fomc/i,
  WIN: /ibovespa|bolsa|b3\b|mini ?[íi]ndice|copom|selic|fiscal|d[óo]lar|estrangeiro|petrobras|vale\b|ita[úu]|brazil|brasil|fed|fomc/i,
  IBOV: /ibovespa|bolsa|b3\b|copom|selic|fiscal|d[óo]lar|estrangeiro|petrobras|vale\b|ita[úu]|brazil|brasil|fed|fomc/i,
  BOVA11: /ibovespa|bova11|bolsa|b3\b|copom|selic|fiscal|estrangeiro|brazil|brasil|fed|fomc/i,
  WDO: /d[óo]lar|c[âa]mbio|real\b|brl|copom|selic|fiscal|fed|fomc|haddad|lula|brazil|brasil/i,
  PETR4: /petrobras|petr4|petr[óo]leo|brent|wti|opep|opec|\boil\b|ibovespa|dividend/i,
  VALE3: /\bvale\b|vale3|min[ée]rio|iron ore|china|ibovespa|dividend/i,
  ITUB4: /ita[úu]|itub4|bancos?\b|selic|copom|inadimpl|cr[ée]dito|ibovespa|dividend/i,
};

export const SOURCE_WEIGHT = {
  reuters: 1,
  bloomberg: 1,
  'wall street journal': 0.95,
  wsj: 0.95,
  'financial times': 0.95,
  cnbc: 0.85,
  marketwatch: 0.8,
  yahoo: 0.7,
  coindesk: 0.8,
  'the block': 0.75,
  valor: 0.85,
  infomoney: 0.75,
  kitco: 0.8,
  estadão: 0.85,
  estadao: 0.85,
  folha: 0.85,
  g1: 0.8,
  'cnn brasil': 0.8,
  exame: 0.75,
  'money times': 0.7,
  investing: 0.7,
  'bloomberg línea': 0.85,
  'agência brasil': 0.75,
  fxstreet: 0.7,
};

function sourceWeight(src = '') {
  const s = src.toLowerCase();
  for (const [k, w] of Object.entries(SOURCE_WEIGHT)) if (s.includes(k)) return w;
  return 0.6;
}

export function scoreNews(item, symbol, now = Date.now()) {
  const text = `${item.titulo} ${item.resumo || ''}`;
  const relevant = item.relevanteFonte || RELEVANCE[symbol]?.test(text);
  const matched = RULES.filter((r) => r.re.test(text));
  const ids = new Set(matched.map((r) => r.id).filter(Boolean));
  const hits = matched.filter((r) => !r.anuladoPor || !r.anuladoPor.some((x) => ids.has(x)));
  const factors = {};
  let importancia = 0;
  for (const h of hits) {
    importancia = Math.max(importancia, h.peso);
    for (const [k, v] of Object.entries(h.f)) factors[k] = (factors[k] || 0) + v;
  }
  // importância informada pela fonte (brapi: 1 pequena .. 5 move o mercado)
  if (typeof item.importancia === 'number') importancia = Math.max(importancia, Math.min(1, item.importancia / 5) * 0.95);
  const exp = EXPOSURE[symbol] || {};
  let direcao = 0;
  for (const [k, v] of Object.entries(factors)) direcao += (exp[k] || 0) * v;
  // sentimento vindo do provedor (Alpha Vantage) entra como ajuste
  if (typeof item.sentimento === 'number') direcao += item.sentimento * 0.5;

  const idadeH = Math.max(0, (now - item.t) / 3600000);
  const recencia = Math.max(0.25, Math.exp(-idadeH / 72));
  const impacto = Math.round(
    100 *
      Math.min(
        1,
        (importancia || 0.25) *
          (relevant ? 1 : 0.4) *
          sourceWeight(item.fonte) *
          (0.6 + 0.4 * recencia) *
          (1 + Math.min(hits.length, 4) * 0.08),
      ),
  );
  const dir = direcao > 0.15 ? 'alta' : direcao < -0.15 ? 'baixa' : 'neutro';
  const nivel = impacto >= 65 ? 'Alto' : impacto >= 40 ? 'Médio' : 'Baixo';
  const temas = [...new Set(hits.map((h) => h.tema))];
  const porqueBase = temas.length
    ? `Temas: ${temas.join(', ')}. ${dir === 'neutro' ? 'Direção para o ativo não está clara pelo texto.' : `Pressão de ${dir} para ${symbol} pelos fatores ${Object.keys(factors).join(', ')}.`}`
    : 'Sem tema macro forte identificado no texto.';
  const porque = item.motivo ? `${item.motivo} ${porqueBase}` : porqueBase;
  return { ...item, impacto, nivel, direcao: dir, forcaDirecao: Number(direcao.toFixed(2)), temas, porque, relevante: Boolean(relevant) };
}

export function consolidate(scoredByHorizon) {
  const out = {};
  let total = 0;
  let peso = 0;
  const pesos = { aovivo: 1, '7d': 0.8, '1m': 0.6, '6m': 0.4, '1a': 0.3 };
  for (const [h, items] of Object.entries(scoredByHorizon)) {
    const s = items.reduce((acc, n) => acc + (n.direcao === 'alta' ? 1 : n.direcao === 'baixa' ? -1 : 0) * n.impacto, 0);
    const w = items.reduce((acc, n) => acc + n.impacto, 0) || 1;
    out[h] = Number((s / w).toFixed(2));
    total += out[h] * (pesos[h] || 0.5);
    peso += pesos[h] || 0.5;
  }
  const geral = peso ? total / peso : 0;
  return {
    porHorizonte: out,
    geral: Number(geral.toFixed(2)),
    leitura:
      geral > 0.15
        ? 'Noticiário pressiona para ALTA'
        : geral < -0.15
          ? 'Noticiário pressiona para BAIXA'
          : 'Noticiário misto / sem direção',
  };
}
