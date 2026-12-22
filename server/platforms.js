// Registro de plataformas do newpurotrader.
// Cada plataforma define: ativos, moeda da conta, especificação de contrato/lote, sessões de pregão e fonte de dados.
// O site NÃO envia ordens a nenhuma plataforma: isto descreve como cada mercado funciona para a leitura e a calculadora.

// ---------- Ativos (únicos no site inteiro; um ativo pode aparecer em mais de uma plataforma) ----------
// fonte: 'binance' | 'twelvedata' | 'b3'. base/vol alimentam o simulador quando a fonte falha.
export const ASSETS = {
  // MT5 (CFD / forex)
  'XAU/USD': {
    nome: 'Ouro x Dólar',
    curto: 'Ouro',
    classe: 'fx',
    decimals: 2,
    fonte: 'twelvedata',
    td: 'XAU/USD',
    base: 4100,
    vol: 0.0009,
  },
  'EUR/USD': {
    nome: 'Euro x Dólar',
    curto: 'Euro',
    classe: 'fx',
    decimals: 5,
    fonte: 'twelvedata',
    td: 'EUR/USD',
    base: 1.16,
    vol: 0.0003,
  },
  'USD/BRL': {
    nome: 'Dólar x Real',
    curto: 'Dólar x real',
    classe: 'fx',
    decimals: 4,
    fonte: 'twelvedata',
    td: 'USD/BRL',
    base: 5.4,
    vol: 0.0005,
  },
  NDX: {
    nome: 'Nasdaq 100',
    curto: 'Nasdaq 100',
    classe: 'index',
    decimals: 1,
    fonte: 'twelvedata',
    base: 21000,
    vol: 0.0007,
    // lido na hora: o .env é carregado depois deste módulo
    get td() {
      return process.env.NDX_PROXY || 'NDX';
    },
  },
  // Cripto (Binance, sem chave)
  'BTC/USD': {
    nome: 'Bitcoin',
    curto: 'Bitcoin',
    classe: 'crypto',
    decimals: 1,
    fonte: 'binance',
    binance: 'BTCUSDT',
    td: 'BTC/USD',
    base: 95000,
    vol: 0.0015,
  },
  'ETH/USD': {
    nome: 'Ethereum',
    curto: 'Ethereum',
    classe: 'crypto',
    decimals: 2,
    fonte: 'binance',
    binance: 'ETHUSDT',
    base: 3500,
    vol: 0.002,
  },
  'SOL/USD': {
    nome: 'Solana',
    curto: 'Solana',
    classe: 'crypto',
    decimals: 2,
    fonte: 'binance',
    binance: 'SOLUSDT',
    base: 180,
    vol: 0.003,
  },
  'BNB/USD': { nome: 'BNB', curto: 'BNB', classe: 'crypto', decimals: 2, fonte: 'binance', binance: 'BNBUSDT', base: 650, vol: 0.002 },
  'XRP/USD': { nome: 'XRP', curto: 'XRP', classe: 'crypto', decimals: 4, fonte: 'binance', binance: 'XRPUSDT', base: 2.2, vol: 0.003 },
  // Ações e ETFs dos EUA (pregão regular de Nova York, Twelve Data)
  QQQ: {
    nome: 'Invesco QQQ (ETF da Nasdaq 100)',
    curto: 'QQQ',
    classe: 'usacao',
    decimals: 2,
    fonte: 'twelvedata',
    td: 'QQQ',
    base: 520,
    vol: 0.0009,
  },
  AAPL: { nome: 'Apple', curto: 'Apple', classe: 'usacao', decimals: 2, fonte: 'twelvedata', td: 'AAPL', base: 240, vol: 0.0012 },
  NVDA: { nome: 'Nvidia', curto: 'Nvidia', classe: 'usacao', decimals: 2, fonte: 'twelvedata', td: 'NVDA', base: 150, vol: 0.002 },
  MSFT: { nome: 'Microsoft', curto: 'Microsoft', classe: 'usacao', decimals: 2, fonte: 'twelvedata', td: 'MSFT', base: 450, vol: 0.0011 },
  TSLA: { nome: 'Tesla', curto: 'Tesla', classe: 'usacao', decimals: 2, fonte: 'twelvedata', td: 'TSLA', base: 350, vol: 0.0025 },
  // B3: brapi.dev (principal) → Yahoo Finance → simulado. WDO não existe na rota de cotação da brapi: vai direto ao Yahoo.
  WIN: {
    nome: 'Mini índice',
    curto: 'Mini índice',
    classe: 'b3futuro',
    decimals: 0,
    fonte: 'b3',
    yahoo: '^BVSP',
    brapi: '^BVSP',
    base: 130000,
    vol: 0.0006,
    referencia: 'Referência: Ibovespa à vista (^BVSP). Não é a cotação do contrato futuro WIN, que tem ágio e vencimento.',
  },
  WDO: {
    nome: 'Mini dólar',
    curto: 'Mini dólar',
    classe: 'b3futuro',
    decimals: 1,
    fonte: 'b3',
    yahoo: 'USDBRL=X',
    escala: 1000,
    base: 5400,
    vol: 0.0005,
    referencia:
      'Referência: dólar comercial à vista (USDBRL=X) × 1.000. Não é a cotação do contrato futuro WDO, que tem ágio e vencimento.',
  },
  IBOV: {
    nome: 'Ibovespa',
    curto: 'Ibovespa',
    classe: 'b3indice',
    decimals: 0,
    fonte: 'b3',
    yahoo: '^BVSP',
    brapi: '^BVSP',
    base: 130000,
    vol: 0.0006,
  },
  PETR4: {
    nome: 'Petrobras PN',
    curto: 'Petrobras',
    classe: 'b3acao',
    decimals: 2,
    fonte: 'b3',
    yahoo: 'PETR4.SA',
    brapi: 'PETR4',
    base: 38,
    vol: 0.001,
  },
  VALE3: {
    nome: 'Vale ON',
    curto: 'Vale',
    classe: 'b3acao',
    decimals: 2,
    fonte: 'b3',
    yahoo: 'VALE3.SA',
    brapi: 'VALE3',
    base: 60,
    vol: 0.001,
  },
  ITUB4: {
    nome: 'Itaú Unibanco PN',
    curto: 'Itaú',
    classe: 'b3acao',
    decimals: 2,
    fonte: 'b3',
    yahoo: 'ITUB4.SA',
    brapi: 'ITUB4',
    base: 36,
    vol: 0.0009,
  },
  BOVA11: {
    nome: 'ETF Ibovespa',
    curto: 'BOVA11',
    classe: 'b3acao',
    decimals: 2,
    fonte: 'b3',
    yahoo: 'BOVA11.SA',
    brapi: 'BOVA11',
    base: 125,
    vol: 0.0007,
  },
};

// ---------- Plataformas ----------
// contratos: valorPorPontoPorLote = quanto 1 unidade de preço vale na moeda do P&L para 1 lote/contrato/ação.
export const PLATFORMS = {
  mt5: {
    id: 'mt5',
    nome: 'MetaTrader 5',
    descricao: 'Ouro, câmbio e Nasdaq em CFD, conta em dólar.',
    moeda: 'USD',
    ativos: ['XAU/USD', 'EUR/USD', 'USD/BRL', 'NDX', 'BTC/USD'],
    sessoes: ['asia', 'londres', 'novayork'],
    fonte: 'Twelve Data (ouro, câmbio, Nasdaq) e Binance (BTC)',
    contratos: {
      'XAU/USD': { lote: '100 oz', unidade: 'lote', valorPorPontoPorLote: 100, loteMin: 0.01, passo: 0.01 },
      'EUR/USD': { lote: '100.000 EUR', unidade: 'lote', valorPorPontoPorLote: 100000, loteMin: 0.01, passo: 0.01 },
      'BTC/USD': { lote: '1 BTC', unidade: 'lote', valorPorPontoPorLote: 1, loteMin: 0.01, passo: 0.01 },
      NDX: { lote: '1 contrato CFD (US100, US$ 1 por ponto)', unidade: 'lote', valorPorPontoPorLote: 1, loteMin: 0.1, passo: 0.1 },
      'USD/BRL': {
        lote: '100.000 USD (resultado em reais)',
        unidade: 'lote',
        valorPorPontoPorLote: 100000,
        loteMin: 0.01,
        passo: 0.01,
        moedaPnL: 'BRL',
      },
    },
  },
  b3: {
    id: 'b3',
    nome: 'B3',
    descricao: 'Mini índice, mini dólar e ações brasileiras, conta em reais.',
    moeda: 'BRL',
    ativos: ['WIN', 'WDO', 'IBOV', 'PETR4', 'VALE3', 'ITUB4', 'BOVA11'],
    sessoes: ['b3futuros', 'b3acoes'],
    fonte: 'brapi.dev (principal) e Yahoo Finance, com atraso de cerca de 15 min',
    atrasoMin: 15,
    contratos: {
      WIN: { lote: 'mini contrato (R$ 0,20 por ponto)', unidade: 'contrato', valorPorPontoPorLote: 0.2, loteMin: 1, passo: 1 },
      WDO: { lote: 'mini contrato (R$ 10 por ponto)', unidade: 'contrato', valorPorPontoPorLote: 10, loteMin: 1, passo: 1 },
      PETR4: {
        lote: 'ação (lote padrão de 100, fracionário de 1)',
        unidade: 'ação',
        valorPorPontoPorLote: 1,
        loteMin: 1,
        passo: 1,
        lotePadrao: 100,
      },
      VALE3: {
        lote: 'ação (lote padrão de 100, fracionário de 1)',
        unidade: 'ação',
        valorPorPontoPorLote: 1,
        loteMin: 1,
        passo: 1,
        lotePadrao: 100,
      },
      ITUB4: {
        lote: 'ação (lote padrão de 100, fracionário de 1)',
        unidade: 'ação',
        valorPorPontoPorLote: 1,
        loteMin: 1,
        passo: 1,
        lotePadrao: 100,
      },
      BOVA11: {
        lote: 'cota (lote padrão de 100, fracionário de 1)',
        unidade: 'cota',
        valorPorPontoPorLote: 1,
        loteMin: 1,
        passo: 1,
        lotePadrao: 100,
      },
      // IBOV é índice: não se negocia diretamente (use WIN ou BOVA11)
    },
  },
  cripto: {
    id: 'cripto',
    nome: 'Cripto',
    descricao: 'Bitcoin, Ethereum, Solana, BNB e XRP à vista, cotação da Binance.',
    moeda: 'USD',
    ativos: ['BTC/USD', 'ETH/USD', 'SOL/USD', 'BNB/USD', 'XRP/USD'],
    sessoes: ['asia', 'londres', 'novayork'],
    fonte: 'Binance (tempo real, sem chave)',
    contratos: {
      'BTC/USD': { lote: '1 BTC', unidade: 'BTC', valorPorPontoPorLote: 1, loteMin: 0.00001, passo: 0.00001 },
      'ETH/USD': { lote: '1 ETH', unidade: 'ETH', valorPorPontoPorLote: 1, loteMin: 0.0001, passo: 0.0001 },
      'SOL/USD': { lote: '1 SOL', unidade: 'SOL', valorPorPontoPorLote: 1, loteMin: 0.001, passo: 0.001 },
      'BNB/USD': { lote: '1 BNB', unidade: 'BNB', valorPorPontoPorLote: 1, loteMin: 0.001, passo: 0.001 },
      'XRP/USD': { lote: '1 XRP', unidade: 'XRP', valorPorPontoPorLote: 1, loteMin: 1, passo: 1 },
    },
  },
  nasdaq: {
    id: 'nasdaq',
    nome: 'Nasdaq',
    descricao: 'Ações e ETFs dos EUA no pregão de Nova York (9h30 às 16h ET), conta em dólar.',
    moeda: 'USD',
    ativos: ['NDX', 'QQQ', 'NVDA', 'AAPL', 'MSFT', 'TSLA'],
    sessoes: ['novayork'],
    fonte: 'Twelve Data (pregão regular de Nova York)',
    contratos: {
      NDX: { lote: '1 contrato CFD (US100, US$ 1 por ponto)', unidade: 'lote', valorPorPontoPorLote: 1, loteMin: 0.1, passo: 0.1 },
      QQQ: { lote: 'cota (fracionário de 1)', unidade: 'cota', valorPorPontoPorLote: 1, loteMin: 1, passo: 1 },
      NVDA: { lote: 'ação (fracionário de 1)', unidade: 'ação', valorPorPontoPorLote: 1, loteMin: 1, passo: 1 },
      AAPL: { lote: 'ação (fracionário de 1)', unidade: 'ação', valorPorPontoPorLote: 1, loteMin: 1, passo: 1 },
      MSFT: { lote: 'ação (fracionário de 1)', unidade: 'ação', valorPorPontoPorLote: 1, loteMin: 1, passo: 1 },
      TSLA: { lote: 'ação (fracionário de 1)', unidade: 'ação', valorPorPontoPorLote: 1, loteMin: 1, passo: 1 },
    },
  },
};

export const DEFAULT_PLATFORM = 'mt5';

export function getPlatform(id) {
  return PLATFORMS[id] || null;
}

export function getContract(platformId, symbol) {
  return PLATFORMS[platformId]?.contratos[symbol] || null;
}

// Lista pública para /api/config (sem detalhes internos do simulador)
export function platformList() {
  return Object.values(PLATFORMS).map((p) => ({
    id: p.id,
    nome: p.nome,
    descricao: p.descricao,
    moeda: p.moeda,
    sessoes: p.sessoes,
    fonte: p.fonte,
    atrasoMin: p.atrasoMin || 0,
    ativos: p.ativos.map((s) => ({
      symbol: s,
      nome: ASSETS[s].nome,
      curto: ASSETS[s].curto,
      classe: ASSETS[s].classe,
      decimals: ASSETS[s].decimals,
      referencia: ASSETS[s].referencia || null,
      contrato: p.contratos[s] || null,
    })),
  }));
}
