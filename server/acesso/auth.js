// Contas, sessões e painel do admin.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  authEnabled,
  adminUser,
  hashPassword,
  verifyPassword,
  safeEqual,
  passwordVersion,
  validateSignup,
  COOKIE_USER,
  COOKIE_ADMIN,
  createSessionToken,
  readSessionToken,
  parseCookies,
  setSessionCookie,
  clearSessionCookie,
  rateCheck,
  rateFail,
  rateReset,
  clientIp,
} from './security.js';
import { getStore } from '../store/index.js';
import { loadAdminConfig, saveAdminConfig, listKiro, CONFIG_KEYS } from './adminconfig.js';
import { snapshotMetrics } from '../metrics.js';
import { spDate } from '../engine/sessions.js';
import { brapiConfigured } from '../feeds/b3.js';
import { KEYS } from '../config.js';
import { ttsConfigurado, usoHoje } from '../ia/tts.js';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// ---------- sessão ----------
const userCache = new Map(); // id -> { at, user }
async function loadUser(id) {
  const hit = userCache.get(id);
  if (hit && Date.now() - hit.at < 30e3) return hit.user;
  const user = await getStore().getUserById(id);
  userCache.set(id, { at: Date.now(), user });
  return user;
}
const forget = (id) => userCache.delete(id);
export const _clearUserCache = () => userCache.clear();

export async function currentUser(req) {
  if (!authEnabled()) return null;
  const p = readSessionToken(parseCookies(req.headers.cookie)[COOKIE_USER]);
  if (!p || p.t !== 'u') return null;
  const u = await loadUser(p.id);
  if (!u || u.status !== 'aprovado' || passwordVersion(u.senha_hash) !== p.pv) return null;
  return { id: u.id, nome: u.nome };
}

export function isAdmin(req) {
  if (!authEnabled()) return false;
  const p = readSessionToken(parseCookies(req.headers.cookie)[COOKIE_ADMIN]);
  return Boolean(p && p.t === 'a' && p.pv === passwordVersion(process.env.ADMIN_PASSWORD));
}

// Token de serviço do turno 24 h (GitHub Actions): ESCRITORIO_TOKEN no header Authorization: Bearer.
export function tokenServico(req) {
  const esperado = process.env.ESCRITORIO_TOKEN || '';
  if (esperado.length < 24) return false;
  const m = /^Bearer\s+(.+)$/i.exec(req.headers?.authorization || '');
  if (!m) return false;
  const a = createHash('sha256').update(m[1].trim()).digest();
  const b = createHash('sha256').update(esperado).digest();
  return timingSafeEqual(a, b);
}

// Rotas de dados: no modo aberto ninguém precisa entrar; com login ativo, só usuário aprovado ou admin (ou o turno 24 h).
export async function requireUser(req) {
  if (!authEnabled()) return { modo: 'aberto' };
  const u = await currentUser(req);
  if (u) return u;
  if (isAdmin(req)) return { id: 'admin', nome: adminUser(), admin: true };
  if (tokenServico(req)) return { id: 'turno-24h', nome: 'Turno 24 h', servico: true };
  throw new HttpError(401, 'Entre com sua conta para ver o mercado.');
}

export function requireAdminRead(req) {
  if (authEnabled() && !isAdmin(req)) throw new HttpError(401, 'Entre como administrador.');
}
export function requireAdminWrite(req) {
  if (!authEnabled())
    throw new HttpError(403, 'Modo aberto: configure SESSION_SECRET e ADMIN_PASSWORD na Vercel para liberar as alterações do admin.');
  if (!isAdmin(req)) throw new HttpError(401, 'Entre como administrador.');
}

const minutes = (s) => Math.max(1, Math.ceil(s / 60));
const publicUser = (u) => ({
  id: u.id,
  nome: u.nome,
  status: u.status,
  criado_em: u.criado_em,
  aprovado_em: u.aprovado_em,
  ultimo_acesso: u.ultimo_acesso,
});

// ---------- vídeo do dia ----------
export function pickVideo(videos, hoje) {
  const validos = videos.filter((v) => v.caminho);
  return (
    validos.find((v) => v.data_exibicao === hoje) ||
    validos
      .filter((v) => !v.data_exibicao || v.data_exibicao <= hoje)
      .sort((a, b) => String(b.data_exibicao).localeCompare(String(a.data_exibicao)))[0] ||
    null
  );
}
async function videoUrl(v) {
  if (/^https:\/\//i.test(v.caminho)) return v.caminho;
  const store = getStore();
  return store.signedReadUrl ? store.signedReadUrl(v.caminho) : null;
}

const VIDEO_TIPOS = { 'video/mp4': 'mp4', 'video/webm': 'webm' };
export const VIDEO_MAX = 100 * 1024 * 1024;

function validateVideo(b, { parcial = false } = {}) {
  const out = {};
  if (!parcial || b.titulo !== undefined) {
    const t = String(b.titulo || '').trim();
    if (t.length < 2 || t.length > 120) throw new HttpError(400, 'O título precisa ter de 2 a 120 caracteres.');
    out.titulo = t;
  }
  if (!parcial || b.data_exibicao !== undefined) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.data_exibicao || ''))) throw new HttpError(400, 'Informe a data de exibição (AAAA-MM-DD).');
    out.data_exibicao = b.data_exibicao;
  }
  if (b.pulavel !== undefined) out.pulavel = Boolean(b.pulavel);
  if (b.caminho !== undefined) {
    const c = String(b.caminho || '');
    const link = /^https:\/\/[^\s]+$/i.test(c);
    const objeto = /^[a-z0-9/_.-]{5,200}$/i.test(c) && !c.includes('..');
    if (!link && !objeto) throw new HttpError(400, 'Envie um arquivo ou informe um link https do vídeo.');
    out.caminho = c;
  }
  return out;
}

// ---------- roteador ----------
// Devolve o corpo da resposta (ou lança HttpError). `send(status, body)` só é usado quando é preciso cookie.
export async function handleAuthApi(route, req, res, url, body) {
  const store = getStore();
  const ip = clientIp(req);

  if (route === 'me') {
    const u = await currentUser(req);
    return { authAtivo: authEnabled(), usuario: u ? { nome: u.nome } : null, admin: isAdmin(req), hoje: spDate() };
  }

  // ---------- usuário ----------
  if (route === 'auth/signup' && req.method === 'POST') {
    if (!authEnabled()) throw new HttpError(403, 'O cadastro está desligado: o site está em modo aberto.');
    const rk = [`signup:${ip}`];
    const rc = rateCheck(rk);
    if (rc.bloqueado) throw new HttpError(429, `Muitos pedidos seguidos. Tente de novo em ${minutes(rc.segundos)} min.`);
    const v = validateSignup(body);
    if (v.erro) throw new HttpError(400, v.erro);
    rateFail(rk); // conta pedidos de cadastro por IP (5 em 10 min)
    if (await store.getUserByName(v.nome)) throw new HttpError(409, 'Esse nome de usuário já está em uso. Escolha outro.');
    try {
      await store.createUser({ nome: v.nome, senha_hash: await hashPassword(body.senha) });
    } catch (e) {
      if (e.code === 'conflito') throw new HttpError(409, 'Esse nome de usuário já está em uso. Escolha outro.');
      throw e;
    }
    await store.audit(v.nome, 'pedido_acesso', null);
    return { ok: true, mensagem: 'Pedido enviado. Você poderá entrar assim que o administrador aprovar.' };
  }

  if (route === 'auth/login' && req.method === 'POST') {
    if (!authEnabled()) throw new HttpError(403, 'O login está desligado: o site está em modo aberto.');
    const nome = String(body.nome || '')
      .trim()
      .toLowerCase()
      .slice(0, 40);
    const rk = [`login-ip:${ip}`, `login-user:${nome}`];
    const rc = rateCheck(rk);
    if (rc.bloqueado) throw new HttpError(429, `Muitas tentativas. Por segurança, tente de novo em ${minutes(rc.segundos)} min.`);
    const u = nome ? await store.getUserByName(nome) : null;
    const ok = await verifyPassword(String(body.senha || ''), u?.senha_hash);
    if (!u || !ok) {
      rateFail(rk);
      throw new HttpError(401, 'Usuário ou senha incorretos.');
    }
    if (u.status === 'pendente') throw new HttpError(403, 'Seu pedido de acesso ainda está aguardando a aprovação do administrador.');
    if (u.status === 'bloqueado') throw new HttpError(403, 'Seu acesso está bloqueado. Fale com o administrador.');
    rateReset([`login-user:${nome}`]);
    await store.updateUser(u.id, { ultimo_acesso: new Date().toISOString() });
    forget(u.id);
    setSessionCookie(res, req, COOKIE_USER, createSessionToken({ t: 'u', id: u.id, pv: passwordVersion(u.senha_hash) }));
    return { ok: true, usuario: { nome: u.nome } };
  }

  if (route === 'auth/logout' && req.method === 'POST') {
    clearSessionCookie(res, req, COOKIE_USER);
    return { ok: true };
  }

  if (route === 'video-do-dia') {
    await requireUser(req);
    const v = pickVideo(await store.listVideos(), spDate());
    if (!v) return { video: null, hoje: spDate() };
    let src = null;
    try {
      src = await videoUrl(v);
    } catch {
      src = null;
    }
    return { video: src ? { id: v.id, titulo: v.titulo, url: src, pulavel: v.pulavel, data: v.data_exibicao } : null, hoje: spDate() };
  }

  // ---------- admin ----------
  if (route === 'admin/login' && req.method === 'POST') {
    if (!authEnabled()) throw new HttpError(403, 'Modo aberto: configure SESSION_SECRET e ADMIN_PASSWORD para ativar o login do admin.');
    const rk = [`admin-ip:${ip}`, 'admin-user'];
    const rc = rateCheck(rk);
    if (rc.bloqueado) throw new HttpError(429, `Muitas tentativas. Tente de novo em ${minutes(rc.segundos)} min.`);
    const okUser = safeEqual(
      String(body.nome || '')
        .trim()
        .toLowerCase(),
      adminUser(),
    );
    const okPass = safeEqual(String(body.senha || ''), process.env.ADMIN_PASSWORD);
    if (!okUser || !okPass) {
      rateFail(rk);
      throw new HttpError(401, 'Usuário ou senha incorretos.');
    }
    rateReset(['admin-user']);
    setSessionCookie(res, req, COOKIE_ADMIN, createSessionToken({ t: 'a', pv: passwordVersion(process.env.ADMIN_PASSWORD) }));
    await store.audit(adminUser(), 'admin_login', { ip: ip.replace(/\.\d+$/, '.x') });
    return { ok: true };
  }
  if (route === 'admin/logout' && req.method === 'POST') {
    clearSessionCookie(res, req, COOKIE_ADMIN);
    return { ok: true };
  }
  if (route === 'admin/me') {
    return { authAtivo: authEnabled(), admin: isAdmin(req), modoAberto: !authEnabled(), usuario: adminUser() };
  }

  if (!route.startsWith('admin/')) return undefined;
  const ator = adminUser();
  const write = req.method !== 'GET';
  if (write) requireAdminWrite(req);
  else requireAdminRead(req);

  if (route === 'admin/overview') {
    const users = await store.listUsers();
    const count = (s) => users.filter((u) => u.status === s).length;
    return {
      modoAberto: !authEnabled(),
      armazenamento: { tipo: store.tipo, persistente: store.persistente },
      usuarios: { pendentes: count('pendente'), aprovados: count('aprovado'), bloqueados: count('bloqueado') },
      videos: (await store.listVideos()).length,
      fontes: {
        twelvedata: Boolean(KEYS.twelvedata),
        finnhub: Boolean(KEYS.finnhub),
        alphavantage: Boolean(KEYS.alphavantage),
        brapi: brapiConfigured(),
        anthropic: Boolean(KEYS.anthropic),
      },
      saude: snapshotMetrics(),
    };
  }

  if (route === 'admin/users') {
    const q = String(url.searchParams.get('q') || '').toLowerCase();
    return { usuarios: (await store.listUsers()).filter((u) => !q || u.nome.includes(q)).map(publicUser) };
  }

  const um = route.match(/^admin\/users\/([0-9a-f-]{8,40})\/(aprovar|recusar|bloquear|desbloquear|senha|remover)$/);
  if (um && write) {
    const [, id, acao] = um;
    const u = await store.getUserById(id);
    if (!u) throw new HttpError(404, 'Usuário não encontrado.');
    forget(id);
    let extra = {};
    if (acao === 'aprovar') await store.updateUser(id, { status: 'aprovado', aprovado_em: new Date().toISOString() });
    else if (acao === 'desbloquear') await store.updateUser(id, { status: 'aprovado' });
    else if (acao === 'bloquear') await store.updateUser(id, { status: 'bloqueado' });
    else if (acao === 'recusar' || acao === 'remover') await store.deleteUser(id);
    else if (acao === 'senha') {
      // senha temporária mostrada uma única vez ao admin; as sessões antigas do usuário deixam de valer
      const temp = randomBytes(9).toString('base64url');
      await store.updateUser(id, { senha_hash: await hashPassword(temp) });
      extra = { senhaTemporaria: temp };
    }
    await store.audit(ator, `usuario_${acao}`, { usuario: u.nome });
    return { ok: true, ...extra };
  }

  if (route === 'admin/videos' && !write) {
    return { videos: await store.listVideos(), storage: Boolean(store.signedUploadUrl), maxBytes: VIDEO_MAX };
  }
  if (route === 'admin/videos/upload-url' && write) {
    if (!store.signedUploadUrl) throw new HttpError(400, 'O envio de arquivo precisa do Supabase configurado. Use um link https do vídeo.');
    const ext = VIDEO_TIPOS[body.tipo];
    if (!ext) throw new HttpError(400, 'Envie um vídeo mp4 ou webm.');
    if (!(Number(body.tamanho) > 0) || Number(body.tamanho) > VIDEO_MAX) throw new HttpError(400, 'O vídeo pode ter no máximo 100 MB.');
    const caminho = `${spDate()}/${randomBytes(8).toString('hex')}.${ext}`;
    return { caminho, uploadUrl: await store.signedUploadUrl(caminho) };
  }
  if (route === 'admin/videos' && write) {
    const v = validateVideo(body);
    if (!v.caminho) throw new HttpError(400, 'Envie um arquivo ou informe um link https do vídeo.');
    const row = await store.createVideo(v);
    await store.audit(ator, 'video_criar', { titulo: v.titulo, data: v.data_exibicao });
    return { ok: true, video: row };
  }
  const vm = route.match(/^admin\/videos\/([0-9a-f-]{8,40})(\/remover)?$/);
  if (vm && write) {
    const [, id, remover] = vm;
    if (remover) {
      const v = await store.deleteVideo(id);
      if (v && !/^https:/i.test(v.caminho) && store.removeObject) await store.removeObject(v.caminho).catch(() => {});
      await store.audit(ator, 'video_excluir', { titulo: v?.titulo });
      return { ok: true };
    }
    const patch = validateVideo(body, { parcial: true });
    const row = await store.updateVideo(id, patch);
    if (!row) throw new HttpError(404, 'Vídeo não encontrado.');
    await store.audit(ator, 'video_editar', { titulo: row.titulo });
    return { ok: true, video: row };
  }

  if (route === 'admin/config' && !write) return loadAdminConfig({ fresh: true });
  const cm = route.match(/^admin\/config\/([a-z]+)$/);
  if (cm && write) {
    if (!CONFIG_KEYS.includes(cm[1])) throw new HttpError(404, 'Configuração desconhecida.');
    const valor = await saveAdminConfig(cm[1], body.valor);
    await store.audit(ator, `config_${cm[1]}`, null);
    return { ok: true, valor };
  }

  if (route === 'admin/motores') {
    const cfg = await loadAdminConfig({ fresh: true });
    return {
      motores: cfg.motores,
      saude: snapshotMetrics(),
      fontes: {
        dados: 'Twelve Data (MT5), Binance (cripto e BTC), brapi.dev → Yahoo Finance (B3), simulado quando todas falham',
        noticias: 'brapi.dev e Google Notícias (B3), Finnhub, Alpha Vantage e GDELT',
        analise: 'motor local (estrutura, zonas, velas, rompimentos, RSI)',
        voz: ttsConfigurado()
          ? 'ElevenLabs nos resumos importantes (fallback: voz do navegador)'
          : 'voz do navegador (ElevenLabs não configurada: faltam ELEVENLABS_API_KEY e ELEVENLABS_VOICE_ID)',
        risco: 'calculadora local por plataforma',
        bot: 'conta demo (nenhuma ordem real)',
        cerebro: 'estatística do histórico da conta demo e dos cenários rastreados',
      },
      voz: {
        configurada: ttsConfigurado(),
        uso: await usoHoje(),
        limite: cfg.motores.voz.params.limiteDiario,
        modelo: cfg.motores.voz.params.modelo,
      },
      chaves: {
        elevenlabs: ttsConfigurado(),
        twelvedata: Boolean(KEYS.twelvedata),
        finnhub: Boolean(KEYS.finnhub),
        alphavantage: Boolean(KEYS.alphavantage),
        brapi: brapiConfigured(),
        anthropic: Boolean(KEYS.anthropic),
      },
    };
  }

  if (route === 'admin/kiro') {
    const cfg = await loadAdminConfig({ fresh: true });
    const k = await listKiro();
    const ativo = (id) => cfg.agentes[id] !== false;
    return { agentes: k.agentes.map((a) => ({ ...a, ativo: ativo(a.id) })), skills: k.skills.map((s) => ({ ...s, ativo: ativo(s.id) })) };
  }

  if (route === 'admin/audit') return { auditoria: await store.listAudit(300) };

  throw new HttpError(404, 'Rota do admin não encontrada.');
}
