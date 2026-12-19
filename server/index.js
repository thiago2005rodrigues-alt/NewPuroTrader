// Servidor HTTP local do newpurotrader (Node 22+, sem dependências externas).
// Localmente o gráfico chega por SSE (/api/stream). As demais rotas são as mesmas da Vercel (server/routes.js).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname, normalize } from 'node:path';
import { PORT, ROOT } from './config.js';
import { getChannel, attachClient } from './feeds/hub.js';
import { handleApi, sendJSON, params } from './routes.js';

const PUBLIC = join(ROOT, 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json' };

// o chat local usa o canal ao vivo (não gasta outra chamada de API)
const snapshotFor = async (symbol, tf) => (await getChannel(symbol, tf)).snapshot();

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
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

    if (url.pathname.startsWith('/api/')) {
      const route = url.pathname.slice(5).split('/')[0];
      if (!(await handleApi(route, req, res, url, { snapshotFor }))) sendJSON(res, 404, { erro: 'rota não encontrada' });
      return;
    }

    // arquivos estáticos
    const path = normalize(url.pathname === '/' ? '/index.html' : url.pathname).replace(/^(\.\.[/\\])+/, '');
    const file = join(PUBLIC, path);
    if (!file.startsWith(PUBLIC)) return sendJSON(res, 403, { erro: 'proibido' });
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch (e) {
    if (e.code === 'ENOENT') return sendJSON(res, 404, { erro: 'não encontrado' });
    sendJSON(res, 400, { erro: e.message });
  }
});

server.listen(PORT, () => console.log(`newpurotrader rodando em http://localhost:${PORT}`));
