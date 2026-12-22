// Rotas de estudos: eventos do front (disparos e desfechos) e o painel /admin#/estudos.
import { HttpError, requireUser, requireAdminRead, requireAdminWrite } from '../acesso/auth.js';
import { getStore } from '../store/index.js';
import { adminUser } from '../acesso/security.js';
import { loadBiblioteca, saveBiblioteca, bibliotecaOrigem, loadStats, recordEvents, taxa, loadEstudosConfig } from './biblioteca.js';
import { backtestRegras } from './backtest.js';
import { SYMBOLS, TIMEFRAMES } from '../config.js';
import { pickProvider, simulated } from '../feeds/providers.js';
import { redact } from '../feeds/b3.js';
import { validateBiblioteca, mergeBiblioteca, CAMPOS, OPERADORES, CATEGORIAS, TIPOS_FONTE, PAISES, VERSAO } from './schema.js';

function parsePacote(body) {
  let p = body.pacote;
  if (typeof p === 'string') {
    if (p.length > 500000) throw new HttpError(400, 'O JSON passa de 500 KB. Divida em partes.');
    try {
      p = JSON.parse(p);
    } catch (e) {
      throw new HttpError(400, `JSON inválido: ${e.message}`);
    }
  }
  if (!p || typeof p !== 'object') throw new HttpError(400, 'Cole um JSON com "fontes" e/ou "regras".');
  if (p.versao != null && p.versao !== VERSAO) throw new HttpError(400, `Versão do esquema ${p.versao} não suportada (atual: ${VERSAO}).`);
  return { fontes: Array.isArray(p.fontes) ? p.fontes : [], regras: Array.isArray(p.regras) ? p.regras : [] };
}

const btCache = new Map();

export async function handleEstudosApi(route, req, body) {
  if (route === 'estudos/eventos' && req.method === 'POST') {
    const u = await requireUser(req);
    if (!Array.isArray(body.eventos)) throw new HttpError(400, 'Envie "eventos".');
    return recordEvents(body.eventos, u.nome || 'aberto');
  }

  if (!route.startsWith('admin/estudos')) return undefined;
  const write = req.method !== 'GET';
  if (write) requireAdminWrite(req);
  else requireAdminRead(req);
  const store = getStore();

  if (route === 'admin/estudos' && !write) {
    const [b, stats, cfg] = await Promise.all([loadBiblioteca({ fresh: true }), loadStats(), loadEstudosConfig()]);
    const regras = b.regras.map((r) => {
      const s = stats.regras[r.id] || { disparos: 0, acertos: 0, erros: 0, porDia: {}, porOrigem: {} };
      const t = taxa(s);
      return {
        ...r,
        stats: {
          disparos: s.disparos,
          acertos: s.acertos,
          erros: s.erros,
          porOrigem: s.porOrigem,
          porDia: s.porDia,
          porBot: s.porBot || null,
          operacoes: s.operacoes || [],
          amostra: t.amostra,
          taxa: t.taxa,
        },
      };
    });
    return {
      fontes: b.fontes,
      regras,
      origem: bibliotecaOrigem(),
      config: cfg,
      esquema: {
        versao: VERSAO,
        campos: CAMPOS,
        operadores: Object.keys(OPERADORES),
        categorias: CATEGORIAS,
        tipos: TIPOS_FONTE,
        paises: PAISES,
      },
    };
  }

  // Backtest das regras sobre o histórico do ativo (cache de 10 min por ativo e tempo gráfico)
  if (route === 'admin/estudos/backtest' && !write) {
    const u = new URL(req.url, 'http://x');
    const symbol = u.searchParams.get('symbol') || 'XAU/USD';
    const tf = u.searchParams.get('tf') || 'H1';
    if (!SYMBOLS[symbol] || !TIMEFRAMES[tf]) throw new HttpError(400, 'Ativo ou tempo gráfico inválido.');
    const [b, cfg] = await Promise.all([loadBiblioteca(), loadEstudosConfig()]);
    const key = `${symbol}|${tf}|${b.regras.map((r) => `${r.id}:${r.status}`).join(',')}`;
    const hit = btCache.get(key);
    if (hit && Date.now() - hit.at < 10 * 60e3) return hit.data;
    let provider = pickProvider(symbol);
    let candles;
    let motivo = null;
    try {
      candles = await provider.history(symbol, tf);
    } catch (e) {
      motivo = redact(e.message);
      provider = simulated;
      candles = await simulated.history(symbol, tf);
    }
    const simuladoBt = provider.id === 'simulado';
    const spec = SYMBOLS[symbol];
    const data = {
      symbol,
      tf,
      simulado: simuladoBt,
      motivo,
      ...backtestRegras(candles.slice(0, -1), b, { assetClass: spec.classe, decimals: spec.decimals, amostraMinima: cfg.amostraMinima }),
    };
    if (!simuladoBt) btCache.set(key, { at: Date.now(), data });
    return data;
  }

  if (route === 'admin/estudos/validar' && write) {
    const pacote = parsePacote(body);
    const { biblioteca, previa } = mergeBiblioteca(await loadBiblioteca({ fresh: true }), pacote);
    const v = validateBiblioteca(biblioteca);
    return { ok: v.ok, erros: v.erros, previa, totais: { fontes: biblioteca.fontes.length, regras: biblioteca.regras.length } };
  }

  if (route === 'admin/estudos/importar' && write) {
    const pacote = parsePacote(body);
    const { biblioteca, previa } = mergeBiblioteca(await loadBiblioteca({ fresh: true }), pacote);
    const v = validateBiblioteca(biblioteca);
    if (!v.ok)
      throw new HttpError(
        400,
        `A importação tem erros: ${v.erros
          .slice(0, 3)
          .map((x) => `${x.item}: ${x.erros[0]}`)
          .join('; ')}`,
      );
    await saveBiblioteca(biblioteca);
    await store.audit(adminUser(), 'estudos_importar', {
      fontes: previa.fontes.novas.length + previa.fontes.atualizadas.length,
      regras: previa.regras.novas.length + previa.regras.atualizadas.length,
    });
    return { ok: true, previa };
  }

  const sm = route.match(/^admin\/estudos\/regra\/([a-z0-9_-]{2,60})\/status$/);
  if (sm && write) {
    const novo = body.status;
    if (!['em teste', 'ativa', 'descartada'].includes(novo)) throw new HttpError(400, 'Status inválido.');
    const b = await loadBiblioteca({ fresh: true });
    const r = b.regras.find((x) => x.id === sm[1]);
    if (!r) throw new HttpError(404, 'Regra não encontrada.');
    if (novo === 'ativa') {
      const [stats, cfg] = await Promise.all([loadStats(), loadEstudosConfig()]);
      const { amostra } = taxa(stats.regras[r.id]);
      if (amostra < cfg.amostraMinima)
        throw new HttpError(
          400,
          `Amostra pequena: ${amostra} de ${cfg.amostraMinima} resultados. A regra continua em teste até juntar a amostra mínima.`,
        );
    }
    const regras = b.regras.map((x) => (x.id === r.id ? { ...x, status: novo } : x));
    await saveBiblioteca({ fontes: b.fontes, regras });
    await store.audit(adminUser(), 'estudos_status', { regra: r.id, de: r.status, para: novo });
    return { ok: true };
  }

  if (route === 'admin/estudos/config' && write) {
    const n = Number(body.amostraMinima);
    if (!(Number.isInteger(n) && n >= 5 && n <= 1000)) throw new HttpError(400, 'A amostra mínima deve ser um número inteiro de 5 a 1000.');
    await store.setConfig('estudos_config', { amostraMinima: n });
    await store.audit(adminUser(), 'estudos_config', { amostraMinima: n });
    return { ok: true };
  }

  throw new HttpError(404, 'Rota de estudos não encontrada.');
}
