// Escritório: contas MT5 que o próprio MT5 do usuário reporta (EA NewPuroTrader_Relatorio, somente leitura).
// O EA manda saldo, patrimônio e as operações fechadas; o site só mostra. Nenhuma ordem sai daqui.
//   POST /api/escritorio/relatorio  (Authorization: Bearer ESCRITORIO_TOKEN, X-NPT: 1)
//   GET  /api/escritorio            (usuário logado, ou modo aberto)
import { timingSafeEqual, createHash } from 'node:crypto';
import { HttpError, requireUser } from './auth.js';
import { getStore } from './store/index.js';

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
const txt = (v, max = 40) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, max) : '');

export function validarRelatorio(b) {
  if (!b || typeof b !== 'object') throw new HttpError(400, 'Relatório vazio.');
  const login = Math.trunc(num(b.login, 0));
  if (!(login > 0)) throw new HttpError(400, 'login inválido.');
  const moeda = /^[A-Z]{3}$/.test(b.moeda || '') ? b.moeda : 'USD';
  const tipo = ['real', 'demo', 'contest'].includes(b.tipoConta) ? b.tipoConta : 'demo';
  const deals = (Array.isArray(b.deals) ? b.deals : []).slice(-MAX_DEALS).map((d) => ({
    ticket: Math.trunc(num(d.ticket, 0)),
    t: Math.trunc(num(d.t, 0)),
    simbolo: txt(d.simbolo, 20),
    resultado: Math.round(num(d.resultado, 0) * 100) / 100,
  })).filter((d) => d.ticket > 0 && d.t > 1e9);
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
  const deals = [...porTicket.values()].filter((d) => d.t >= corte).sort((a, b) => a.t - b.t).slice(-MAX_DEALS);
  db.contas[rel.login] = { ...rel, deals, recebido: agora };
  return db;
}

export async function handleEscritorioApi(route, req, body) {
  if (route === 'escritorio/relatorio' && req.method === 'POST') {
    if (!tokenConfigurado()) throw new HttpError(503, 'Cadastre ESCRITORIO_TOKEN (24 caracteres ou mais) na Vercel para receber relatórios do MT5.');
    if (!tokenOk(req)) throw new HttpError(401, 'Token do escritório inválido.');
    const rel = validarRelatorio(body);
    const db = mesclar(await carregar(), rel);
    await getStore().setConfig(CHAVE, db);
    return { ok: true, deals: db.contas[rel.login].deals.length };
  }
  if (route === 'escritorio' && req.method === 'GET') {
    await requireUser(req);
    const db = await carregar();
    // o login completo não sai: só os 4 últimos dígitos
    const contas = Object.values(db.contas).map((c) => ({ ...c, login: Number(String(c.login).slice(-4)), servidor: c.servidor ? c.servidor.replace(/[-.].*$/, '') : '' }));
    return { contas, recebeRelatorios: tokenConfigurado() };
  }
  return undefined;
}
