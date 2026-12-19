// Função única da Vercel. vercel.json reescreve /api/<rota> para /api?route=<rota>.
import { handleApi, sendJSON } from '../server/routes.js';

export default async function handler(req, res) {
  const url = new URL(req.url, `https://${req.headers.host || 'localhost'}`);
  const route = url.searchParams.get('route') || url.pathname.replace(/^\/api\/?/, '').split('/')[0];
  try {
    if (!(await handleApi(route, req, res, url))) sendJSON(res, 404, { erro: 'rota não encontrada' });
  } catch (e) {
    sendJSON(res, 400, { erro: e.message });
  }
}
