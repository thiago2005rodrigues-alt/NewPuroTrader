// Todas as rotas da API (/api/...), as mesmas no servidor local (server/index.js) e na Vercel (api/index.js).
// Ordem de cada pedido: cabeçalho de segurança → corpo → dados do usuário → rotas públicas
// → Escritório, personalidades, estudos e contas → login → rotas de mercado (rotas/mercado.js).
import { SYMBOLS, TIMEFRAMES, KEYS } from '../config.js';
import { platformList, DEFAULT_PLATFORM } from '../platforms.js';
import { authEnabled, csrfOk } from '../acesso/security.js';
import { handleAuthApi, requireUser, HttpError } from '../acesso/auth.js';
import { loadAdminConfig } from '../acesso/adminconfig.js';
import { brapiConfigured } from '../feeds/b3.js';
import { SESSIONS } from '../engine/sessions.js';
import { marketsNow } from '../engine/mercados.js';
import { HORIZONS } from '../news/providers.js';
import { ttsConfigurado } from '../ia/tts.js';
import { buildSnapshot } from '../snapshot.js';
import { getStore } from '../store/index.js';
import { handleEstudosApi } from '../estudos/api.js';
import { handleEscritorioApi } from '../escritorio/api.js';
import { handlePersonalidadesApi } from '../personalidades/api.js';
import { ROTAS_DE_MERCADO } from './mercado.js';
import { sendJSON, readBody } from './http.js';

const IS_VERCEL = Boolean(process.env.VERCEL);
const DADOS = ['demo', 'cerebro', 'bot', 'diario', 'desenhos', 'alertas', 'favoritos', 'analise', 'metas', 'escritorio'];

// Retorna true se tratou a rota. `route` pode ter subcaminhos (ex.: "admin/users/ID/aprovar").
export async function handleApi(route, req, res, url, { snapshotFor = buildSnapshot } = {}) {
  try {
    return await routeApi(route, req, res, url, { snapshotFor });
  } catch (e) {
    if (e instanceof HttpError) {
      sendJSON(res, e.status, { erro: e.message });
      return true;
    }
    throw e;
  }
}

async function routeApi(route, req, res, url, { snapshotFor }) {
  if (!csrfOk(req)) throw new HttpError(403, 'Requisição recusada: falta o cabeçalho de segurança X-NPT.');
  const body = req.method === 'POST' ? await readBody(req, limiteDoCorpo(route)) : {};

  const dados = route.match(/^dados\/([a-z]{3,12})$/);
  if (dados) {
    await dadosDoUsuario(dados[1], { req, res, body });
    return true;
  }

  if (Object.hasOwn(ROTAS_PUBLICAS, route)) {
    await ROTAS_PUBLICAS[route]({ res });
    return true;
  }

  // cada grupo devolve o corpo da resposta, ou undefined se a rota não é dele
  const grupos = [
    () => handleEscritorioApi(route, req, body),
    // sem cache na CDN: a resposta traz a decisão do Head, que precisa aparecer na hora
    () => handlePersonalidadesApi(route, req, body, url),
    () => handleEstudosApi(route, req, body),
    () => handleAuthApi(route, req, res, url, body),
  ];
  for (const grupo of grupos) {
    const out = await grupo();
    if (out !== undefined) {
      sendJSON(res, 200, out);
      return true;
    }
  }

  // dados de mercado: com login ativo, só para quem entrou
  if (!Object.hasOwn(ROTAS_DE_MERCADO, route)) return false;
  await requireUser(req);
  const { motores } = await loadAdminConfig();
  const { metodo, tratar } = ROTAS_DE_MERCADO[route];
  if (metodo && req.method !== metodo) return false;
  await tratar({ res, url, body, motores, snapshotFor });
  return true;
}

// tamanho máximo do corpo de cada rota (em caracteres)
function limiteDoCorpo(route) {
  if (route.startsWith('dados/') || route === 'escritorio/relatorio') return 400_000;
  if (route.startsWith('admin/estudos')) return 600_000;
  if (route === 'escritorio/head') return 80_000; // leva as lições dos materiais
  return 20_000;
}

// ---------- dados do usuário (conta demo, cérebro, bot, diário, desenhos, alertas, favoritos) ----------
async function dadosDoUsuario(tipo, { req, res, body }) {
  if (!DADOS.includes(tipo)) throw new HttpError(404, 'Tipo de dado desconhecido.');
  const u = await requireUser(req);
  if (!u.id || u.modo === 'aberto') {
    // modo aberto: sem conta, os dados ficam só no navegador
    sendJSON(res, 200, { sincronizado: false, valor: null, motivo: 'Sem login, os dados ficam só neste navegador.' });
    return;
  }
  const store = getStore();
  if (req.method === 'POST') {
    await store.setData(u.id, tipo, body.valor ?? null);
    sendJSON(res, 200, { sincronizado: true });
  } else sendJSON(res, 200, { sincronizado: true, valor: await store.getData(u.id, tipo) });
}

// ---------- rotas públicas (sem login) ----------
const ROTAS_PUBLICAS = {
  health,
  mercados,
  config,
  'public-config': configPublica,
};

function health({ res }) {
  const store = getStore();
  sendJSON(res, 200, {
    ok: true,
    versao: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) || 'local',
    authAtivo: authEnabled(),
    armazenamento: store.tipo,
    vozPremium: ttsConfigurado(),
    hora: new Date().toISOString(),
  });
}

// Situação de todos os ativos agora (só horários, sem cotação)
function mercados({ res }) {
  sendJSON(res, 200, marketsNow(), 60);
}

function config({ res }) {
  sendJSON(
    res,
    200,
    {
      modo: IS_VERCEL ? 'polling' : 'stream',
      plataformas: platformList(),
      plataformaPadrao: DEFAULT_PLATFORM,
      sessoes: SESSIONS.map(({ id, nome, nomeLongo, tz, abre, fecha }) => ({ id, nome, nomeLongo, tz, abre, fecha })),
      symbols: SYMBOLS,
      timeframes: Object.keys(TIMEFRAMES),
      horizontes: Object.fromEntries(Object.entries(HORIZONS).map(([k, v]) => [k, v.nome])),
      chaves: {
        brapi: brapiConfigured(),
        precos: Boolean(KEYS.twelvedata),
        noticiasTempoReal: Boolean(KEYS.finnhub),
        noticiasHistorico: Boolean(KEYS.alphavantage),
        ia: Boolean(KEYS.anthropic),
      },
    },
    60,
  );
}

// Configuração pública do admin: sem segredos, cache curto
async function configPublica({ res }) {
  const cfg = await loadAdminConfig();
  sendJSON(
    res,
    200,
    {
      dashboard: cfg.dashboard,
      motores: Object.fromEntries(Object.entries(cfg.motores).map(([k, v]) => [k, { ativo: v.ativo, params: v.params }])),
      agentes: cfg.agentes,
      authAtivo: authEnabled(),
    },
    30,
  );
}
