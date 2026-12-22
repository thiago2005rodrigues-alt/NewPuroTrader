// Escritório: contas MT5 que o próprio MT5 do usuário reporta (EA NewPuroTrader_Relatorio, somente leitura).
// O EA manda saldo, patrimônio e as operações fechadas; o site só mostra. Nenhuma ordem sai daqui.
//   POST /api/escritorio/relatorio  (Authorization: Bearer ESCRITORIO_TOKEN, X-NPT: 1)
//   GET  /api/escritorio            (usuário logado, ou modo aberto)
import { timingSafeEqual, createHash } from 'node:crypto';
import { HttpError, requireUser, tokenServico } from '../acesso/auth.js';
import { getStore } from '../store/index.js';
import { normalizarConhecimento } from '../../public/js/escritorio/conhecimento.js';

const CHAVE = 'escritorio_contas';
const MAX_CONTAS = 20;
const MAX_DEALS = 1500;
const DIAS = 35;

export const tokenConfigurado = () => Boolean(process.env.ESCRITORIO_TOKEN && process.env.ESCRITORIO_TOKEN.length >= 24);

function tokenOk(req) {
  const esperado = process.env.ESCRITORIO_TOKEN || '';
  if (esperado.length < 24) return false;
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '');
  if (!m) return false;
  // compara os hashes para não vazar o tamanho e em tempo constante
  const a = createHash('sha256').update(m[1].trim()).digest();
  const b = createHash('sha256').update(esperado).digest();
  return timingSafeEqual(a, b);
}

const num = (v, def = null) => (Number.isFinite(+v) ? +v : def);
const txt = (v, max = 40) =>
  typeof v === 'string'
    ? v
        .replace(/[\u0000-\u001f<>]/g, '')
        .trim()
        .slice(0, max)
    : '';

export function validarRelatorio(b) {
  if (!b || typeof b !== 'object') throw new HttpError(400, 'Relatório vazio.');
  const login = Math.trunc(num(b.login, 0));
  if (!(login > 0)) throw new HttpError(400, 'login inválido.');
  const moeda = /^[A-Z]{3}$/.test(b.moeda || '') ? b.moeda : 'USD';
  const tipo = ['real', 'demo', 'contest'].includes(b.tipoConta) ? b.tipoConta : 'demo';
  const deals = (Array.isArray(b.deals) ? b.deals : [])
    .slice(-MAX_DEALS)
    .map((d) => ({
      ticket: Math.trunc(num(d.ticket, 0)),
      t: Math.trunc(num(d.t, 0)),
      simbolo: txt(d.simbolo, 20),
      resultado: Math.round(num(d.resultado, 0) * 100) / 100,
    }))
    .filter((d) => d.ticket > 0 && d.t > 1e9);
  return {
    login,
    apelido: txt(b.apelido, 24),
    bancada: ['scalpers', 'daytraders', 'holders'].includes(b.bancada) ? b.bancada : 'holders',
    cor: /^#[0-9a-f]{6}$/i.test(b.cor || '') ? b.cor : null,
    numero: Math.trunc(num(b.numero, 0)) || null,
    servidor: txt(b.servidor, 60),
    empresa: txt(b.empresa, 60),
    tipoConta: tipo,
    moeda,
    saldo: num(b.saldo, 0),
    equity: num(b.equity, 0),
    lucroTotal: num(b.lucroTotal, null),
    posicoesAbertas: Math.max(0, Math.trunc(num(b.posicoesAbertas, 0))),
    simbolo: txt(b.simbolo, 20),
    deals,
  };
}

const CHAVE_HEAD = 'escritorio_head';
const ESTADO_URL = () =>
  process.env.ESCRITORIO_ESTADO_URL ||
  `https://raw.githubusercontent.com/${process.env.VERCEL_GIT_REPO_OWNER || 'thiago2005rodrigues-alt'}/${process.env.VERCEL_GIT_REPO_SLUG || 'NewPuroTrader'}/escritorio-estado/estado.json`;
let estadoCache = { em: 0, v: null };
let fetchEstado = (...a) => fetch(...a);
export const _setFetchEstado = (f) => {
  fetchEstado = f;
  estadoCache = { em: 0, v: null };
};
export async function estadoServidor() {
  if (Date.now() - estadoCache.em < 30e3) return estadoCache.v;
  let v = { estado: null, motivo: null };
  try {
    const r = await fetchEstado(`${ESTADO_URL()}?t=${Math.floor(Date.now() / 60e3)}`, { signal: AbortSignal.timeout(8000) });
    if (r.status === 404) v.motivo = 'O turno 24 h ainda não rodou (o branch escritorio-estado não existe).';
    else if (!r.ok) v.motivo = `Estado indisponível (HTTP ${r.status}).`;
    else {
      const e = await r.json();
      v = { estado: e, idadeMin: Math.round((Date.now() - (e.atualizado || 0)) / 60e3) };
    }
  } catch (err) {
    v.motivo = `Estado indisponível: ${err.message}`;
  }
  estadoCache = { em: Date.now(), v };
  return v;
}

async function carregar() {
  const v = await getStore().getConfig(CHAVE);
  return v && typeof v === 'object' && v.contas ? v : { contas: {} };
}

export function mesclar(db, rel, agora = Date.now()) {
  const ant = db.contas[rel.login];
  if (!ant && Object.keys(db.contas).length >= MAX_CONTAS) throw new HttpError(400, `Limite de ${MAX_CONTAS} contas no escritório.`);
  const corte = Math.floor(agora / 1000) - DIAS * 86400;
  const porTicket = new Map((ant?.deals || []).map((d) => [d.ticket, d]));
  for (const d of rel.deals) porTicket.set(d.ticket, d);
  const deals = [...porTicket.values()]
    .filter((d) => d.t >= corte)
    .sort((a, b) => a.t - b.t)
    .slice(-MAX_DEALS);
  db.contas[rel.login] = { ...rel, deals, recebido: agora };
  return db;
}

export async function handleEscritorioApi(route, req, body) {
  if (route === 'escritorio/relatorio' && req.method === 'POST') {
    if (!tokenConfigurado())
      throw new HttpError(503, 'Cadastre ESCRITORIO_TOKEN (24 caracteres ou mais) na Vercel para receber relatórios do MT5.');
    if (!tokenOk(req)) throw new HttpError(401, 'Token do escritório inválido.');
    const rel = validarRelatorio(body);
    const db = mesclar(await carregar(), rel);
    await getStore().setConfig(CHAVE, db);
    return { ok: true, deals: db.contas[rel.login].deals.length };
  }
  // estado do turno 24 h (GitHub Actions grava no branch escritorio-estado)
  if (route === 'escritorio/estado' && req.method === 'GET') {
    await requireUser(req);
    return estadoServidor();
  }
  // decisões do Head para o turno 24 h: o site grava, o turno lê com o token
  if (route === 'escritorio/head' && req.method === 'POST') {
    const u = await requireUser(req);
    const b = body || {};
    const tipo = b.tipo || 'ideia';
    if (!/^[a-z0-9]{2,12}$/.test(b.plat || '')) throw new HttpError(400, 'Andar inválido.');
    if (tipo === 'ideia' && !/^i[a-z0-9]{4,30}$/.test(b.ideia || '')) throw new HttpError(400, 'Decisão inválida.');
    if (tipo === 'sugestao' && !/^s[a-z0-9]{4,30}$/.test(b.ideia || '')) throw new HttpError(400, 'Sugestão inválida.');
    if (tipo === 'autonomia' && !['manual', '90', 'total'].includes(b.valor)) throw new HttpError(400, 'Autonomia inválida.');
    if (
      tipo === 'ligar' &&
      (!['tudo', 'mercado', 'area'].includes(b.alvo) ||
        typeof b.valor !== 'boolean' ||
        (b.alvo === 'area' && !['research', 'risco', 'diretoria'].includes(b.area)))
    )
      throw new HttpError(400, 'Chave inválida.');
    const conhecimento = tipo === 'conhecimento' ? normalizarConhecimento(b.valor) : null;
    if (conhecimento && !(conhecimento.em > 0 && conhecimento.em < Date.now() + 5 * 60e3)) throw new HttpError(400, 'Estudo inválido.');
    if (!['ideia', 'sugestao', 'autonomia', 'ligar', 'conhecimento'].includes(tipo)) throw new HttpError(400, 'Tipo inválido.');
    const lista = ((await getStore().getConfig(CHAVE_HEAD)) || []).filter((d) => Date.now() - d.em < 2 * 86400e3);
    const em = Date.now();
    const d = {
      id:
        tipo === 'conhecimento'
          ? `cfg:conhecimento:${conhecimento.em}`
          : tipo === 'autonomia'
            ? `cfg:autonomia:${em}`
            : tipo === 'ligar'
              ? `cfg:ligar:${b.alvo}:${b.plat}:${b.area || ''}:${em}`
              : `${b.plat}:${b.ideia}`,
      tipo,
      plat: b.plat,
      ideia: b.ideia || null,
      valor: conhecimento || (['autonomia', 'ligar'].includes(tipo) ? b.valor : undefined),
      alvo: tipo === 'ligar' ? b.alvo : undefined,
      area: tipo === 'ligar' && b.alvo === 'area' ? b.area : undefined,
      ok: Boolean(b.ok),
      por: u.nome || 'head',
      em,
    };
    await getStore().setConfig(CHAVE_HEAD, [...lista.filter((x) => x.id !== d.id), d].slice(-300));
    return { ok: true, decisao: d };
  }
  if (route === 'escritorio/head' && req.method === 'GET') {
    if (!tokenServico(req) && process.env.ESCRITORIO_TOKEN) throw new HttpError(401, 'Só o turno 24 h lê as decisões.');
    return { decisoes: ((await getStore().getConfig(CHAVE_HEAD)) || []).filter((d) => Date.now() - d.em < 2 * 86400e3) };
  }
  if (route === 'escritorio' && req.method === 'GET') {
    await requireUser(req);
    const db = await carregar();
    // o login completo não sai: só os 4 últimos dígitos
    const contas = Object.values(db.contas).map((c) => ({
      ...c,
      login: Number(String(c.login).slice(-4)),
      servidor: c.servidor ? c.servidor.replace(/[-.].*$/, '') : '',
    }));
    return { contas, recebeRelatorios: tokenConfigurado() };
  }
  return undefined;
}
