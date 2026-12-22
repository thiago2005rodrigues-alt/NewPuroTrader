// Função única da Vercel. vercel.json reescreve /api/<caminho> para /api?__p=<caminho>.
import { handleApi } from '../server/rotas/index.js';
import { sendJSON } from '../server/rotas/http.js';

export default async function handler(req, res) {
  const url = new URL(req.url, `https://${req.headers.host || 'localhost'}`);
  const route = (url.searchParams.get('__p') || url.searchParams.get('route') || url.pathname.replace(/^\/api\/?/, '')).replace(
    /^\/+|\/+$/g,
    '',
  );
  try {
    if (!(await handleApi(route, req, res, url))) sendJSON(res, 404, { erro: 'rota não encontrada' });
  } catch (e) {
    console.error('[api]', route, e.message);
    sendJSON(res, 400, { erro: e.message });
  }
}
