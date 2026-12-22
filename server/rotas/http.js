// Peças comuns às rotas: enviar JSON ou binário, ler o corpo e os parâmetros do pedido.
import { SYMBOLS, TIMEFRAMES } from '../config.js';
import { HttpError } from '../acesso/auth.js';
import { authEnabled, applySecurityHeaders } from '../acesso/security.js';

// cacheSeconds > 0: no modo aberto a CDN da Vercel guarda a resposta (vários visitantes, uma chamada à API de dados).
// Com login ativo, dados protegidos nunca vão para a CDN (quem não entrou receberia a cópia): ficam privados.
export function sendJSON(res, code, body, cacheSeconds = 0, { protegido = false } = {}) {
  res.statusCode = code;
  applySecurityHeaders(res);
  res.setHeader('content-type', 'application/json; charset=utf-8');
  let cc = 'no-store';
  if (cacheSeconds > 0 && code === 200)
    cc = protegido && authEnabled() ? 'private, no-store' : `public, s-maxage=${cacheSeconds}, stale-while-revalidate=${cacheSeconds * 2}`;
  res.setHeader('cache-control', cc);
  res.end(JSON.stringify(body));
}

export function sendBinary(res, buf, tipo, extra = {}) {
  res.statusCode = 200;
  applySecurityHeaders(res);
  res.setHeader('content-type', tipo);
  res.setHeader('content-length', buf.length);
  res.setHeader('cache-control', 'private, max-age=86400');
  for (const [k, v] of Object.entries(extra)) res.setHeader(k, v);
  res.end(buf);
}

export async function readBody(req, limit = 20000) {
  // na Vercel o corpo já vem lido em req.body; o limite vale do mesmo jeito
  if (req.body !== undefined && req.body !== null) {
    const raw = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
    if (raw.length > limit) throw new HttpError(413, 'Conteúdo grande demais para esta rota.');
    return typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body;
  }
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw new HttpError(413, 'Conteúdo grande demais para esta rota.');
    chunks.push(c);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

export function params(url) {
  const symbol = url.searchParams.get('symbol') || 'XAU/USD';
  const tf = url.searchParams.get('tf') || 'M5';
  if (!SYMBOLS[symbol]) throw new Error('Ativo inválido');
  if (!TIMEFRAMES[tf]) throw new Error('Timeframe inválido');
  return { symbol, tf };
}
