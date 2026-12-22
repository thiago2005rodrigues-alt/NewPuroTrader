// Estudos da equipe: ler um material, guardar só as lições e usar na decisão, sem nunca afrouxar o risco.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const C = await import('../public/js/escritorio/conhecimento.js');
const { lerTexto, trechos } = await import('../public/js/escritorio/estudo/ler-texto.js');
const { semTempos, tipoDe } = await import('../public/js/escritorio/estudo/arquivos.js');
const T = await import('../public/js/escritorio/turno.js');
const A = await import('../public/js/escritorio/agentes.js');

const ids = (t) => lerTexto(t).licoes.map((l) => l.id).sort();
const valor = (t, id) => lerTexto(t).licoes.find((l) => l.id === id)?.valor;

test('leitura: acha as técnicas em português e inglês, e os números de risco', () => {
  assert.deepEqual(ids('Compre no suporte e venda na resistência.'), ['suporte_resistencia']);
  assert.deepEqual(ids('Always trade with the trend. Wait for the breakout candle to close.'), ['rompimento', 'tendencia']);
  assert.equal(valor('Nunca arrisque mais de um por cento do seu capital em cada operação.', 'risco_por_operacao'), 1);
  assert.equal(valor('Nunca risque mais de 0,5% da conta por trade.', 'risco_por_operacao'), 0.5);
  assert.equal(valor('Never risk more than 2% of your account.', 'risco_por_operacao'), 2);
  assert.equal(valor('Busque um risco retorno de um para dois.', 'risco_retorno'), 2);
  assert.equal(valor('Use a reward to risk of 3:1 on every setup.', 'risco_retorno'), 3);
  assert.equal(valor('Se tomar três stops seguidos, pare de operar no dia.', 'parar_perdas'), 3);
  assert.equal(valor('O limite de perda diária é de 4% da banca.', 'perda_diaria'), 4);
});

test('leitura: não inventa. Texto de outro assunto, número solto e "não faça" não viram lição', () => {
  assert.deepEqual(ids('A receita leva dois ovos, um por cento de sal e trinta minutos de forno.'), []);
  assert.deepEqual(ids('O volume da caixa d’água é de mil litros.'), []);
  assert.deepEqual(ids('Nunca opere médias móveis, isso não funciona.'), []);
  assert.equal(valor('O lucro foi de 30% da conta com risco alto.', 'risco_por_operacao'), undefined, 'fora da faixa possível');
  // livro longo: uma menção perdida não é ensinamento
  assert.deepEqual(ids(`${'palavra qualquer do livro. '.repeat(2000)} Veja o martelo.`), []);
});

test('fala corrida sem pontuação é lida em pedaços; legenda perde os tempos', () => {
  assert.ok(trechos(Array(200).fill('palavra').join(' ')).every((t) => t.split(' ').length <= 40));
  assert.equal(semTempos('WEBVTT\n\n1\n00:00:01.000 --> 00:00:03.000\n<i>Compre no suporte</i>\n'), 'Compre no suporte');
  assert.deepEqual([tipoDe('Aula.MP4'), tipoDe('livro.epub'), tipoDe('virus.exe'), tipoDe('semextensao')], ['video', 'livro', null, null]);
});

const mat = (licoes, nome = 'Aula 1') => ({ em: 1, materiais: [{ id: 'm1', nome, tipo: 'video', em: 1, palavras: 100, licoes }], placar: {} });

test('o que vem de fora é limpo: só técnicas do catálogo, números no limite e nome sem marcação', () => {
  const c = C.normalizarConhecimento({
    em: 5,
    materiais: [
      { id: 'a"><b', nome: '<img src=x onerror=1>', tipo: 'exe', licoes: [{ id: 'constructor' }, { id: 'risco_por_operacao', valor: 90 }, { id: 'risco_retorno' }, { id: 'velas', vezes: -3 }] },
      { id: 'vazio', nome: 'x', licoes: [{ id: '__proto__' }] },
    ],
    placar: { velas: { n: 'x' }, toString: { n: 1 } },
  });
  assert.equal(c.materiais.length, 1);
  assert.doesNotMatch(c.materiais[0].nome, /[<>]/);
  assert.deepEqual(c.materiais[0].licoes, [{ id: 'risco_por_operacao', vezes: 1, valor: 5 }, { id: 'velas', vezes: 1 }]);
  assert.deepEqual(Object.keys(c.placar), ['velas']);
  assert.deepEqual(C.normalizarConhecimento(null).materiais, []);
});

test('regra de ouro: estudo só aperta o risco, nunca afrouxa', () => {
  const cfg = { riscoPct: 1, rrMin: 1.5, pausaAposPerdas: 3, perdaDiariaMaxPct: 3, pontuacaoMin: 35 };
  const solto = C.cfgComEstudo(cfg, mat([{ id: 'risco_por_operacao', valor: 5 }, { id: 'risco_retorno', valor: 1 }, { id: 'parar_perdas', valor: 9 }, { id: 'perda_diaria', valor: 10 }]));
  assert.deepEqual(solto, cfg);
  const duro = C.cfgComEstudo(cfg, mat([{ id: 'risco_por_operacao', valor: 0.5 }, { id: 'risco_retorno', valor: 2 }, { id: 'parar_perdas', valor: 2 }]));
  assert.deepEqual([duro.riscoPct, duro.rrMin, duro.pausaAposPerdas, duro.perdaDiariaMaxPct], [0.5, 2, 2, 3]);
});

// ---------- na mesa ----------
const contrato = { valorPorPontoPorLote: 100, loteMin: 0.01, passo: 0.01, unidade: 'lotes' };
const t0 = Math.floor(Date.UTC(2026, 11, 22, 13, 0) / 1000);
const vela = (i) => ({ t: t0 + i * 300, o: 4100, h: 4101, l: 4099, c: 4100, v: 1 });
const analise = (extra = {}) => ({ pronto: true, preco: 4100, atr: 5, rsi: 50, estrutura: { tendencia: 'alta', eventos: [] }, zonas: [], padroes: [], confluencia: { score: 60, vies: 'comprador', fatores: [{ peso: 60, texto: 'Alta' }] }, cenarios: [{ favorecido: true, lado: 'compra', entrada: 4100, stop: 4095, alvo: 4110, rr: 2, titulo: 'Compra no reteste' }], ...extra });
const snap = (a) => ({ candles: [vela(0), vela(1), vela(2)], analysis: analise(a), status: { mercado: { aberto: true, eventos: [], sessions: [{ id: 'londres', ativa: true }] } } });
function rodar(conhecimento, a, ctxExtra = {}) {
  const e = T.novoEstado([{ id: 'mt5', moeda: 'USD' }]);
  e.conhecimento = conhecimento;
  e.andares.mt5 = e.andares.mt5.filter((x) => x.numero === 21);
  const ag = e.andares.mt5[0];
  Object.assign(ag, { tf: 'M5' });
  const now = (t0 + 900) * 1000;
  T.turnoAndar(e, 'mt5', { snaps: new Map([['XAU/USD|M5', snap(a)]]), radar: {}, contratoDe: () => contrato, now, agora: '10:30', hojeInicioMs: A.inicioDiaBrasilia(now), semanaInicioMs: A.inicioSemanaBrasilia(now), headPresente: true, ...ctxExtra });
  return { e, ag, ideia: e.ideias.mt5.at(-1) };
}

test('a lição a favor entra no debate e no porquê; o risco do estudo vale na operação', () => {
  const { ag, ideia } = rodar(mat([{ id: 'tendencia', vezes: 3 }, { id: 'risco_por_operacao', valor: 0.3 }], 'Livro do Zé'));
  assert.equal(ideia.status, 'executada', ideia.motivoFinal);
  const { projecao } = ag.conta.posicoes[0];
  assert.deepEqual(projecao.estudos, ['tendencia']);
  assert.ok([...projecao.porque.altista.args].some((t) => /a favor da tendência.*Livro do Zé/.test(t)));
  assert.equal(projecao.porque.riscoPct, 0.3);
  assert.equal(ag.cfg.riscoPct > 0.3, true, 'a ficha do trader não é alterada');
});

test('lições contra derrubam a compra que, sem estudo, seria feita', () => {
  const contra = { rsi: 78, estrutura: { tendencia: 'lateral', eventos: [] }, confluencia: { score: 40, vies: 'comprador', fatores: [{ peso: 12, texto: 'Alta' }] } };
  assert.equal(rodar(C.conhecimentoNovo(), contra).ideia.status, 'executada');
  const { ideia, ag } = rodar(mat([{ id: 'rsi_extremo' }, { id: 'lateral' }, { id: 'tendencia' }]), contra);
  assert.equal(ideia.status, 'descartada');
  assert.equal(ag.conta.posicoes.length, 0);
});

test('aprendeu a ficar fora de notícia: não compra contra notícia forte', () => {
  const now = (t0 + 900) * 1000;
  const noticias = { 'XAU/USD': [{ titulo: 'Fed sobe juros', impacto: 90, direcao: 'baixa', t: now - 60e3 }] };
  assert.equal(rodar(C.conhecimentoNovo(), {}, { noticias }).ideia.status, 'executada');
  assert.match(rodar(mat([{ id: 'noticias' }]), {}, { noticias }).ideia.motivoFinal, /notícia forte/);
});

test('a prática manda: lição que só perde é pausada depois de 20 operações e para de votar', () => {
  const c = mat([{ id: 'tendencia' }]);
  let avisos = [];
  for (let i = 0; i < 20; i++) avisos = avisos.concat(C.pontuarEstudo(c, ['tendencia', 'inexistente'], { r: -1, resultado: -10 }));
  assert.equal(avisos.length, 1);
  assert.deepEqual(C.votoDoEstudo(c, snap(), 'compra'), { favor: [], contra: [] });
});

test('turno 24 h recebe o estudo do site, guarda o placar e ignora versão velha', () => {
  const e = T.novoEstado([{ id: 'mt5', moeda: 'USD' }]);
  e.conhecimento.placar = { velas: { n: 2, ganhos: 1, somaR: 1 } };
  const d = (em, licao) => ({ id: `cfg:conhecimento:${em}`, tipo: 'conhecimento', em, valor: { ...mat([{ id: licao }]), em } });
  T.aplicarDecisoesHead(e, 'mt5', [d(20, 'velas')], {});
  T.aplicarDecisoesHead(e, 'mt5', [d(10, 'medias')], {});
  assert.equal(e.conhecimento.materiais[0].licoes[0].id, 'velas');
  assert.equal(e.conhecimento.placar.velas.n, 2);
});

test('telões: uma operação por TV, aberta antes de ordem, e quem está livre completa', async () => {
  globalThis.window ??= { matchMedia: () => ({ matches: false }) };
  globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
  const { estado } = await import('../public/js/escritorio/estado.js');
  const { montarTeloes } = await import('../public/js/escritorio/tela/teloes.js');
  Object.assign(estado, { plat: 'mt5', cfg: { plataformas: [{ id: 'mt5', moeda: 'USD', ativos: [] }] }, andares: { mt5: A.andarPadrao('mt5', 'USD') } });
  const [vitor, alice, otavio] = estado.andares.mt5;
  const pos = (lado, aberta) => ({ id: 'p1', symbol: 'EUR/USD', tf: 'M5', lado, lotes: 1, entrada: 1.1, stop: 1.2, alvo: 1, aberta, realizado: 0, custos: {}, contrato });
  alice.conta.posicoes.push(pos('venda', 1000));
  vitor.conta.posicoes.push(pos('compra', 500));
  otavio.conta.ordens.push({ id: 'o1', symbol: 'XAU/USD', tf: 'M15', lado: 'compra', preco: 4000, stop: 3990, alvo: 4020, criada: 9999 });
  const tvs = montarTeloes(1000e3);
  assert.deepEqual(tvs.map((t) => [t.nome, t.tipo]).slice(0, 3), [['Alice', 'aberta'], ['Vitor', 'aberta'], ['Otávio', 'ordem']]);
  assert.equal(tvs.length, 5);
  assert.equal(tvs[0].titulo, 'VENDA EUR/USD');
  assert.ok(tvs[0].nova);
  // mais operações que TVs: revezam de 10 em 10 s
  for (let i = 0; i < 4; i++) vitor.conta.posicoes.push(pos('compra', i));
  assert.notDeepEqual(montarTeloes(0), montarTeloes(10e3));
});

test('segurança: só o processo de transcrição tem regra própria, igual na Vercel e no servidor local', async () => {
  const S = await import('../server/acesso/security.js');
  const v = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url)));
  const [geral, worker] = v.headers;
  assert.equal(worker.source, S.WORKER_ESTUDO);
  assert.equal(worker.headers.find((h) => h.key === 'Content-Security-Policy').value, S.CSP_ESTUDO);
  assert.equal(geral.headers.find((h) => h.key === 'Content-Security-Policy').value, S.CSP, 'a página continua sem WebAssembly nem acesso a fora');
  const re = new RegExp(`^${geral.source}$`);
  assert.ok(re.test('/escritorio') && re.test('/js/escritorio/tela/estudo.js') && !re.test(S.WORKER_ESTUDO));
});
