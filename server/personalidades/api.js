// Rotas do radar de personalidades:
//   GET  /api/personalidades?symbol=BTC/USD          falas de hoje + estudo do histórico + leitura do mercado agora
//   GET  /api/personalidades/estudo?pessoa=&symbol=  todas as falas da pessoa no ativo, com a reação real
//   POST /api/personalidades/decisao                 { id, decisao: 'aprovado' | 'rejeitado', alerta }  (a rédea)
import { HttpError, requireUser } from '../acesso/auth.js';
import { getStore } from '../store/index.js';
import { SYMBOLS } from '../config.js';
import { getNews } from '../news/providers.js';
import { buildSnapshot } from '../snapshot.js';
import { PESSOAS, pessoaPorId } from './registro.js';
import { estudar, detectarNasNoticias, demanda, narrar, falasCuradas } from './estudo.js';

const CHAVE = 'personalidades';
const MAX_FALAS_VIVAS = 500;

async function carregar() {
  const v = await getStore().getConfig(CHAVE);
  return v && typeof v === 'object' ? { decisoes: v.decisoes || {}, falas: v.falas || [] } : { decisoes: {}, falas: [] };
}

// Lê o mercado agora (H1) para cruzar com a fala: viés, força e demanda de compra x venda
async function leituraAgora(symbol) {
  try {
    const s = await buildSnapshot(symbol, 'H1');
    const c = s.analysis?.confluencia;
    return {
      vies: c?.vies === 'comprador' ? 'comprador' : c?.vies === 'vendedor' ? 'vendedor' : null,
      forca: c ? Math.abs(c.score) : null,
      demanda: demanda(s.candles),
      preco: s.candles.at(-1)?.c ?? null,
      simulado: s.status.simulado,
    };
  } catch {
    return null;
  }
}

export async function handlePersonalidadesApi(route, req, body, url) {
  if (!route.startsWith('personalidades')) return undefined;
  const u = await requireUser(req);

  if (route === 'personalidades' && req.method === 'GET') {
    const symbol = url.searchParams.get('symbol') || 'BTC/USD';
    if (!SYMBOLS[symbol]) throw new HttpError(400, 'Ativo inválido');
    const db = await carregar();
    let itens = [];
    for (const h of ['aovivo', '7d']) {
      try {
        const n = await getNews(symbol, h);
        if (!n.exemplo) itens.push(...n.itens);
      } catch {}
    }
    const alertas = detectarNasNoticias(itens, symbol);
    const agora = alertas.length ? await leituraAgora(symbol) : null;
    const estudos = {};
    for (const pid of new Set(alertas.map((a) => a.pessoa))) estudos[pid] = await estudar(pid, symbol, { falasExtras: db.falas });
    const pessoas = PESSOAS.filter((p) => p.ativos.includes(symbol)).map((p) => ({
      id: p.id,
      nome: p.nome,
      cargo: p.cargo,
      pais: p.pais,
      grupo: p.grupo,
      falas: [...falasCuradas(), ...db.falas].filter((f) => f.pessoa === p.id && f.ativos?.[symbol]).length,
    }));
    return {
      symbol,
      atualizado: Date.now(),
      agora,
      pessoas,
      alertas: alertas.map((a) => ({
        ...a,
        estudo: estudos[a.pessoa]?.resumo || null,
        motivoEstudo: estudos[a.pessoa]?.motivo || null,
        texto: narrar(a, estudos[a.pessoa], agora),
        decisao: db.decisoes[a.id] || null,
      })),
      semNoticias: !itens.length,
    };
  }

  if (route === 'personalidades/estudo' && req.method === 'GET') {
    const pessoa = url.searchParams.get('pessoa');
    const symbol = url.searchParams.get('symbol') || 'BTC/USD';
    if (!pessoaPorId(pessoa)) throw new HttpError(404, 'Personalidade não cadastrada.');
    if (!SYMBOLS[symbol]) throw new HttpError(400, 'Ativo inválido');
    const db = await carregar();
    return estudar(pessoa, symbol, { falasExtras: db.falas });
  }

  if (route === 'personalidades/decisao' && req.method === 'POST') {
    const { id, decisao, alerta } = body || {};
    if (!/^[a-f0-9]{16}$/.test(id || '')) throw new HttpError(400, 'Alerta inválido.');
    if (!['aprovado', 'rejeitado'].includes(decisao)) throw new HttpError(400, 'Use "aprovado" ou "rejeitado".');
    if (!alerta || !pessoaPorId(alerta.pessoa) || !SYMBOLS[alerta.symbol]) throw new HttpError(400, 'Dados do alerta incompletos.');
    const store = getStore();
    const db = await carregar();
    const agora = await leituraAgora(alerta.symbol);
    db.decisoes[id] = {
      decisao,
      por: u.nome || 'head',
      em: Date.now(),
      pessoa: alerta.pessoa,
      symbol: alerta.symbol,
      direcao: alerta.direcao || null,
      preco: agora?.preco ?? null,
    };
    // a fala aprovada entra na memória: o próximo estudo dessa pessoa já conta com ela
    db.falas = db.falas.filter((f) => f.id !== `viva-${id}`);
    if (decisao === 'aprovado' && (alerta.direcao === 'alta' || alerta.direcao === 'baixa')) {
      db.falas.push({
        id: `viva-${id}`,
        pessoa: alerta.pessoa,
        data: new Date(alerta.t || Date.now()).toISOString(),
        ativos: { [alerta.symbol]: alerta.direcao },
        tom: 'aprovada',
        resumo: String(alerta.titulo || '').slice(0, 200),
        origem: 'aprovada pelo head',
      });
      db.falas = db.falas.slice(-MAX_FALAS_VIVAS);
    }
    const ids = Object.keys(db.decisoes);
    if (ids.length > 2000) for (const k of ids.slice(0, ids.length - 2000)) delete db.decisoes[k];
    await store.setConfig(CHAVE, db);
    await store.audit(u.nome || 'usuario', `personalidade ${decisao}`, `${alerta.pessoa} · ${alerta.symbol}`).catch(() => {});
    return { ok: true, decisao: db.decisoes[id] };
  }

  return undefined;
}
