// Rotas de mercado: snapshot, notícias, risco, replay, calendário, cotações, voz, parecer e chat.
// Com login ativo, só quem entrou chega aqui (a conferência é feita em rotas/index.js).
// Para criar uma rota: escreva a função e inclua na tabela ROTAS_DE_MERCADO, no fim do arquivo.
import { SYMBOLS, TIMEFRAMES } from '../config.js';
import { DEFAULT_PLATFORM } from '../platforms.js';
import { HttpError } from '../acesso/auth.js';
import { b3Quotes, redact } from '../feeds/b3.js';
import { getNews, getAllNews, HORIZONS } from '../news/providers.js';
import { carregarCalendario, eventosDoAtivo, proximosDoCalendario } from '../news/calendario.js';
import { positionSize } from '../engine/risk.js';
import { avaliarParecer } from '../engine/parecer.js';
import { chat, redigirParecer } from '../ia/llm.js';
import { sintetizar, TtsError } from '../ia/tts.js';
import { pollSeconds } from '../snapshot.js';
import { replayDe } from '../replay.js';
import { cachedSnapshot, binanceQuotes } from './cache.js';
import { sendJSON, sendBinary, params } from './http.js';

// O admin pode desligar cada motor: a rota responde 503 com o motivo.
function exigirMotor(motor, aviso) {
  if (!motor.ativo) throw new HttpError(503, aviso);
}

// Velas, análise e situação do mercado de um ativo
async function snapshot({ res, url, motores, snapshotFor }) {
  exigirMotor(motores.dados, 'O motor de dados foi desligado pelo administrador.');
  const { symbol, tf } = params(url);
  const snap = await cachedSnapshot(symbol, tf, snapshotFor);
  if (!snap.pollMs) snap.pollMs = pollSeconds(symbol, tf) * 1000;
  sendJSON(res, 200, snap, snap.status.simulado ? 0 : pollSeconds(symbol, tf), { protegido: true });
}

// Notícias de um horizonte (?h=) ou de todos
async function noticias({ res, url, motores }) {
  const { symbol } = params(url);
  const h = url.searchParams.get('h');
  if (!motores.noticias.ativo) {
    const vazio = (k) => ({
      symbol,
      horizon: k,
      nome: HORIZONS[k].nome,
      itens: [],
      exemplo: false,
      desligado: true,
      erros: ['Motor de notícias desligado pelo administrador.'],
    });
    sendJSON(
      res,
      200,
      h ? vazio(h) : { horizontes: Object.fromEntries(Object.keys(HORIZONS).map((k) => [k, vazio(k)])), termometro: null },
    );
    return;
  }
  if (h) {
    if (!HORIZONS[h]) throw new HttpError(400, 'Horizonte inválido');
    const data = await getNews(symbol, h);
    // horizonte longo fica muito tempo em cache: protege a cota de 25/dia da Alpha Vantage
    sendJSON(res, 200, data, data.exemplo ? 0 : Math.round(HORIZONS[h].ttl / 1000), { protegido: true });
  } else {
    sendJSON(res, 200, await getAllNews(symbol), 180, { protegido: true });
  }
}

// Calculadora de lote
async function risco({ res, motores, body: b }) {
  exigirMotor(motores.risco, 'A calculadora foi desligada pelo administrador.');
  if (+b.riscoPct > motores.risco.params.riscoMaxPct)
    throw new HttpError(
      400,
      `O administrador limitou o risco a ${String(motores.risco.params.riscoMaxPct).replace('.', ',')}% por operação.`,
    );
  sendJSON(
    res,
    200,
    positionSize({
      platform: b.platform || DEFAULT_PLATFORM,
      symbol: b.symbol,
      saldo: +b.saldo,
      riscoPct: +b.riscoPct,
      entrada: +b.entrada,
      stop: +b.stop,
      alvo: b.alvo ? +b.alvo : null,
    }),
  );
}

// Replay de um dia passado vela a vela (treino na Mesa)
async function replay({ res, url, motores }) {
  exigirMotor(motores.dados, 'O motor de dados foi desligado pelo administrador.');
  const { symbol, tf } = params(url);
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get('dia') || '') ? url.searchParams.get('dia') : null;
  const r = await replayDe(symbol, tf, dia);
  if (r.erro) throw new HttpError(400, r.erro);
  sendJSON(res, 200, r, r.simulado ? 0 : 300, { protegido: true });
}

// Calendário econômico do ativo (eventos de alto e médio impacto de ontem até 7 dias)
async function calendario({ res, url, motores }) {
  const { symbol } = params(url);
  const c = motores.noticias.ativo ? await carregarCalendario() : { eventos: [], fonte: null, erro: 'Motor de notícias desligado.' };
  sendJSON(
    res,
    200,
    { eventos: eventosDoAtivo(c.eventos, symbol), fonte: c.fonte, atualizado: c.atualizado, erro: c.erro },
    c.erro ? 60 : 600,
    { protegido: true },
  );
}

// Cotação de todos os ativos da B3 ou da Binance numa chamada
async function cotacoes({ res, url, motores }) {
  if (!motores.dados.ativo || process.env.SIMULATED === '1') {
    sendJSON(res, 200, { itens: {}, fonte: null, motivo: 'Sem cotação real agora.' });
    return;
  }
  try {
    const plat = url.searchParams.get('p') || 'b3';
    const out = plat === 'b3' ? await b3Quotes() : await binanceQuotes();
    sendJSON(res, 200, out, plat === 'b3' ? 60 : 30, { protegido: true });
  } catch (e) {
    sendJSON(res, 200, { itens: {}, fonte: null, motivo: redact(e.message) });
  }
}

// Voz ElevenLabs (só os resumos importantes). Erro = o navegador usa a própria voz.
async function voz({ res, motores, body }) {
  exigirMotor(motores.voz, 'A voz foi desligada pelo administrador.');
  try {
    const { audio, cache } = await sintetizar(body.texto, {
      limiteDiario: motores.voz.params.limiteDiario,
      modelo: motores.voz.params.modelo,
    });
    sendBinary(res, audio, 'audio/mpeg', { 'x-npt-cache': cache || 'nao' });
  } catch (e) {
    if (!(e instanceof TtsError)) throw e;
    sendJSON(res, e.status, { erro: e.message, motivo: e.motivo, fallback: true });
  }
}

// Parecer sobre a análise do próprio usuário
async function parecer({ res, motores, snapshotFor, body: b }) {
  exigirMotor(motores.analise, 'O motor de análise foi desligado pelo administrador.');
  if (!SYMBOLS[b.symbol] || !TIMEFRAMES[b.tf]) throw new HttpError(400, 'Ativo ou tempo gráfico inválido.');
  const plano = { lado: b.lado, entrada: Number(b.entrada), stop: Number(b.stop), alvo: Number(b.alvo) };
  const snap = await cachedSnapshot(b.symbol, b.tf, snapshotFor);
  let noticias = [];
  if (motores.noticias.ativo) {
    try {
      noticias = (await getNews(b.symbol, 'aovivo')).itens || [];
    } catch {}
  }
  const spec = SYMBOLS[b.symbol];
  const cal = motores.noticias.ativo ? await carregarCalendario().catch(() => null) : null;
  const calendario = cal?.fonte ? proximosDoCalendario(cal.eventos, b.symbol) : null;
  const p = avaliarParecer({
    calendario,
    analise: snap.analysis,
    plano,
    mercado: snap.status?.mercado,
    classe: spec.classe,
    noticias,
    decimals: spec.decimals,
    moeda: spec.classe.startsWith('b3') ? 'BRL' : 'USD',
    simulado: Boolean(snap.status?.simulado),
  });
  if (p.erro) throw new HttpError(400, p.erro);
  const texto = await redigirParecer(p, { symbol: b.symbol, tf: b.tf, plano });
  sendJSON(res, 200, {
    ...p,
    texto: texto || p.resumo,
    via: texto ? 'claude' : 'regras',
    simulado: Boolean(snap.status?.simulado),
    plano,
    symbol: b.symbol,
    tf: b.tf,
    t: Date.now(),
  });
}

// Chat livre
async function conversa({ res, snapshotFor, body: b }) {
  if (!b.pergunta || typeof b.pergunta !== 'string') throw new HttpError(400, 'Pergunta vazia');
  if (!SYMBOLS[b.symbol] || !TIMEFRAMES[b.tf]) throw new HttpError(400, 'Ativo/timeframe inválido');
  const snap = await snapshotFor(b.symbol, b.tf);
  let news = [];
  try {
    const [a, s] = await Promise.all([getNews(b.symbol, 'aovivo'), getNews(b.symbol, '7d')]);
    news = [...a.itens, ...s.itens];
  } catch {}
  sendJSON(res, 200, await chat(b.pergunta, { ...snap, news }, Array.isArray(b.historico) ? b.historico : []));
}

export const ROTAS_DE_MERCADO = {
  snapshot: { tratar: snapshot },
  news: { tratar: noticias },
  replay: { tratar: replay },
  calendario: { tratar: calendario },
  cotacoes: { tratar: cotacoes },
  risk: { metodo: 'POST', tratar: risco },
  tts: { metodo: 'POST', tratar: voz },
  parecer: { metodo: 'POST', tratar: parecer },
  chat: { metodo: 'POST', tratar: conversa },
};
