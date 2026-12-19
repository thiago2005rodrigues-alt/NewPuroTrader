// Servidor HTTP do newpurotrader (Node 22+, sem dependências externas).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname, normalize } from 'node:path';
import { PORT, ROOT, SYMBOLS, TIMEFRAMES, KEYS } from './config.js';
import { getChannel, attachClient } from './feeds/hub.js';
import { getAllNews } from './news/providers.js';
import { positionSize } from './engine/risk.js';
import { chat } from './llm.js';

const PUBLIC = join(ROOT, 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json' };

const json = (res, code, body) => {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
};

async function readBody(req, limit = 20000) {
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw new Error('Corpo muito grande');
    chunks.push(c);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

function params(url) {
  const symbol = url.searchParams.get('symbol') || 'XAU/USD';
  const tf = url.searchParams.get('tf') || 'M5';
  if (!SYMBOLS[symbol]) throw new Error('Ativo inválido');
  if (!TIMEFRAMES[tf]) throw new Error('Timeframe inválido');
  return { symbol, tf };
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (url.pathname === '/api/config') {
      return json(res, 200, {
        symbols: SYMBOLS,
        timeframes: Object.keys(TIMEFRAMES),
        chaves: { precos: Boolean(KEYS.twelvedata), noticiasTempoReal: Boolean(KEYS.finnhub), noticiasHistorico: Boolean(KEYS.alphavantage), ia: Boolean(KEYS.anthropic) },
      });
    }

    if (url.pathname === '/api/stream') {
      const { symbol, tf } = params(url);
      const ch = await getChannel(symbol, tf);
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' });
      res.write(`event: snapshot\ndata: ${JSON.stringify(ch.snapshot())}\n\n`);
      const detach = attachClient(ch, res);
      const ping = setInterval(() => res.write(': ping\n\n'), 15000);
      req.on('close', () => {
        clearInterval(ping);
        detach();
      });
      return;
    }

    if (url.pathname === '/api/news') {
      const { symbol } = params(url);
      return json(res, 200, await getAllNews(symbol));
    }

    if (url.pathname === '/api/risk' && req.method === 'POST') {
      const b = await readBody(req);
      return json(res, 200, positionSize({ symbol: b.symbol, saldo: +b.saldo, riscoPct: +b.riscoPct, entrada: +b.entrada, stop: +b.stop, alvo: b.alvo ? +b.alvo : null }));
    }

    if (url.pathname === '/api/chat' && req.method === 'POST') {
      const b = await readBody(req);
      if (!b.pergunta || typeof b.pergunta !== 'string') return json(res, 400, { erro: 'Pergunta vazia' });
      const { symbol, tf } = { symbol: b.symbol, tf: b.tf };
      if (!SYMBOLS[symbol] || !TIMEFRAMES[tf]) return json(res, 400, { erro: 'Ativo/timeframe inválido' });
      const ch = await getChannel(symbol, tf);
      let news = [];
      try {
        const n = await getAllNews(symbol);
        news = [...n.horizontes.aovivo.itens, ...n.horizontes['7d'].itens];
      } catch {}
      const snap = ch.snapshot();
      return json(res, 200, await chat(b.pergunta, { ...snap, news }, Array.isArray(b.historico) ? b.historico : []));
    }

    // arquivos estáticos
    const path = normalize(url.pathname === '/' ? '/index.html' : url.pathname).replace(/^(\.\.[/\\])+/, '');
    const file = join(PUBLIC, path);
    if (!file.startsWith(PUBLIC)) return json(res, 403, { erro: 'proibido' });
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch (e) {
    if (e.code === 'ENOENT') return json(res, 404, { erro: 'não encontrado' });
    json(res, 400, { erro: e.message });
  }
});

server.listen(PORT, () => console.log(`newpurotrader rodando em http://localhost:${PORT}`));
