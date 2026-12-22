// Segurança: senha (scrypt + salt), sessão assinada por HMAC, limite de tentativas, cabeçalhos e CSRF.
// Nada aqui registra senha, hash, segredo ou cookie em log.
import { scrypt, randomBytes, timingSafeEqual, createHmac } from 'node:crypto';

// ---------- modo de acesso ----------
// O login só liga quando os dois segredos existem. Sem eles o site fica aberto (como antes) e o admin fica só leitura.
export function authEnabled() {
  return Boolean(process.env.SESSION_SECRET && process.env.ADMIN_PASSWORD);
}
export const adminUser = () => (process.env.ADMIN_USER || 'admin').toLowerCase();

// ---------- senha ----------
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };
const scryptAsync = (pw, salt) =>
  new Promise((ok, fail) =>
    scrypt(pw, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? fail(e) : ok(k))),
  );

export async function hashPassword(pw) {
  const salt = randomBytes(16);
  const key = await scryptAsync(String(pw), salt);
  return `scrypt$${SCRYPT.N}$${salt.toString('base64url')}$${key.toString('base64url')}`;
}

// Hash fixo para gastar o mesmo tempo quando o usuário não existe (não revela quais nomes existem)
const DUMMY = 'scrypt$16384$AAAAAAAAAAAAAAAAAAAAAA$' + Buffer.alloc(64).toString('base64url');
export async function verifyPassword(pw, stored) {
  const [alg, , saltB64, keyB64] = String(stored || DUMMY).split('$');
  if (alg !== 'scrypt' || !saltB64 || !keyB64) return false;
  const expected = Buffer.from(keyB64, 'base64url');
  const got = await scryptAsync(String(pw), Buffer.from(saltB64, 'base64url'));
  return expected.length === got.length && timingSafeEqual(expected, got) && Boolean(stored);
}

// Compara textos sem vazar tempo (senha do admin vinda do ambiente)
export function safeEqual(a, b) {
  const x = createHmac('sha256', 'cmp').update(String(a)).digest();
  const y = createHmac('sha256', 'cmp').update(String(b)).digest();
  return timingSafeEqual(x, y);
}

// Muda quando a senha muda: sessões antigas deixam de valer depois de redefinir a senha
export const passwordVersion = (hash) =>
  createHmac('sha256', 'pv')
    .update(String(hash || ''))
    .digest('base64url')
    .slice(0, 10);

// ---------- validação de cadastro ----------
export function validateSignup({ nome, senha, confirmacao, aceite }) {
  const n = String(nome || '')
    .trim()
    .toLowerCase();
  if (!/^[a-z0-9_]{3,20}$/.test(n)) return { erro: 'O nome de usuário precisa ter de 3 a 20 caracteres: letras, números ou _.' };
  if (typeof senha !== 'string' || senha.length < 8) return { erro: 'A senha precisa ter pelo menos 8 caracteres.' };
  if (senha.length > 200) return { erro: 'A senha pode ter no máximo 200 caracteres.' };
  if (senha !== confirmacao) return { erro: 'A confirmação não é igual à senha.' };
  if (aceite !== true) return { erro: 'Para pedir acesso, aceite os termos de uso e o aviso de risco.' };
  if (n === adminUser()) return { erro: 'Esse nome de usuário não está disponível.' };
  return { nome: n };
}

// ---------- sessão (cookie assinado) ----------
export const SESSION_DAYS = 7;
export const COOKIE_USER = 'npt_sess';
export const COOKIE_ADMIN = 'npt_admin';

const sign = (data) =>
  createHmac('sha256', process.env.SESSION_SECRET || '')
    .update(data)
    .digest('base64url');

export function createSessionToken(payload, now = Date.now()) {
  const body = Buffer.from(JSON.stringify({ ...payload, exp: now + SESSION_DAYS * 86400e3 })).toString('base64url');
  return `${body}.${sign(body)}`;
}

export function readSessionToken(token, now = Date.now()) {
  if (!process.env.SESSION_SECRET || typeof token !== 'string' || !token.includes('.')) return null;
  const [body, mac] = token.split('.');
  const expected = sign(body);
  if (!mac || mac.length !== expected.length || !timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return p.exp > now ? p : null;
  } catch {
    return null;
  }
}

export function parseCookies(header = '') {
  const out = {};
  for (const part of String(header).split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

const isSecureReq = (req) =>
  (req.headers['x-forwarded-proto'] || '').includes('https') || Boolean(process.env.VERCEL) || req.socket?.encrypted;

export function setSessionCookie(res, req, name, token) {
  const secure = isSecureReq(req) ? '; Secure' : '';
  appendHeader(res, 'set-cookie', `${name}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secure}`);
}
export function clearSessionCookie(res, req, name) {
  const secure = isSecureReq(req) ? '; Secure' : '';
  appendHeader(res, 'set-cookie', `${name}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`);
}
function appendHeader(res, k, v) {
  const prev = res.getHeader?.(k);
  res.setHeader(k, prev ? [].concat(prev, v) : v);
}

// ---------- limite de tentativas ----------
// 5 falhas em 10 min (por IP e por usuário) bloqueiam por 10 min. Memória do processo: em servidor
// sem estado (Vercel) cada instância conta separado, o que ainda freia ataques de força bruta.
export const RATE = { max: 5, windowMs: 10 * 60e3, blockMs: 10 * 60e3 };
const attempts = new Map(); // chave -> { falhas: [ts], bloqueadoAte }

export function rateCheck(keys, now = Date.now()) {
  for (const k of keys) {
    const a = attempts.get(k);
    if (a?.bloqueadoAte > now) return { bloqueado: true, segundos: Math.ceil((a.bloqueadoAte - now) / 1000) };
  }
  return { bloqueado: false };
}
export function rateFail(keys, now = Date.now()) {
  for (const k of keys) {
    const a = attempts.get(k) || { falhas: [], bloqueadoAte: 0 };
    a.falhas = a.falhas.filter((t) => now - t < RATE.windowMs).concat(now);
    if (a.falhas.length >= RATE.max) {
      a.bloqueadoAte = now + RATE.blockMs;
      a.falhas = [];
    }
    attempts.set(k, a);
  }
  if (attempts.size > 5000) for (const [k, v] of attempts) if (v.bloqueadoAte < now && !v.falhas.length) attempts.delete(k);
}
export function rateReset(keys) {
  for (const k of keys) attempts.delete(k);
}
export const _resetRate = () => attempts.clear();

export function clientIp(req) {
  return (
    String(req.headers['x-forwarded-for'] || '')
      .split(',')[0]
      .trim() ||
    req.socket?.remoteAddress ||
    'desconhecido'
  );
}

// ---------- CSRF ----------
// Todo POST/PUT/PATCH/DELETE precisa do header X-NPT: 1. Formulário de outro site não consegue enviar header
// customizado sem CORS, e a API não libera CORS.
export const CSRF_HEADER = 'x-npt';
export const csrfOk = (req) => ['GET', 'HEAD', 'OPTIONS'].includes(req.method) || req.headers[CSRF_HEADER] === '1';

// ---------- cabeçalhos de segurança ----------
export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  // style-src precisa de 'unsafe-inline' porque o gráfico e os carrosséis usam atributos style para posição
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' https: data: blob:",
  "media-src 'self' https: blob:",
  "connect-src 'self' https://*.supabase.co",
  "worker-src 'self'",
  "manifest-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join('; ');

// Só o processo que transcreve vídeos (estudo/transcrever.worker.js) pode compilar WebAssembly e baixar o modelo de fala.
// A página continua com a regra acima; a de um worker é a que vem no cabeçalho do próprio arquivo dele.
export const WORKER_ESTUDO = '/js/escritorio/estudo/transcrever.worker.js';
export const CSP_ESTUDO = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "connect-src 'self' https://cdn.jsdelivr.net https://huggingface.co https://*.huggingface.co https://*.hf.co",
].join('; ');

export const SECURITY_HEADERS = {
  'content-security-policy': CSP,
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'DENY',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
};
export function applySecurityHeaders(res, caminho = '') {
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
  if (caminho === WORKER_ESTUDO) res.setHeader('content-security-policy', CSP_ESTUDO);
}
