// Fase 5: textos simples (explica.js), parecer da análise do usuário e voz ElevenLabs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { forcaSinal, concordancia, viesFrase, rrTexto, riscoCenario, cenarioFraco, ordenarCenarios, resumoHermes, velaImportante, mudancasSessao, explicar, INFO_IDS, gatilhoCurto } from '../public/js/comum/explica.js';
import { avaliarParecer, validarPlano, proximosEventos } from '../server/engine/parecer.js';
import { sintetizar, limparTexto, hashTexto, usoHoje, _clearTtsCache, TtsError, MODELOS } from '../server/ia/tts.js';
import { jsonStore } from '../server/store/json.js';
import { normalizeMotores } from '../server/acesso/adminconfig.js';
import { analyze } from '../server/engine/analysis.js';
import { marketStatus } from '../server/engine/sessions.js';

test('força do sinal: faixas Fraca, Moderada e Forte', () => {
  assert.equal(forcaSinal(10).nivel, 'Fraca');
  assert.equal(forcaSinal(-24).nivel, 'Fraca');
  assert.equal(forcaSinal(25).nivel, 'Moderada');
  assert.equal(forcaSinal(-49).nivel, 'Moderada');
  assert.equal(forcaSinal(50).nivel, 'Forte');
  assert.equal(forcaSinal(-120).n, 100);
  assert.equal(forcaSinal(34).texto, 'Força do sinal: Moderada');
  assert.equal(forcaSinal(-60).lado, 'venda');
});

test('concordância conta os sinais do mesmo lado', () => {
  const fatores = [{ peso: 20 }, { peso: 25 }, { peso: -10 }, { peso: 10 }, { peso: 15 }, { peso: -5 }];
  assert.deepEqual(concordancia(fatores, 55), { concordam: 4, total: 6 });
  assert.deepEqual(concordancia(fatores, 0), { concordam: 0, total: 6 });
});

test('viés em frase e risco:retorno em dinheiro', () => {
  assert.equal(viesFrase('comprador', 34), 'viés de compra moderado');
  assert.equal(viesFrase('vendedor', -70), 'viés de venda forte');
  assert.match(viesFrase('neutro', 5), /aguardar/);
  assert.equal(rrTexto(2.1, 'BRL'), 'para cada R$ 1 arriscado, alvo de R$ 2,10');
  assert.equal(rrTexto(1.5, 'USD'), 'para cada US$ 1 arriscado, alvo de US$ 1,50');
  assert.equal(rrTexto(null), 'sem alvo definido');
});

test('risco do cenário pela distância do stop em ATR e pelo R:R', () => {
  assert.equal(riscoCenario({ entrada: 100, stop: 99, alvo: 103 }, 1).nivel, 'baixo'); // 1 ATR, 3R
  assert.equal(riscoCenario({ entrada: 100, stop: 99, alvo: 101.6 }, 1).nivel, 'médio'); // 1,6R
  assert.equal(riscoCenario({ entrada: 100, stop: 96, alvo: 101 }, 1).nivel, 'alto'); // 4 ATR e 0,25R
  assert.equal(riscoCenario({ entrada: 100, stop: 99.8, alvo: 101 }, 1).nivel, 'médio'); // stop curto
  const r = riscoCenario({ entrada: 100, stop: 98, alvo: 104 }, 1);
  assert.equal(r.stopAtr, 2);
  assert.equal(r.rr, 2);
  assert.match(r.texto, /^Risco baixo: stop a 2,0 ATR/);
  assert.equal(riscoCenario({ entrada: null, stop: 1 }, 1), null);
});

test('cenários fracos (R:R < 1,5) ficam por último e separados', () => {
  const cs = [
    { titulo: 'A', lado: 'compra', rr: 1.03, entrada: 1, stop: 0.9 },
    { titulo: 'B', lado: 'venda', rr: 2.4, entrada: 1, stop: 1.1 },
    { titulo: 'C', lado: 'compra', rr: 3, favorecido: true, entrada: 1, stop: 0.9 },
    { titulo: 'D', lado: 'aguardar' },
  ];
  assert.equal(cenarioFraco(cs[0]), true);
  assert.equal(cenarioFraco(cs[3]), false);
  const { bons, fracos } = ordenarCenarios(cs);
  assert.deepEqual(bons.map((x) => x.c.titulo), ['C', 'B', 'D']);
  assert.deepEqual(fracos.map((x) => x.i), [0]);
});

// série sintética em alta para o motor
function serie(n = 160, passo = 0.6) {
  const out = [];
  let p = 100;
  for (let i = 0; i < n; i++) {
    const onda = Math.sin(i / 5) * 2.2;
    const o = p;
    p = 100 + i * passo * 0.1 + onda;
    out.push({ t: 1_700_000_000 + i * 300, o, h: Math.max(o, p) + 0.4, l: Math.min(o, p) - 0.4, c: p, v: 1 });
  }
  return out;
}

test('resumo falado no formato Hermes: sessão, viés, gatilho, risco, stop e invalidação', () => {
  const a = analyze(serie(), { decimals: 2 });
  assert.ok(a.pronto);
  const fav = { lado: 'compra', tipo: 'rompimento', entrada: 4120, stop: 4108, alvo: 4139, rr: 1.6, favorecido: true, titulo: 'x', nivelInvalidacao: 4110 };
  const analise = { ...a, atr: 8, confluencia: { ...a.confluencia, vies: 'comprador', score: 34 }, cenarios: [fav] };
  const t = resumoHermes({ evento: 'Londres abriu', nome: 'Ouro', analise, decimals: 0 });
  assert.equal(t, 'Londres abriu. Ouro com viés de compra moderado. Entrada só com fechamento acima de 4.120; risco médio, stop em 4.108. Perde validade com fechamento abaixo de 4.110.');
  const semVies = resumoHermes({ hora: '14h05', sessoes: ['Nova York'], nome: 'Ouro', analise: { ...analise, confluencia: { vies: 'neutro', score: 5, fatores: [] } }, decimals: 0 });
  assert.match(semVies, /^14h05, Nova York aberta\. Ouro com sem viés claro|^14h05, Nova York aberta\./);
  assert.match(semVies, /Sem entrada agora/);
  assert.equal(gatilhoCurto({ lado: 'venda', tipo: 'rejeicao', entrada: 10 }, 0), 'Entrada só com rejeição em 10 no fechamento da vela');
  assert.equal(resumoHermes({ analise: { pronto: false } }), null);
});

test('vela importante e mudanças de sessão', () => {
  const base = { pronto: true, confluencia: { vies: 'neutro', score: 10 }, estrutura: { tendencia: 'lateral', eventos: [] }, rompimentos: [], cenarios: [] };
  assert.equal(velaImportante(base, { ...base }), false);
  assert.equal(velaImportante(base, { ...base, confluencia: { vies: 'comprador', score: 30 } }), true);
  assert.equal(velaImportante(base, { ...base, confluencia: { vies: 'neutro', score: 24 } }), false);
  assert.equal(velaImportante(base, { ...base, rompimentos: [{ tipo: 'rompimento_alta', zona: { mid: 10 } }] }), true);
  assert.equal(velaImportante(null, base), true);
  assert.deepEqual(mudancasSessao(['Ásia'], ['Ásia', 'Londres']), ['Londres abriu']);
  assert.deepEqual(mudancasSessao(['Londres', 'Nova York'], ['Nova York']), ['Londres fechou']);
  assert.deepEqual(mudancasSessao(['Ásia'], ['Ásia']), []);
});

test('balões ⓘ: todos os cards têm texto, com e sem dados', () => {
  for (const id of ['preco', 'vies', 'leitura', 'cenarios', 'chat', 'calculadora', 'carrosseis', 'termometro', 'sessoes', 'conta', 'bot', 'cerebro', 'estudos', 'projecoes', 'operar', 'grafico', 'parecer', 'diario']) {
    assert.ok(INFO_IDS.includes(id), id);
    const vazio = explicar(id, {});
    assert.ok(vazio.resumo.length > 10 && vazio.uso.length > 10, id);
    assert.doesNotMatch(vazio.texto, /undefined|NaN|null/, id);
  }
  const a = { pronto: true, confluencia: { vies: 'comprador', score: 34, fatores: [{ peso: 20 }, { peso: 25 }, { peso: 10 }, { peso: 15 }, { peso: -10 }, { peso: -5 }] }, estrutura: { tendencia: 'alta' }, rsi: 55, atr: 3, padroes: [], cenarios: [] };
  const v = explicar('vies', { nome: 'O ouro', analise: a });
  assert.equal(v.resumo, 'O ouro está com viés de compra moderado: 4 de 6 sinais concordam. Isso não é chance de acerto.');
  assert.equal(explicar('nada', {}), null);
});

test('narração do servidor fala em força do sinal, não em pontuação', async () => {
  const { narrate } = await import('../server/engine/analysis.js');
  const a = analyze(serie(), { decimals: 2 });
  const [m] = narrate(null, a, { symbol: 'XAU/USD', tf: 'M5' });
  assert.match(m, /força do sinal (fraca|moderada|forte)/);
  assert.doesNotMatch(m, /\(-?\d+\)/);
  for (const c of a.cenarios.filter((x) => x.entrada != null)) {
    assert.ok(['reteste', 'rejeicao', 'rompimento'].includes(c.tipo));
    assert.ok(Number.isFinite(c.nivelInvalidacao));
  }
});

// ---------- parecer ----------
const zonasPadrao = [
  { lo: 98, hi: 99, mid: 98.5, papel: 'suporte', toques: 3, flip: false, forca: 4 },
  { lo: 106, hi: 107, mid: 106.5, papel: 'resistencia', toques: 2, flip: false, forca: 3 },
];
const analiseBase = (extra = {}) => ({
  pronto: true, preco: 100, atr: 1, ema50: 99, rsi: 55,
  estrutura: { tendencia: 'alta', motivo: 'Topos e fundos ascendentes (HH + HL).', eventos: [] },
  zonas: zonasPadrao,
  confluencia: { score: 45, vies: 'comprador', fatores: [] },
  cenarios: [{ lado: 'compra', titulo: 'Compra no reteste do suporte', favorecido: true, entrada: 99, stop: 97.7, alvo: 106 }],
  ...extra,
});
// sábado ao meio-dia: nenhum horário de dados dos EUA nas próximas 3 horas
const SABADO = new Date('2026-03-07T15:00:00Z');
const mercadoAberto = { aberto: true, overlapLondresNY: true, sessions: [{ id: 'londres', ativa: true }, { id: 'novayork', ativa: true }] };

test('parecer: valida o plano', () => {
  assert.match(validarPlano({ lado: 'compra', entrada: 100, stop: 101, alvo: 105 }), /stop fica abaixo/);
  assert.match(validarPlano({ lado: 'venda', entrada: 100, stop: 99, alvo: 95 }), /stop fica acima/);
  assert.match(validarPlano({ lado: 'x' }), /compra ou venda/);
  assert.match(validarPlano({ lado: 'compra', entrada: 100, stop: 99 }), /alvo/);
  assert.equal(validarPlano({ lado: 'compra', entrada: 100, stop: 99, alvo: 103 }), null);
  assert.ok(avaliarParecer({ analise: analiseBase(), plano: { lado: 'compra', entrada: 1, stop: 2, alvo: 3 } }).erro);
});

test('parecer Boa: compra no suporte, a favor da tendência, R:R 3, horário bom', () => {
  const p = avaliarParecer({ analise: analiseBase(), plano: { lado: 'compra', entrada: 99, stop: 97.7, alvo: 102.9 }, mercado: mercadoAberto, classe: 'fx', agora: SABADO });
  assert.equal(p.veredito, 'Boa', JSON.stringify(p.motivos));
  assert.ok(p.motivos.some((m) => m.ok && /zona de suporte/.test(m.texto)));
  assert.ok(p.motivos.some((m) => m.ok && /estrutura de alta/.test(m.texto)));
  assert.ok(p.motivos.some((m) => m.ok && /cenário favorecido/.test(m.texto)));
  assert.equal(p.aviso, 'Avaliação das regras do motor, não é recomendação.');
});

test('parecer Ruim: venda contra a tendência, R:R abaixo de 1 e zona no caminho', () => {
  const p = avaliarParecer({ analise: analiseBase(), plano: { lado: 'venda', entrada: 100, stop: 101, alvo: 99.5 }, mercado: mercadoAberto, classe: 'fx', agora: SABADO });
  assert.equal(p.veredito, 'Ruim');
  assert.ok(p.motivos.some((m) => !m.ok && /Contra a estrutura/.test(m.texto)));
  assert.ok(p.motivos.some((m) => !m.ok && /Risco:retorno fraco/.test(m.texto)));
  assert.ok(p.motivos.some((m) => !m.ok && /Conflita com o cenário favorecido/.test(m.texto)));
});

test('parecer Arriscada e motivos de zona no caminho, mercado fechado e regra de bloqueio', () => {
  const p = avaliarParecer({ analise: analiseBase(), plano: { lado: 'compra', entrada: 100, stop: 98.8, alvo: 110 }, mercado: { aberto: false, sessions: [] }, classe: 'fx', agora: SABADO });
  assert.ok(p.motivos.some((m) => !m.ok && /no caminho \(106/.test(m.texto)));
  assert.ok(p.motivos.some((m) => !m.ok && /Mercado fechado/.test(m.texto)));
  assert.notEqual(p.veredito, 'Boa');
  const bloq = avaliarParecer({ analise: analiseBase({ cenarios: [{ lado: 'compra', favorecido: true, titulo: 'x', bloqueado: { texto: 'Bloqueado pela regra: notícia forte' } }] }), plano: { lado: 'compra', entrada: 99, stop: 97.7, alvo: 102.9 }, mercado: mercadoAberto, agora: SABADO });
  assert.equal(bloq.veredito, 'Ruim');
  assert.ok(bloq.motivos.some((m) => /Bloqueado pela regra/.test(m.texto)));
});

test('parecer cita regra de estudo ativa e notícia de alto impacto', () => {
  const analise = analiseBase({ confluencia: { score: 45, vies: 'comprador', fatores: [{ peso: 10, texto: 'Pin bar em suporte (fonte: Livro X)', regra: 'r1' }] } });
  const noticias = [{ titulo: 'Fed surpreende', impacto: 85, t: SABADO.getTime() - 3600e3 }];
  const p = avaliarParecer({ analise, plano: { lado: 'compra', entrada: 99, stop: 97.7, alvo: 102.9 }, mercado: mercadoAberto, noticias, agora: SABADO });
  assert.ok(p.motivos.some((m) => m.ok && /Regra de estudo a favor: Pin bar/.test(m.texto)));
  assert.ok(p.motivos.some((m) => !m.ok && /alto impacto nas últimas 3 horas: "Fed surpreende"/.test(m.texto)));
});

test('próximos eventos: janela de dados dos EUA às 08:30 de Nova York em dia útil', () => {
  const quarta = new Date('2026-03-04T12:00:00Z'); // 07:00 em Nova York
  const ev = proximosEventos(quarta, { horas: 3, classe: 'fx' });
  assert.ok(ev.some((e) => /dados dos EUA/.test(e.texto) && e.emMin === 90));
  assert.equal(proximosEventos(SABADO, { horas: 3 }).length, 0);
  assert.ok(proximosEventos(new Date('2026-03-04T12:00:00Z'), { horas: 3, classe: 'b3acao' }).some((e) => /B3/.test(e.texto)));
  assert.ok(marketStatus('fx', quarta));
});

// ---------- voz ElevenLabs ----------
const tmpStore = () => jsonStore(join(tmpdir(), `npt-tts-${process.pid}-${Math.random().toString(36).slice(2)}.json`));
function comChaves(fn) {
  return async () => {
    const a = process.env.ELEVENLABS_API_KEY;
    const b = process.env.ELEVENLABS_VOICE_ID;
    process.env.ELEVENLABS_API_KEY = 'chave-secreta-teste';
    process.env.ELEVENLABS_VOICE_ID = 'voz123';
    _clearTtsCache();
    try {
      await fn();
    } finally {
      if (a === undefined) delete process.env.ELEVENLABS_API_KEY;
      else process.env.ELEVENLABS_API_KEY = a;
      if (b === undefined) delete process.env.ELEVENLABS_VOICE_ID;
      else process.env.ELEVENLABS_VOICE_ID = b;
    }
  };
}

test('tts sem chave: erro sem-chave para o navegador usar a própria voz', async () => {
  const a = process.env.ELEVENLABS_API_KEY;
  delete process.env.ELEVENLABS_API_KEY;
  await assert.rejects(sintetizar('Olá', { store: tmpStore() }), (e) => e instanceof TtsError && e.motivo === 'sem-chave' && e.status === 503);
  if (a !== undefined) process.env.ELEVENLABS_API_KEY = a;
});

test('tts: chama a ElevenLabs uma vez, depois usa o cache, e conta o uso do dia', comChaves(async () => {
  const store = tmpStore();
  const chamadas = [];
  const fetchFn = async (url, opt) => {
    chamadas.push({ url, opt });
    return new Response(new Uint8Array([0xff, 0xf3, 1, 2]), { status: 200, headers: { 'content-type': 'audio/mpeg' } });
  };
  const r1 = await sintetizar('Londres abriu. Ouro com viés de compra.', { store, fetchFn, limiteDiario: 1000 });
  assert.equal(r1.cache, null);
  assert.equal(r1.audio.length, 4);
  const r2 = await sintetizar('Londres abriu. Ouro com viés de compra.', { store, fetchFn, limiteDiario: 1000 });
  assert.equal(r2.cache, 'memoria');
  assert.equal(chamadas.length, 1);
  assert.match(chamadas[0].url, /text-to-speech\/voz123/);
  assert.equal(chamadas[0].opt.headers['xi-api-key'], 'chave-secreta-teste');
  const body = JSON.parse(chamadas[0].opt.body);
  assert.equal(body.model_id, MODELOS.flash);
  assert.equal(body.language_code, 'pt');
  const uso = await usoHoje(store);
  assert.equal(uso.caracteres, 'Londres abriu. Ouro com viés de compra.'.length);
  assert.equal(uso.cache, 1);
  // multilingual não recebe language_code
  await sintetizar('Outro texto', { store, fetchFn, limiteDiario: 1000, modelo: 'multilingual' });
  assert.equal(JSON.parse(chamadas[1].opt.body).language_code, undefined);
}));

test('tts: respeita o limite diário e nunca repassa a chave nas mensagens de erro', comChaves(async () => {
  const store = tmpStore();
  const fetchFn = async () => new Response('{"detail":"quota chave-secreta-teste"}', { status: 401 });
  await assert.rejects(sintetizar('x'.repeat(50), { store, fetchFn, limiteDiario: 10 }), (e) => e.motivo === 'limite' && e.status === 429);
  await assert.rejects(sintetizar('texto curto', { store, fetchFn, limiteDiario: 1000 }), (e) => e.motivo === 'erro' && !e.message.includes('chave-secreta') && /HTTP 401/.test(e.message));
  const caiu = async () => {
    throw new Error('getaddrinfo chave-secreta-teste');
  };
  await assert.rejects(sintetizar('mais um', { store, fetchFn: caiu }), (e) => !e.message.includes('chave-secreta'));
}));

test('tts: texto limpo, hash estável e config do admin', () => {
  assert.equal(limparTexto('  zona 4.100–4.120\n  agora '), 'zona 4.100 a 4.120 agora');
  assert.equal(limparTexto('a'.repeat(900)).length, 400);
  assert.equal(hashTexto('a', 'm', 'v'), hashTexto('a', 'm', 'v'));
  assert.notEqual(hashTexto('a', 'm', 'v'), hashTexto('b', 'm', 'v'));
  const m = normalizeMotores({ voz: { ativo: true, params: { limiteDiario: '5000', modelo: 'multilingual' } } });
  assert.deepEqual(m.voz.params, { limiteDiario: 5000, modelo: 'multilingual' });
  assert.deepEqual(normalizeMotores({ voz: { params: { limiteDiario: -3, modelo: 'hack' } } }).voz.params, { limiteDiario: 0, modelo: 'flash' });
});

test('cérebro rastreia o parecer e grava o desfecho por veredito', async () => {
  const { createBrain, trackParecer, advanceVirtual, stats, trackScenario } = await import('../public/js/conta/cerebro.js');
  const brain = createBrain();
  const contexto = { symbol: 'XAU/USD', tf: 'M5', sessao: 'londres', vies: 'comprador', estrutura: 'alta', padroes: [], regras: [] };
  const item = trackParecer(brain, { parecer: { veredito: 'Boa', plano: { lado: 'compra', entrada: 100, stop: 99, alvo: 102 } }, contexto, t: 1000 });
  assert.equal(item.veredito, 'Boa');
  assert.equal(trackParecer(brain, { parecer: { veredito: 'Boa', plano: { lado: 'compra', entrada: 100, stop: 99, alvo: 102 } }, contexto, t: 1000 }), null, 'sem duplicar');
  // o parecer não impede o cérebro de rastrear o cenário favorecido
  assert.ok(trackScenario(brain, { cenario: { lado: 'venda', entrada: 105, stop: 106, alvo: 103 }, contexto, t: 1000 }));
  advanceVirtual(brain, 'XAU/USD', 'M5', [{ t: 1300, o: 100.5, h: 100.6, l: 99.9, c: 100.2 }, { t: 1600, o: 100.2, h: 102.3, l: 100.1, c: 102.1 }]);
  assert.equal(brain.pareceres[0].desfecho, 'alvo');
  assert.equal(brain.pareceres[0].r, 2);
  const s = stats(brain);
  const g = s.porContexto.find((x) => x.dim === 'veredito');
  assert.equal(g.valor, 'Boa');
  assert.equal(g.acertos, 1);
});

test('calendário econômico real: parse do ForexFactory, filtro por ativo, cache e queda para os horários fixos', async () => {
  const { parseForexFactory, eventosDoAtivo, carregarCalendario, proximosDoCalendario, _resetCalendario } = await import('../server/news/calendario.js');
  const agora = Date.parse('2026-03-04T12:00:00Z');
  const json = [
    { title: 'CPI m/m', country: 'USD', date: '2026-03-04T08:30:00-05:00', impact: 'High', forecast: '0.3%', previous: '0.2%' },
    { title: 'ECB Press Conference', country: 'EUR', date: '2026-03-04T08:45:00-05:00', impact: 'High' },
    { title: 'Selic Rate', country: 'BRL', date: '2026-03-04T17:30:00-03:00', impact: 'High' },
    { title: 'Crude Oil Inventories', country: 'USD', date: '2026-03-04T10:30:00-05:00', impact: 'Medium' },
    { title: 'Bank Holiday', country: 'JPY', date: '2026-03-04T00:00:00+09:00', impact: 'Holiday' },
    { title: 'quebrado', date: 'xx' },
  ];
  const ev = parseForexFactory(json);
  assert.equal(ev.length, 5);
  assert.equal(ev[0].impacto, 'feriado');
  assert.deepEqual(eventosDoAtivo(ev, 'XAU/USD', { de: agora - 1e9, ate: agora + 1e9 }).map((e) => e.titulo), ['CPI m/m', 'Crude Oil Inventories']);
  assert.ok(eventosDoAtivo(ev, 'EUR/USD', { de: agora - 1e9, ate: agora + 1e9 }).some((e) => e.pais === 'EUR'));
  assert.ok(eventosDoAtivo(ev, 'PETR4', { de: agora - 1e9, ate: agora + 1e9 }).some((e) => e.titulo === 'Selic Rate'));
  const prox = proximosDoCalendario(ev, 'XAU/USD', { agora, horas: 3 });
  assert.deepEqual(prox.map((e) => [e.curto, e.emMin]), [['USD CPI m/m', 90]]);
  // cache e queda
  _resetCalendario();
  let n = 0;
  const ok = async () => (n++, new Response(JSON.stringify(json), { status: 200 }));
  assert.equal((await carregarCalendario({ fetchFn: ok, agora })).eventos.length, 5);
  await carregarCalendario({ fetchFn: ok, agora: agora + 60e3 });
  assert.equal(n, 1, 'segunda chamada vem do cache');
  const caiu = await carregarCalendario({ fetchFn: async () => new Response('x', { status: 503 }), agora: agora + 2 * 3600e3 });
  assert.equal(caiu.eventos.length, 5);
  assert.match(caiu.erro, /última cópia/);
  _resetCalendario();
  const nada = await carregarCalendario({ fetchFn: async () => { throw new Error('sem rede'); }, agora });
  assert.deepEqual(nada.eventos, []);
  assert.match(nada.erro, /horários fixos/);
  // parecer usa o calendário quando existe
  const p = avaliarParecer({ analise: analiseBase(), plano: { lado: 'compra', entrada: 99, stop: 97.7, alvo: 102.9 }, mercado: mercadoAberto, agora: SABADO, calendario: [{ curto: 'USD CPI m/m', emMin: 20 }] });
  assert.ok(p.motivos.some((m) => !m.ok && /Calendário econômico: USD CPI m\/m em 20 min/.test(m.texto)));
  const limpo = avaliarParecer({ analise: analiseBase(), plano: { lado: 'compra', entrada: 99, stop: 97.7, alvo: 102.9 }, mercado: mercadoAberto, agora: SABADO, calendario: [] });
  assert.ok(limpo.motivos.some((m) => m.ok && /Calendário econômico sem evento/.test(m.texto)));
});
