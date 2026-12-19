// Configuração central. Chaves vêm do ambiente (.env), nunca do código.
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { ASSETS } from './platforms.js';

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

// Ativos e plataformas ficam em server/platforms.js. SYMBOLS continua exportado para os módulos existentes.
export const SYMBOLS = ASSETS;
export const BRAPI_TOKEN = process.env.BRAPI_TOKEN || '';

export const TIMEFRAMES = {
  M1: { sec: 60, td: '1min', binance: '1m' },
  M5: { sec: 300, td: '5min', binance: '5m' },
  M15: { sec: 900, td: '15min', binance: '15m' },
  H1: { sec: 3600, td: '1h', binance: '1h' },
  H4: { sec: 14400, td: '4h', binance: '4h' },
  D1: { sec: 86400, td: '1day', binance: '1d' },
};
