// Configuração central. Chaves vêm do ambiente (.env), nunca do código.
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const envFile = join(root, '.env');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}

export const ROOT = root;
export const PORT = Number(process.env.PORT || 8080);
export const KEYS = {
  twelvedata: process.env.TWELVEDATA_API_KEY || '',
  finnhub: process.env.FINNHUB_API_KEY || '',
  alphavantage: process.env.ALPHAVANTAGE_API_KEY || '',
  anthropic: process.env.ANTHROPIC_API_KEY || '',
};
export const ANTHROPIC_MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-5';
export const TWELVEDATA_WS = process.env.TWELVEDATA_WS === '1';
// Espelhos públicos de dados de mercado da Binance: funcionam também de servidores nos EUA (ex.: Vercel),
// onde api.binance.com responde 451.
export const BINANCE_WS_URL = process.env.BINANCE_WS_URL || 'wss://data-stream.binance.vision/ws';
export const BINANCE_REST_URL = process.env.BINANCE_REST_URL || 'https://data-api.binance.vision';
export const FORCE_SIMULATED = process.env.SIMULATED === '1';

// Ativos. "td" = símbolo na Twelve Data; "binance" = par na Binance.
// NDX (índice) exige plano pago na Twelve Data; no plano grátis use QQQ como proxy (NDX_PROXY=QQQ).
export const SYMBOLS = {
  'XAU/USD': { nome: 'Ouro x Dólar', classe: 'fx', decimals: 2, td: 'XAU/USD', base: 4100, vol: 0.0009 },
  'BTC/USD': { nome: 'Bitcoin', classe: 'crypto', decimals: 1, binance: 'BTCUSDT', td: 'BTC/USD', base: 95000, vol: 0.0015 },
  'EUR/USD': { nome: 'Euro x Dólar', classe: 'fx', decimals: 5, td: 'EUR/USD', base: 1.16, vol: 0.0003 },
  NDX: { nome: 'Nasdaq 100', classe: 'index', decimals: 1, td: process.env.NDX_PROXY || 'NDX', base: 21000, vol: 0.0007 },
  'USD/BRL': { nome: 'Dólar x Real', classe: 'fx', decimals: 4, td: 'USD/BRL', base: 5.4, vol: 0.0005 },
};

export const TIMEFRAMES = {
  M1: { sec: 60, td: '1min', binance: '1m' },
  M5: { sec: 300, td: '5min', binance: '5m' },
  M15: { sec: 900, td: '15min', binance: '15m' },
  H1: { sec: 3600, td: '1h', binance: '1h' },
  H4: { sec: 14400, td: '4h', binance: '4h' },
  D1: { sec: 86400, td: '1day', binance: '1d' },
};
