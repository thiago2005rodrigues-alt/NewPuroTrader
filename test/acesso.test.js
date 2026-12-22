// Fase 1: segurança, armazenamento, cadastro, login, admin, vídeo do dia e configuração pública.
import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  hashPassword, verifyPassword, createSessionToken, readSessionToken, validateSignup, rateCheck, rateFail, _resetRate, RATE, CSP, parseCookies,
} from '../server/acesso/security.js';
import { jsonStore } from '../server/store/json.js';
import { supabaseStore } from '../server/store/supabase.js';
import { setStore } from '../server/store/index.js';
import { pickVideo, _clearUserCache } from '../server/acesso/auth.js';
import { _clearConfigCache, normalizeDashboard, normalizeMotores } from '../server/acesso/adminconfig.js';

process.env.SIMULATED = '1';
const { default: handler } = await import('../api/index.js');

let dir;
let server;
let base;
before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'npt-'));
  server = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const m = u.pathname.match(/^\/api\/(.+)$/);
    if (m) {
      u.searchParams.set('__p', m[1]);
      req.url = `/api?${u.searchParams}`;
    }
    handler(req, res);
  });
  await new Promise((r) => server.listen(0, r));
  base = `http://localhost:${server.address().port}`;
});
after(async () => {
  server.close();
  await rm(dir, { recursive: true, force: true });
});

const SECRET = 'segredo-de-teste-com-mais-de-32-caracteres';
function authOn() {
  process.env.SESSION_SECRET = SECRET;
  process.env.ADMIN_PASSWORD = 'SenhaAdmin#2026';
  delete process.env.ADMIN_USER;
}
function authOff() {
  delete process.env.SESSION_SECRET;
  delete process.env.ADMIN_PASSWORD;
}
let fileN = 0;
beforeEach(() => {
  setStore(jsonStore(join(dir, `store-${++fileN}.json`)));
  _resetRate();
  _clearUserCache();
  _clearConfigCache();
  authOff();
});

// cliente com "pote" de cookies
function client() {
  const jar = {};
  const req = async (path, { method = 'GET', body, csrf = true } = {}) => {
    const headers = { cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') };
    if (method !== 'GET') {
      headers['content-type'] = 'application/json';
      if (csrf) headers['x-npt'] = '1';
    }
    const r = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of r.headers.getSetCookie()) {
      const [kv] = c.split(';');
      const [k, v] = kv.split('=');
      if (/Max-Age=0/.test(c)) delete jar[k];
      else jar[k] = v;
    }
    let data = null;
    try {
      data = await r.json();
    } catch {}
    return { status: r.status, data, headers: r.headers, raw: r };
  };
  return { req, jar };
}
const signup = (c, nome, senha = 'senha-forte-1') => c.req('/api/auth/signup', { method: 'POST', body: { nome, senha, confirmacao: senha, aceite: true } });
const login = (c, nome, senha = 'senha-forte-1') => c.req('/api/auth/login', { method: 'POST', body: { nome, senha } });
const adminLogin = (c) => c.req('/api/admin/login', { method: 'POST', body: { nome: 'admin', senha: 'SenhaAdmin#2026' } });

// ---------- segurança ----------
test('scrypt com salt: hashes diferentes para a mesma senha e verificação correta', async () => {
  const a = await hashPassword('minha-senha-123');
  const b = await hashPassword('minha-senha-123');
  assert.notEqual(a, b);
  assert.match(a, /^scrypt\$16384\$/);
  assert.equal(await verifyPassword('minha-senha-123', a), true);
  assert.equal(await verifyPassword('errada', a), false);
  assert.equal(await verifyPassword('qualquer', null), false);
});

test('token de sessão: assinado, expira e não aceita alteração', () => {
  process.env.SESSION_SECRET = SECRET;
  const t = createSessionToken({ t: 'u', id: 'x' }, 1000);
  assert.equal(readSessionToken(t, 2000).id, 'x');
  assert.equal(readSessionToken(t, 1000 + 8 * 86400e3), null); // passou de 7 dias
  const [body, mac] = t.split('.');
  const forged = Buffer.from(JSON.stringify({ t: 'a', id: 'x', exp: 9e15 })).toString('base64url');
  assert.equal(readSessionToken(`${forged}.${mac}`, 2000), null);
  assert.equal(readSessionToken(`${body}.${mac.slice(0, -2)}xx`, 2000), null);
  process.env.SESSION_SECRET = 'outro-segredo';
  assert.equal(readSessionToken(t, 2000), null);
});

test('validação do cadastro', () => {
  const ok = { senha: '12345678', confirmacao: '12345678', aceite: true };
  assert.equal(validateSignup({ ...ok, nome: 'Joao_99' }).nome, 'joao_99');
  assert.match(validateSignup({ ...ok, nome: 'ab' }).erro, /3 a 20/);
  assert.match(validateSignup({ ...ok, nome: 'joão' }).erro, /letras, números/);
  assert.match(validateSignup({ ...ok, nome: 'joao', senha: '123' , confirmacao: '123' }).erro, /8 caracteres/);
  assert.match(validateSignup({ ...ok, nome: 'joao', confirmacao: 'x' }).erro, /confirmação/);
  assert.match(validateSignup({ ...ok, nome: 'joao', aceite: false }).erro, /aceite/);
  assert.match(validateSignup({ ...ok, nome: 'admin' }).erro, /disponível/);
});

test('limite de tentativas: 5 falhas bloqueiam e o bloqueio expira', () => {
  const k = ['ip:1'];
  for (let i = 0; i < RATE.max - 1; i++) rateFail(k, 1000);
  assert.equal(rateCheck(k, 1000).bloqueado, false);
  rateFail(k, 1000);
  assert.equal(rateCheck(k, 1001).bloqueado, true);
  assert.equal(rateCheck(k, 1000 + RATE.blockMs + 1).bloqueado, false);
});

test('CSP permite fontes do Google e imagens https e bloqueia frames', () => {
  assert.match(CSP, /font-src 'self' https:\/\/fonts\.gstatic\.com/);
  assert.match(CSP, /img-src 'self' https:/);
  assert.match(CSP, /frame-ancestors 'none'/);
  assert.match(CSP, /script-src 'self'(;|$)/);
});

// ---------- armazenamento ----------
test('arquivo JSON: usuários, config, vídeos, auditoria e dados persistem no disco', async () => {
  const file = join(dir, 'persist.json');
  const s = jsonStore(file);
  const u = await s.createUser({ nome: 'ana', senha_hash: 'h' });
  await assert.rejects(s.createUser({ nome: 'ana', senha_hash: 'h' }), /nome em uso/);
  await s.updateUser(u.id, { status: 'aprovado' });
  await s.setConfig('dashboard', { a: 1 });
  await s.createVideo({ titulo: 'Bom dia', caminho: 'https://x/v.mp4', data_exibicao: '2026-12-19', pulavel: true });
  await s.audit('admin', 'teste', { x: 1 });
  await s.setData('ana', 'demo', { saldo: 10 });
  await s.flush();
  const s2 = jsonStore(file);
  assert.equal((await s2.getUserByName('ana')).status, 'aprovado');
  assert.deepEqual(await s2.getConfig('dashboard'), { a: 1 });
  assert.equal((await s2.listVideos())[0].titulo, 'Bom dia');
  assert.equal((await s2.listAudit())[0].acao, 'teste');
  assert.deepEqual(await s2.getData('ana', 'demo'), { saldo: 10 });
});

test('Supabase por REST: URLs, headers e chave fora das mensagens de erro', async () => {
  const calls = [];
  const KEY = 'service-key-super-secreta';
  const fetchFn = async (url, init) => {
    calls.push({ url, init });
    if (url.includes('/rest/v1/usuarios?select=*&nome=eq.ana')) return new Response(JSON.stringify([{ id: '1', nome: 'ana' }]), { status: 200 });
    if (url.includes('config_admin?on_conflict=chave')) return new Response('', { status: 201 });
    if (url.includes('/storage/v1/object/upload/sign/videos/2026/a.mp4')) return new Response(JSON.stringify({ url: '/object/upload/sign/videos/2026/a.mp4?token=t' }), { status: 200 });
    return new Response(`erro com ${KEY}`, { status: 500 });
  };
  const s = supabaseStore('https://abc.supabase.co/', KEY, { fetchFn });
  assert.equal((await s.getUserByName('ana')).nome, 'ana');
  assert.equal(calls[0].init.headers.apikey, KEY);
  assert.equal(calls[0].init.headers.authorization, `Bearer ${KEY}`);
  await s.setConfig('dashboard', { x: 1 });
  assert.equal(calls[1].init.headers.prefer, 'resolution=merge-duplicates');
  assert.equal(await s.signedUploadUrl('2026/a.mp4'), 'https://abc.supabase.co/storage/v1/object/upload/sign/videos/2026/a.mp4?token=t');
  await assert.rejects(s.listUsers(), (e) => !e.message.includes(KEY) && /HTTP 500/.test(e.message));
});

// ---------- modo aberto ----------
test('modo aberto: dados liberados, cadastro e login desligados, admin só leitura', async () => {
  const c = client();
  const me = await c.req('/api/me');
  assert.equal(me.data.authAtivo, false);
  assert.equal((await c.req('/api/snapshot?symbol=XAU/USD&tf=M5')).status, 200);
  assert.equal((await signup(c, 'joao')).status, 403);
  assert.equal((await c.req('/api/admin/overview')).data.modoAberto, true);
  const w = await c.req('/api/admin/config/dashboard', { method: 'POST', body: { valor: {} } });
  assert.equal(w.status, 403);
  assert.match(w.data.erro, /SESSION_SECRET e ADMIN_PASSWORD/);
});

// ---------- fluxo completo ----------
test('pedir acesso → pendente → admin aprova → entra → vê dados → sai', async () => {
  authOn();
  const c = client();
  assert.equal((await c.req('/api/snapshot?symbol=XAU/USD&tf=M5')).status, 401);
  const s = await signup(c, 'Maria_1');
  assert.equal(s.status, 200);
  assert.equal((await signup(c, 'maria_1')).status, 409);
  const pend = await login(c, 'maria_1');
  assert.equal(pend.status, 403);
  assert.match(pend.data.erro, /aguardando/);

  const a = client();
  assert.equal((await adminLogin(a)).status, 200);
  const { usuarios } = (await a.req('/api/admin/users')).data;
  const u = usuarios.find((x) => x.nome === 'maria_1');
  assert.equal(u.status, 'pendente');
  assert.equal('senha_hash' in u, false, 'hash nunca sai do servidor');
  assert.equal((await a.req(`/api/admin/users/${u.id}/aprovar`, { method: 'POST', body: {} })).status, 200);

  const ok = await login(c, 'maria_1');
  assert.equal(ok.status, 200);
  const cookie = ok.raw.headers.getSetCookie()[0];
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Lax/);
  assert.match(cookie, /Max-Age=604800/);
  assert.equal((await c.req('/api/me')).data.usuario.nome, 'maria_1');
  assert.equal((await c.req('/api/snapshot?symbol=XAU/USD&tf=M5')).status, 200);
  await c.req('/api/auth/logout', { method: 'POST' });
  assert.equal((await c.req('/api/snapshot?symbol=XAU/USD&tf=M5')).status, 401);

  const audit = (await a.req('/api/admin/audit')).data.auditoria.map((x) => x.acao);
  assert.ok(audit.includes('usuario_aprovar') && audit.includes('pedido_acesso'));
});

test('credencial errada tem mensagem genérica; usuário inexistente também', async () => {
  authOn();
  const c = client();
  await signup(c, 'pedro');
  const r1 = await login(c, 'pedro', 'senha-errada');
  const r2 = await login(c, 'naoexiste', 'senha-errada');
  assert.equal(r1.status, 401);
  assert.equal(r1.data.erro, r2.data.erro);
  assert.equal(r1.data.erro, 'Usuário ou senha incorretos.');
});

test('5 tentativas erradas bloqueiam o login por um tempo', async () => {
  authOn();
  const c = client();
  for (let i = 0; i < 5; i++) assert.equal((await login(c, 'alguem', 'x')).status, 401);
  const r = await login(c, 'alguem', 'x');
  assert.equal(r.status, 429);
  assert.match(r.data.erro, /tente de novo em \d+ min/i);
});

test('bloquear e redefinir senha derrubam a sessão', async () => {
  authOn();
  const c = client();
  const a = client();
  await signup(c, 'lia');
  await adminLogin(a);
  const id = (await a.req('/api/admin/users')).data.usuarios[0].id;
  await a.req(`/api/admin/users/${id}/aprovar`, { method: 'POST', body: {} });
  await login(c, 'lia');
  assert.equal((await c.req('/api/me')).data.usuario.nome, 'lia');
  const r = await a.req(`/api/admin/users/${id}/senha`, { method: 'POST', body: {} });
  assert.ok(r.data.senhaTemporaria.length >= 10);
  _clearUserCache();
  assert.equal((await c.req('/api/me')).data.usuario, null, 'sessão antiga deixou de valer');
  assert.equal((await login(c, 'lia', r.data.senhaTemporaria)).status, 200);
  await a.req(`/api/admin/users/${id}/bloquear`, { method: 'POST', body: {} });
  _clearUserCache();
  assert.equal((await c.req('/api/snapshot?symbol=XAU/USD&tf=M5')).status, 401);
  const bl = await login(c, 'lia', r.data.senhaTemporaria);
  assert.equal(bl.status, 403);
  assert.match(bl.data.erro, /bloqueado/);
});

test('POST sem o cabeçalho X-NPT é recusado (CSRF)', async () => {
  authOn();
  const c = client();
  const r = await c.req('/api/auth/signup', { method: 'POST', body: { nome: 'x' }, csrf: false });
  assert.equal(r.status, 403);
  assert.match(r.data.erro, /X-NPT/);
});

test('rotas do admin exigem login de admin; usuário comum não entra', async () => {
  authOn();
  const c = client();
  assert.equal((await c.req('/api/admin/users')).status, 401);
  assert.equal((await c.req('/api/admin/login', { method: 'POST', body: { nome: 'admin', senha: 'errada' } })).status, 401);
  await signup(c, 'zeca');
  assert.equal((await c.req('/api/admin/users')).status, 401);
});

test('respostas têm cabeçalhos de segurança e nunca mostram segredos', async () => {
  authOn();
  const c = client();
  const r = await c.req('/api/public-config');
  assert.match(r.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.ok(r.headers.get('referrer-policy'));
  const txt = JSON.stringify(r.data) + JSON.stringify((await c.req('/api/config')).data) + JSON.stringify((await c.req('/api/me')).data);
  for (const s of [SECRET, 'SenhaAdmin#2026']) assert.ok(!txt.includes(s));
});

test('com login ativo, dados de mercado não vão para o cache público', async () => {
  authOn();
  const c = client();
  const a = client();
  await adminLogin(a);
  const r = await a.req('/api/news?symbol=XAU/USD&h=1a');
  assert.equal(r.status, 200);
  assert.doesNotMatch(r.headers.get('cache-control'), /public/);
});

// ---------- configuração do admin ----------
test('config do admin: salva, normaliza e aparece em /api/public-config', async () => {
  authOn();
  const a = client();
  await adminLogin(a);
  const valor = { blocos: { chat: false }, ordemPadrao: ['grafico', 'chat', 'xxx'], plataformas: { mt5: false, b3: false, cripto: false, nasdaq: false }, ativosOcultos: ['WDO', 'NADA'], carrossel: { segundosPorCartao: 99 }, camadas: { rsi: false } };
  const r = await a.req('/api/admin/config/dashboard', { method: 'POST', body: { valor } });
  assert.equal(r.status, 200);
  const pub = (await a.req('/api/public-config')).data;
  assert.equal(pub.dashboard.blocos.chat, false);
  assert.deepEqual(pub.dashboard.ordemPadrao.slice(0, 2), ['grafico', 'chat']);
  assert.equal(pub.dashboard.ordemPadrao.length, 8);
  assert.equal(pub.dashboard.plataformas.mt5, true, 'sempre sobra uma plataforma');
  assert.deepEqual(pub.dashboard.ativosOcultos, ['WDO']);
  assert.equal(pub.dashboard.carrossel.segundosPorCartao, 30);
  assert.equal(pub.dashboard.camadas.rsi, false);
});

test('motor de notícias desligado: /api/news responde vazio e avisa', async () => {
  authOn();
  const a = client();
  await adminLogin(a);
  await a.req('/api/admin/config/motores', { method: 'POST', body: { valor: { noticias: { ativo: false } } } });
  const r = await a.req('/api/news?symbol=XAU/USD&h=7d');
  assert.equal(r.data.desligado, true);
  assert.deepEqual(r.data.itens, []);
  const m = (await a.req('/api/admin/motores')).data;
  assert.equal(m.motores.noticias.ativo, false);
  assert.ok(m.fontes.dados);
});

test('normalização tolera lixo', () => {
  assert.equal(normalizeDashboard('x').blocos.grafico, true);
  assert.equal(normalizeMotores({ risco: { params: { riscoMaxPct: 50 } } }).risco.params.riscoMaxPct, 5);
});

test('agentes e skills do .kiro aparecem no admin', async () => {
  authOn();
  const a = client();
  await adminLogin(a);
  const k = (await a.req('/api/admin/kiro')).data;
  assert.ok(k.agentes.some((x) => x.id === 'purotrader-orquestrador'));
  assert.ok(k.skills.some((x) => x.id === 'design-newpurotrader'));
  await a.req('/api/admin/config/agentes', { method: 'POST', body: { valor: { 'gestor-risco': false } } });
  const k2 = (await a.req('/api/admin/kiro')).data;
  assert.equal(k2.agentes.find((x) => x.id === 'gestor-risco').ativo, false);
});

// ---------- vídeo do dia ----------
test('escolha do vídeo: o de hoje; senão o mais recente até hoje', () => {
  const v = [
    { id: 'a', caminho: 'x', data_exibicao: '2026-12-01' },
    { id: 'b', caminho: 'x', data_exibicao: '2026-12-18' },
    { id: 'c', caminho: 'x', data_exibicao: '2026-12-25' },
  ];
  assert.equal(pickVideo(v, '2026-12-25').id, 'c');
  assert.equal(pickVideo(v, '2026-12-19').id, 'b');
  assert.equal(pickVideo([], '2026-12-19'), null);
});

test('admin cadastra vídeo por link; usuário recebe o vídeo do dia', async () => {
  authOn();
  const a = client();
  await adminLogin(a);
  const hoje = (await a.req('/api/me')).data.hoje;
  assert.equal((await a.req('/api/admin/videos', { method: 'POST', body: { titulo: 'x', caminho: 'javascript:alert(1)', data_exibicao: hoje } })).status, 400);
  const up = await a.req('/api/admin/videos/upload-url', { method: 'POST', body: { tipo: 'video/mp4', tamanho: 10 } });
  assert.match(up.data.erro, /Supabase/);
  assert.equal((await a.req('/api/admin/videos', { method: 'POST', body: { titulo: 'Foco no plano', caminho: 'https://cdn.exemplo.com/v.mp4', data_exibicao: hoje, pulavel: true } })).status, 200);
  const v = (await a.req('/api/video-do-dia')).data.video;
  assert.equal(v.titulo, 'Foco no plano');
  assert.equal(v.pulavel, true);
  assert.equal(v.url, 'https://cdn.exemplo.com/v.mp4');
  assert.equal((await client().req('/api/video-do-dia')).status, 401);
});

test('upload: tipo e tamanho validados antes de pedir a URL assinada', async () => {
  authOn();
  const fake = { ...jsonStore(join(dir, 'up.json')), signedUploadUrl: async (c) => `https://abc.supabase.co/storage/v1/object/upload/sign/videos/${c}?token=t` };
  setStore(fake);
  const a = client();
  await adminLogin(a);
  assert.match((await a.req('/api/admin/videos/upload-url', { method: 'POST', body: { tipo: 'video/avi', tamanho: 10 } })).data.erro, /mp4 ou webm/);
  assert.match((await a.req('/api/admin/videos/upload-url', { method: 'POST', body: { tipo: 'video/mp4', tamanho: 101 * 1024 * 1024 } })).data.erro, /100 MB/);
  const ok = (await a.req('/api/admin/videos/upload-url', { method: 'POST', body: { tipo: 'video/webm', tamanho: 5e6 } })).data;
  assert.match(ok.caminho, /^\d{4}-\d{2}-\d{2}\/[0-9a-f]{16}\.webm$/);
  assert.match(ok.uploadUrl, /^https:\/\/abc\.supabase\.co\/storage\/v1\/object\/upload\/sign\/videos\//);
});

test('parseCookies', () => {
  assert.deepEqual(parseCookies('a=1; b=x%3Dy'), { a: '1', b: 'x=y' });
});

test('/api/health responde sem segredos', async () => {
  authOn();
  const r = await client().req('/api/health');
  assert.equal(r.data.ok, true);
  assert.equal(r.data.authAtivo, true);
  assert.ok(!JSON.stringify(r.data).includes(SECRET));
});
