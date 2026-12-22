// Busca a imagem de capa (og:image) de uma notícia quando o provedor não manda imagem.
// Proteção contra SSRF: só http/https, portas padrão, sem localhost, sem IP privado/reservado,
// timeout curto, leitura limitada e cache. Contra DNS rebinding: o DNS é resolvido UMA vez por salto,
// o IP é validado e a conexão é feita nesse mesmo IP (lookup fixo), mantendo Host e SNI do TLS.
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import http from 'node:http';
import https from 'node:https';

const TIMEOUT_MS = 2500;
const MAX_BYTES = 256 * 1024;
const MAX_REDIRECTS = 3;
const CACHE_TTL = 24 * 3600e3;
const CACHE_MAX = 500;
const cache = new Map(); // url -> { at, imagem }

export function isPrivateAddress(ip) {
  const v = isIP(ip);
  if (v === 4) {
    const [a, b] = ip.split('.').map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) || // CGNAT
      (a === 169 && b === 254) || // link-local / metadados de nuvem
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  if (v === 6) {
    const x = ip.toLowerCase();
    if (x === '::' || x === '::1') return true;
    const mapped = x.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateAddress(mapped[1]);
    if (/^::ffff:[0-9a-f]{1,4}:[0-9a-f]{1,4}$/.test(x)) return true; // v4 mapeado em hexa: bloqueia por segurança
    return /^f[cd]/.test(x) || /^fe[89ab]/.test(x) || /^ff/.test(x) || x.startsWith('64:ff9b:') || x.startsWith('2001:db8:');
  }
  return true; // não é IP válido
}

// Lança erro se a URL não for segura. Devolve a URL e o IP validado que deve ser usado na conexão.
export async function assertPublicUrl(raw, resolve = lookup) {
  let u;
  try {
    u = new URL(raw);
  } catch {
    throw new Error('URL inválida');
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('Só http e https');
  if (u.username || u.password) throw new Error('URL com credenciais');
  if (u.port && !['80', '443'].includes(u.port)) throw new Error('Porta não permitida');
  const host = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host || host === 'localhost' || /\.(localhost|local|internal|lan|home)$/.test(host)) throw new Error('Host local bloqueado');
  const addrs = isIP(host) ? [{ address: host }] : await resolve(host, { all: true, verbatim: true });
  if (!addrs.length || addrs.some((a) => isPrivateAddress(a.address))) throw new Error('Endereço privado bloqueado');
  u.pinned = { address: addrs[0].address, family: isIP(addrs[0].address) };
  return u;
}

// lookup que ignora o DNS e devolve sempre o IP já validado (aceita as duas formas de callback do Node)
export function pinnedLookup(address, family) {
  return (_host, opts, cb) => {
    const done = typeof opts === 'function' ? opts : cb;
    if (opts && typeof opts === 'object' && opts.all) done(null, [{ address, family }]);
    else done(null, address, family);
  };
}

const defaultRequest = (u, options, onResponse) => (u.protocol === 'https:' ? https : http).request(u, options, onResponse);

// GET com conexão presa ao IP validado. Resolve com { status, headers, html }.
function pinnedGet(u, request) {
  return new Promise((resolve, reject) => {
    const req = request(
      u,
      {
        method: 'GET',
        lookup: pinnedLookup(u.pinned.address, u.pinned.family),
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; newpurotrader/1.0)', accept: 'text/html' },
        timeout: TIMEOUT_MS,
      },
      (res) => {
        const status = res.statusCode;
        const headers = res.headers;
        if (status >= 300 && status < 400) {
          res.resume();
          return resolve({ status, headers, html: '' });
        }
        if (status < 200 || status >= 300 || !/html/i.test(headers['content-type'] || '')) {
          res.resume();
          return resolve({ status, headers, html: '' });
        }
        let html = '';
        let size = 0;
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          size += Buffer.byteLength(chunk);
          html += chunk;
          if (size >= MAX_BYTES || /<\/head>/i.test(html)) {
            res.destroy();
            resolve({ status, headers, html });
          }
        });
        res.on('end', () => resolve({ status, headers, html }));
        res.on('error', reject);
      },
    );
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    req.end();
  });
}

const decode = (s) =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');

// Extrai og:image / twitter:image do <head>, resolvendo URL relativa.
export function extractOgImage(html, baseUrl) {
  const metas = html.match(/<meta\b[^>]*>/gi) || [];
  const want = ['og:image:secure_url', 'og:image', 'og:image:url', 'twitter:image', 'twitter:image:src'];
  const found = {};
  for (const m of metas) {
    const key = (m.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i) || [])[1]?.toLowerCase();
    const content = (m.match(/\bcontent\s*=\s*["']([^"']+)["']/i) || [])[1];
    if (key && content && want.includes(key) && !found[key]) found[key] = decode(content.trim());
  }
  const pick = want.map((k) => found[k]).find(Boolean);
  if (!pick) return null;
  return safeImageUrl(pick, baseUrl);
}

// Só devolve imagens http(s); http vira https para não quebrar no site publicado em https.
export function safeImageUrl(raw, baseUrl) {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const u = new URL(raw, baseUrl);
    if (u.protocol === 'http:') u.protocol = 'https:';
    if (u.protocol !== 'https:') return null;
    return u.href;
  } catch {
    return null;
  }
}

export async function fetchOgImage(url, { resolve = lookup, request = defaultRequest } = {}) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < CACHE_TTL) return hit.imagem;
  let imagem = null;
  try {
    let current = url;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const u = await assertPublicUrl(current, resolve); // 1 consulta de DNS por salto
      const res = await pinnedGet(u, request); // conecta no IP validado
      if (res.status >= 300 && res.status < 400 && res.headers.location) {
        current = new URL(res.headers.location, current).href;
        continue;
      }
      if (res.html) imagem = extractOgImage(res.html, current);
      break;
    }
  } catch {
    imagem = null;
  }
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
  cache.set(url, { at: Date.now(), imagem });
  return imagem;
}

export function _clearOgCache() {
  cache.clear();
}
