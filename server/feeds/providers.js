// Fontes de preço. Cada fonte expõe: history(symbol, tf) -> velas; subscribe(symbol, onTick) -> unsubscribe
import { KEYS, TWELVEDATA_WS, BINANCE_WS_URL, BINANCE_REST_URL, SYMBOLS, TIMEFRAMES, FORCE_SIMULATED } from '../config.js';
import { b3, redact } from './b3.js';
import { record } from '../metrics.js';

const log = (...a) => console.log('[feed]', ...a);

async function getJSON(url, timeoutMs = 10000) {
  const fonte = url.includes('binance') ? 'binance' : url.includes('twelvedata') ? 'twelvedata' : 'outra';
  let res;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) {
    record(fonte, false, `sem conexão (${e.cause?.code || e.name})`);
    throw new Error(`${fonte} sem conexão (${e.cause?.code || e.name}).`);
  }
  if (!res.ok) {
    record(fonte, false, `HTTP ${res.status}`);
    throw new Error(`HTTP ${res.status} em ${redact(url)}`);
  }
  record(fonte, true);
  return res.json();
}

// ---------------- Binance (BTC, sem chave, tempo real) ----------------
const binance = {
  id: 'binance',
  meta: () => ({ atrasoMin: 0, fonte: 'Binance' }),
  async history(symbol, tf) {
    const s = SYMBOLS[symbol];
    const data = await getJSON(`${BINANCE_REST_URL}/api/v3/klines?symbol=${s.binance}&interval=${TIMEFRAMES[tf].binance}&limit=500`);
    return data.map((k) => ({ t: k[0] / 1000, o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5] }));
  },
  subscribe(symbol, onTick) {
    const s = SYMBOLS[symbol];
    let ws;
    let closed = false;
    const open = () => {
      ws = new WebSocket(`${BINANCE_WS_URL}/${s.binance.toLowerCase()}@trade`);
      ws.onmessage = (ev) => {
        const m = JSON.parse(ev.data);
        onTick(+m.p, m.T, +m.q);
      };
      ws.onclose = () => !closed && setTimeout(open, 3000);
      ws.onerror = () => ws.close();
    };
    open();
    return () => {
      closed = true;
      ws?.close();
    };
  },
};

// ---------------- Twelve Data (ouro, forex, índices) ----------------
const twelvedata = {
  id: 'twelvedata',
  meta: () => ({ atrasoMin: 0, fonte: 'Twelve Data' }),
  async history(symbol, tf) {
    const s = SYMBOLS[symbol];
    const url = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(s.td)}&interval=${TIMEFRAMES[tf].td}&outputsize=500&order=ASC&timezone=UTC&apikey=${KEYS.twelvedata}`;
    const data = await getJSON(url);
    if (data.status === 'error') throw new Error(`Twelve Data: ${data.message}`);
    return data.values.map((v) => ({
      t: Date.parse(v.datetime.replace(' ', 'T') + 'Z') / 1000,
      o: +v.open,
      h: +v.high,
      l: +v.low,
      c: +v.close,
      v: +(v.volume || 0),
    }));
  },
  subscribe(symbol, onTick) {
    const s = SYMBOLS[symbol];
    if (TWELVEDATA_WS) {
      let ws;
      let closed = false;
      let hb;
      const open = () => {
        ws = new WebSocket(`wss://ws.twelvedata.com/v1/quotes/price?apikey=${KEYS.twelvedata}`);
        ws.onopen = () => {
          ws.send(JSON.stringify({ action: 'subscribe', params: { symbols: s.td } }));
          hb = setInterval(() => ws.readyState === 1 && ws.send(JSON.stringify({ action: 'heartbeat' })), 10000);
        };
        ws.onmessage = (ev) => {
          const m = JSON.parse(ev.data);
          if (m.event === 'price') onTick(+m.price, m.timestamp * 1000, +(m.day_volume || 0));
          if (m.event === 'subscribe-status' && m.status !== 'ok') log('Twelve Data WS:', JSON.stringify(m.fails || m));
        };
        ws.onclose = () => {
          clearInterval(hb);
          if (!closed) setTimeout(open, 5000);
        };
        ws.onerror = () => ws.close();
      };
      open();
      return () => {
        closed = true;
        ws?.close();
      };
    }
    // Plano grátis: consulta /price periodicamente (8 req/min no free -> 1 a cada 8s por ativo)
    const timer = setInterval(async () => {
      try {
        const d = await getJSON(`https://api.twelvedata.com/price?symbol=${encodeURIComponent(s.td)}&apikey=${KEYS.twelvedata}`);
        if (d.price) onTick(+d.price, Date.now(), 0);
      } catch (e) {
        log(e.message);
      }
    }, 8000);
    return () => clearInterval(timer);
  },
};

// ---------------- Simulador (sem chave/sem internet). Sempre marcado como SIMULADO na tela. ----------------
function rand(seed) {
  let x = seed;
  return () => {
    x = (x * 1664525 + 1013904223) % 4294967296;
    return x / 4294967296;
  };
}
const simulated = {
  id: 'simulado',
  meta: () => ({ atrasoMin: 0, fonte: 'simulador' }),
  async history(symbol, tf) {
    const s = SYMBOLS[symbol];
    const sec = TIMEFRAMES[tf].sec;
    // semente por ativo: ativos com nomes do mesmo tamanho não ficam com gráficos iguais
    const seed = [...symbol].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
    const r = rand((seed + sec) % 4294967296);
    const now = Math.floor(Date.now() / 1000 / sec) * sec;
    const out = [];
    let p = s.base;
    let drift = 0;
    const scale = s.vol * Math.sqrt(sec / 60);
    for (let i = 499; i >= 1; i--) {
      if (i % 40 === 0) drift = (r() - 0.5) * scale * 0.6;
      const o = p;
      const c = o * (1 + drift + (r() - 0.5) * scale * 2);
      const h = Math.max(o, c) * (1 + r() * scale);
      const l = Math.min(o, c) * (1 - r() * scale);
      out.push({ t: now - i * sec, o, h, l, c, v: Math.round(r() * 1000) });
      p = c;
    }
    return out;
  },
  subscribe(symbol, onTick, lastPrice) {
    const s = SYMBOLS[symbol];
    let p = lastPrice || s.base;
    const r = rand(Date.now() % 100000);
    const timer = setInterval(() => {
      p = p * (1 + (r() - 0.5) * s.vol * 0.5);
      onTick(p, Date.now(), 1);
    }, 1000);
    return () => clearInterval(timer);
  },
};

export function pickProvider(symbol) {
  const s = SYMBOLS[symbol];
  if (FORCE_SIMULATED) return simulated;
  if (s.fonte === 'binance') return binance;
  if (s.fonte === 'b3') return b3;
  if (s.fonte === 'twelvedata' && KEYS.twelvedata) return twelvedata;
  return simulated;
}

export { simulated };
