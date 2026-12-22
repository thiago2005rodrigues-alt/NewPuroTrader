// Servidor HTTP local do newpurotrader (Node 22+, sem dependências externas).
// Localmente o gráfico chega por SSE (/api/stream). As demais rotas são as mesmas da Vercel (server/rotas/index.js).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname, normalize } from 'node:path';
import { PORT, ROOT } from './config.js';
import { getChannel, attachClient } from './feeds/hub.js';
import { handleApi } from './rotas/index.js';
import { sendJSON, params } from './rotas/http.js';
import { requireUser, HttpError } from './acesso/auth.js';
import { applySecurityHeaders } from './acesso/security.js';

const PUBLIC = join(ROOT, 'public');
const MIME = {
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
};

// o chat local usa o canal ao vivo (não gasta outra chamada de API)
const snapshotFor = async (symbol, tf) => (await getChannel(symbol, tf)).snapshot();

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (url.pathname === '/api/stream') {
      try {
        await requireUser(req);
      } catch (e) {
        if (e instanceof HttpError) return sendJSON(res, e.status, { erro: e.message });
        throw e;
      }
      const { symbol, tf } = params(url);
      const ch = await getChannel(symbol, tf);
      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-store',
        connection: 'keep-alive',
        'x-accel-buffering': 'no',
      });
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
      const route = url.pathname.slice(5).replace(/^\/+|\/+$/g, '');
      if (!(await handleApi(route, req, res, url, { snapshotFor }))) sendJSON(res, 404, { erro: 'rota não encontrada' });
      return;
    }

    // arquivos estáticos
    const pretty = { '/': '/index.html', '/admin': '/admin.html', '/termos': '/termos.html', '/escritorio': '/escritorio.html' };
    const pn = url.pathname.startsWith('/admin/') ? '/admin.html' : pretty[url.pathname] || url.pathname;
    const path = normalize(pn).replace(/^(\.\.[/\\])+/, '');
    const file = join(PUBLIC, path);
    if (!file.startsWith(PUBLIC)) return sendJSON(res, 403, { erro: 'proibido' });
    const body = await readFile(file);
    applySecurityHeaders(res, path);
    res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch (e) {
    if (e.code === 'ENOENT') return sendJSON(res, 404, { erro: 'não encontrado' });
    sendJSON(res, 400, { erro: e.message });
  }
});

server.listen(PORT, () => console.log(`newpurotrader rodando em http://localhost:${PORT}`));
