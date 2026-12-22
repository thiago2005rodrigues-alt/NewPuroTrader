// Turno do escritório (o mesmo código do navegador e do GitHub Actions): debate, cérebro, graduação e regra do dado simulado.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const E = await import('../public/js/escritorio/equipe.js');
const A = await import('../public/js/escritorio/agentes.js');
const T = await import('../public/js/escritorio/turno.js');

const contrato = { valorPorPontoPorLote: 100, loteMin: 0.01, passo: 0.01, unidade: 'lotes' };
const t0 = Math.floor(Date.UTC(2026, 11, 22, 13, 0) / 1000);
const vela = (i, o, h, l, c) => ({ t: t0 + i * 300, o, h, l, c, v: 1 });
const fatores = [{ peso: 30, texto: 'Tendência de alta no H1' }, { peso: 12, texto: 'RSI saindo de sobrevenda' }, { peso: -8, texto: 'Resistência próxima' }];
const snap = (over = {}) => ({
  candles: [vela(0, 4100, 4101, 4099, 4100), vela(1, 4100, 4101, 4099, 4100), vela(2, 4100, 4100.5, 4099.5, 4100)],
  analysis: { pronto: true, confluencia: { score: 72, vies: 'comprador', fatores }, cenarios: [{ favorecido: true, lado: 'compra', entrada: 4100, stop: 4095, alvo: 4110, rr: 2, titulo: 'Compra no reteste', gatilho: 'fechar acima de 4.100' }] },
  status: { mercado: { aberto: true, eventos: [], sessions: [{ id: 'londres', ativa: true }, { id: 'ny', ativa: true }] } },
  ...over,
});
const plataformas = [{ id: 'mt5', moeda: 'USD' }];
const so = (e, plat, keep) => {
  e.andares[plat] = e.andares[plat].filter((a) => a.numero === keep);
  e.andares[plat][0].symbol = 'XAU/USD';
  e.andares[plat][0].tf = 'M5';
  return e.andares[plat][0];
};
const ctxDe = (snaps, now = (t0 + 900) * 1000) => ({ snaps, radar: {}, contratoDe: () => contrato, now, agora: '10:30', hojeInicioMs: A.inicioDiaBrasilia(now), semanaInicioMs: A.inicioSemanaBrasilia(now), headPresente: true });

test('debate: argumentos a favor e contra com convicção; falas só entram se o Head aprovou', () => {
  const pers = [
    { symbol: 'XAU/USD', nome: 'Trump', titulo: 'dólar forte', direcao: 'baixa', impacto: 90, decisao: { decisao: 'aprovado' } },
    { symbol: 'XAU/USD', nome: 'Musk', titulo: 'ignorada', direcao: 'baixa', impacto: 90, decisao: null },
  ];
  const d = E.debate({ analysis: snap().analysis, personalidades: pers, symbol: 'XAU/USD', demanda: { compraPct: 70 } });
  assert.equal(d.altista.args[0].texto, 'Tendência de alta no H1');
  assert.ok(d.baixista.args.some((x) => /Trump/.test(x.texto)));
  assert.ok(!d.baixista.args.some((x) => /Musk/.test(x.texto)), 'fala não aprovada fica fora');
  assert.equal(d.altista.conviccao + d.baixista.conviccao, 100);
  assert.equal(d.vencedor, 'altista');
});

test('cérebro: só ajusta depois de 20 operações no mesmo contexto, e passa a evitar o que perde', () => {
  const t = A.createAgente({ numero: 7, bancada: 'scalpers', symbol: 'XAU/USD', tf: 'M5' }, { plataforma: 'mt5', moeda: 'USD' });
  const ctx = E.contextoDe(snap(), 72);
  assert.equal(ctx, 'londres+ny|comprador|forte');
  for (let i = 0; i < 19; i++) assert.equal(E.aprender(t, { contexto: ctx, r: -1, resultado: -10, motivo: 'stop' }).ajuste, null);
  const { ajuste } = E.aprender(t, { contexto: ctx, r: -1, resultado: -10, motivo: 'stop' });
  assert.match(ajuste, /EVITAR/);
  assert.equal(E.filtroCerebro(t, ctx, 72).ok, false);
  t.cerebro.aprender = false;
  assert.equal(E.filtroCerebro(t, ctx, 72).ok, true, 'com o aprendizado desligado o cérebro não filtra');
  const outro = 'fora|vendedor|moderada';
  t.cerebro.aprender = true;
  for (let i = 0; i < 20; i++) E.aprender(t, { contexto: outro, r: 1.5, resultado: 15, motivo: 'alvo' });
  assert.ok(t.cerebro.preferir.includes(outro));
  assert.equal(E.filtroCerebro(t, outro, 40).bonus, 5);
  assert.ok(t.cerebro.licoes.length <= 40);
});

test('graduação: robô novo não está apto; precisa cumprir TODOS os critérios na demo', () => {
  const t = A.createAgente({ numero: 7, bancada: 'scalpers', symbol: 'XAU/USD', tf: 'M5' }, { plataforma: 'mt5', moeda: 'USD' });
  const g = E.graduacao(t);
  assert.equal(g.apto, false);
  assert.equal(g.itens.length, 7);
  // 250 operações, 40 dias, 60% de acerto a 1,5R, saídas sempre no plano
  const inicio = Date.UTC(2026, 9, 1) / 1000;
  let saldo = t.conta.saldoInicial;
  t.conta.curva = [];
  t.conta.historico = Array.from({ length: 250 }, (_, i) => {
    const ganho = i % 5 < 3;
    const resultado = ganho ? 15 : -10;
    saldo += resultado;
    t.conta.curva.push({ t: inicio + i * 14000, saldo });
    return { aberta: inicio + i * 14000, resultado, r: ganho ? 1.5 : -1, motivo: ganho ? 'alvo' : 'stop' };
  });
  const ok = E.graduacao(t, Date.UTC(2026, 10, 20));
  assert.equal(ok.apto, true, ok.itens.filter((i) => !i.ok).map((i) => i.nome).join(', '));
  t.conta.historico[10].motivo = 'manual';
  assert.equal(E.graduacao(t, Date.UTC(2026, 10, 20)).apto, false, 'uma saída fora do plano já reprova a disciplina');
});

test('turno: com 90% de autonomia, ideia forte e sem conflito é executada na demo com stop e contexto do cérebro', () => {
  const e = T.novoEstado(plataformas); e.autonomia = '90';
  const ag = so(e, 'mt5', 21);
  ag.cfg = { ...ag.cfg, pontuacaoMin: 25, rrMin: 1.2, riscoPct: 0.5 };
  const ev = T.turnoAndar(e, 'mt5', ctxDe(new Map([['XAU/USD|M5', snap()]])));
  const ideia = e.ideias.mt5.at(-1);
  assert.ok(ideia, 'o comitê gerou uma ideia');
  assert.equal(ideia.status, 'executada', ideia.motivoFinal);
  assert.ok(ideia.debate && ideia.tese.some((x) => /Debate/.test(x)));
  assert.ok(ev.some((x) => x.tipo === 'entrada'));
  const pos = ag.conta.posicoes[0];
  assert.equal(pos.stop, 4095);
  assert.equal(pos.projecao.contexto, 'londres+ny|comprador|forte');
  // na mesma vela, ninguém decide de novo
  T.turnoAndar(e, 'mt5', ctxDe(new Map([['XAU/USD|M5', snap()]])));
  assert.equal(e.ideias.mt5.length, 1);
});

test('turno: dado simulado nunca vira operação nem aprendizado', () => {
  const e = T.novoEstado(plataformas);
  const ag = so(e, 'mt5', 21);
  T.turnoAndar(e, 'mt5', ctxDe(new Map([['XAU/USD|M5', snap({ status: { simulado: true, mercado: { aberto: true } } })]])));
  assert.equal(e.ideias.mt5.length, 0);
  assert.equal(ag.conta.posicoes.length, 0);
  assert.match(ag.ultimaDecisao.motivo, /simulados/);
});

test('turno: o baixista derruba a compra quando vence o debate com folga', () => {
  const e = T.novoEstado(plataformas);
  so(e, 'mt5', 21);
  const s = snap();
  s.analysis.confluencia.fatores = [{ peso: 5, texto: 'leve alta' }, { peso: -40, texto: 'Topo duplo' }, { peso: -20, texto: 'Divergência baixista' }];
  T.turnoAndar(e, 'mt5', ctxDe(new Map([['XAU/USD|M5', s]])));
  const ideia = e.ideias.mt5.at(-1);
  assert.equal(ideia.status, 'descartada');
  assert.match(ideia.motivoFinal, /baixista venceu/);
});

test('turno: fechamento no alvo dá descanso ao trader, registra lição e ensina o cérebro', () => {
  const e = T.novoEstado(plataformas);
  const ag = so(e, 'mt5', 21);
  const c1 = ctxDe(new Map([['XAU/USD|M5', snap()]]));
  T.turnoAndar(e, 'mt5', c1);
  assert.equal(ag.conta.posicoes.length, 1);
  const s2 = snap();
  s2.candles = [...s2.candles.slice(0, 2), vela(2, 4100, 4100.5, 4099.5, 4100), vela(3, 4100, 4112, 4099, 4111), vela(4, 4111, 4111, 4110, 4110.5)];
  const ev = T.turnoAndar(e, 'mt5', ctxDe(new Map([['XAU/USD|M5', s2]]), c1.now + 600e3));
  const f = ev.find((x) => x.tipo === 'fechada');
  assert.ok(f && f.resultado > 0);
  assert.equal(ag.conta.posicoes.length, 0);
  assert.ok(ag.humor.filaMin >= 10 || ag.humor.descansoAte > c1.now, 'ganhou descanso');
  assert.equal(ag.cerebro.ctx['londres+ny|comprador|forte'].n, 1);
  assert.match(ag.cerebro.licoes.at(-1).texto, /plano funcionou/);
  assert.equal(e.ideias.mt5.find((i) => i.status === 'fechada')?.resultado, f.resultado);
});

test('turno manual: a ideia espera o Head; a decisão que chega do site executa ou vira sombra', () => {
  const e = T.novoEstado(plataformas);
  e.autonomia = 'manual';
  const ag = so(e, 'mt5', 21);
  const snaps = new Map([['XAU/USD|M5', snap()]]);
  const ev = T.turnoAndar(e, 'mt5', ctxDe(snaps));
  const ideia = e.ideias.mt5.at(-1);
  assert.equal(ideia.status, 'pendente');
  assert.ok(ev.some((x) => x.tipo === 'ideia-head'));
  const out = T.aplicarDecisoesHead(e, 'mt5', [{ id: `mt5:${ideia.id}`, tipo: 'ideia', plat: 'mt5', ideia: ideia.id, ok: true, em: Date.now() }], ctxDe(snaps));
  assert.deepEqual(out, [ideia.id]);
  assert.equal(ideia.status, 'executada');
  assert.equal(ag.conta.posicoes.length, 1);
  // autonomia e sugestão também chegam pelo site
  e.sugestoes.mt5.push({ id: 'sabc123', agente: ag.id, campo: 'pontuacaoMin', valor: 50 });
  T.aplicarDecisoesHead(e, 'mt5', [{ id: 'cfg:autonomia:1', tipo: 'autonomia', valor: 'total', em: 1 }, { id: 'mt5:sabc123', tipo: 'sugestao', ideia: 'sabc123', ok: true, em: 2 }], ctxDe(snaps));
  assert.equal(e.autonomia, 'total');
  assert.equal(ag.cfg.pontuacaoMin, 50);
});

test('estado antigo ganha cérebro, humor e os pesquisadores altista e baixista; compactar limita o tamanho', () => {
  const e = { andares: { mt5: A.andarPadrao('mt5', 'USD') }, equipe: { mt5: E.equipePadrao('mt5').filter((m) => !['altista', 'baixista'].includes(m.funcao)) }, ideias: {}, sombras: {}, sugestoes: {} };
  T.prepararAndar(e, 'mt5', 'USD');
  assert.ok(e.equipe.mt5.some((m) => m.funcao === 'altista') && e.equipe.mt5.some((m) => m.funcao === 'baixista'));
  assert.ok(e.andares.mt5.every((a) => a.cerebro && a.humor));
  e.ideias.mt5 = Array.from({ length: 200 }, (_, i) => ({ id: `i${i}` }));
  T.compactar(e);
  assert.equal(e.ideias.mt5.length, 80);
});

test('recepção: desligar o escritório, um mercado ou um andar para as ideias novas, mas não abandona a posição aberta', () => {
  const e = T.novoEstado([...plataformas, { id: 'cripto', moeda: 'USD' }]);
  const ag = so(e, 'mt5', 21);
  const c1 = ctxDe(new Map([['XAU/USD|M5', snap()]]));
  T.turnoAndar(e, 'mt5', c1);
  assert.equal(ag.conta.posicoes.length, 1);
  T.aplicarDecisoesHead(e, 'mt5', [{ id: 'cfg:ligar:tudo', tipo: 'ligar', alvo: 'tudo', valor: false, em: 1 }], c1);
  assert.equal(e.desligado, true);
  // a posição aberta ainda fecha no alvo com o escritório desligado
  const s2 = snap();
  s2.candles = [...s2.candles.slice(0, 2), vela(2, 4100, 4100.5, 4099.5, 4100), vela(3, 4100, 4112, 4099, 4111), vela(4, 4111, 4111, 4110, 4110.5)];
  const ev = T.turnoAndar(e, 'mt5', ctxDe(new Map([['XAU/USD|M5', s2]]), c1.now + 600e3));
  assert.ok(ev.some((x) => x.tipo === 'fechada'));
  assert.equal(e.ideias.mt5.length, 1, 'nenhuma ideia nova');
  assert.match(ag.ultimaDecisao.motivo, /desligado na recepção/);
  // religa o prédio e desliga só o mercado
  T.aplicarDecisoesHead(e, 'mt5', [{ id: 'a', tipo: 'ligar', alvo: 'tudo', valor: true, em: 2 }, { id: 'b', tipo: 'ligar', alvo: 'mercado', plat: 'mt5', valor: false, em: 3 }], c1);
  assert.equal(e.desligado, false);
  assert.equal(e.mercadoOff.mt5, true);
  T.aplicarDecisoesHead(e, 'cripto', [{ id: 'b', tipo: 'ligar', alvo: 'mercado', plat: 'mt5', valor: false, em: 3 }], c1);
  assert.ok(!e.mercadoOff.cripto, 'desligar um mercado não mexe nos outros');
  // andar de research desligado: sem ideia, e o motivo diz que foi a recepção
  T.aplicarDecisoesHead(e, 'mt5', [{ id: 'c', tipo: 'ligar', alvo: 'mercado', plat: 'mt5', valor: true, em: 4 }, { id: 'd', tipo: 'ligar', alvo: 'area', area: 'research', valor: false, em: 5 }], c1);
  assert.ok(e.equipe.mt5.filter((m) => m.area === 'research').every((m) => m.ligado === false));
  Object.assign(ag.humor, { descansoAte: 0, filaMin: 0 }); // o descanso que ele ganhou no alvo já acabou
  const s3 = snap();
  s3.candles = [...s2.candles, vela(5, 4110, 4111, 4109, 4110), vela(6, 4110, 4111, 4109, 4110)];
  T.turnoAndar(e, 'mt5', ctxDe(new Map([['XAU/USD|M5', s3]]), c1.now + 1200e3));
  assert.match(ag.ultimaDecisao.motivo, /research está desligado/);
});

test('edifício: cada função mora num andar; quem descansa ou foi desligado desce para o lounge', async () => {
  const { PISOS, pisoDo } = await import('../public/js/escritorio/predio.js');
  assert.deepEqual(PISOS.map((p) => p.id), ['cobertura', 'operacoes', 'research', 'risco', 'lounge', 'recepcao']);
  assert.equal(pisoDo({ status: 'operando', bancada: 'diretoria' }), 'cobertura');
  assert.equal(pisoDo({ status: 'operando', bancada: 'scalpers' }), 'operacoes');
  assert.equal(pisoDo({ status: 'operando', bancada: 'debate' }), 'research');
  assert.equal(pisoDo({ status: 'operando', bancada: 'risco' }), 'risco');
  assert.equal(pisoDo({ status: 'descanso', bancada: 'risco' }), 'lounge');
});

test('repórter e economista: notícia forte contra a operação sobe para o Head; evento do calendário perto bloqueia', () => {
  const now = (t0 + 900) * 1000;
  const noticias = { 'XAU/USD': [
    { titulo: 'Exemplo', impacto: 95, direcao: 'baixa', t: now - 60e3, exemplo: true },
    { titulo: 'Fed sinaliza juros altos por mais tempo', impacto: 85, direcao: 'baixa', t: now - 20 * 60e3 },
    { titulo: 'Notícia velha', impacto: 90, direcao: 'baixa', t: now - 9 * 3600e3 },
  ] };
  assert.deepEqual(E.lerNoticias(noticias['XAU/USD'], { now }).map((n) => n.titulo), ['Fed sinaliza juros altos por mais tempo'], 'sem exemplo e sem notícia velha');
  const e = T.novoEstado(plataformas); e.autonomia = '90';
  so(e, 'mt5', 21);
  const ev = T.turnoAndar(e, 'mt5', { ...ctxDe(new Map([['XAU/USD|M5', snap()]]), now), noticias });
  assert.ok(ev.some((x) => x.tipo === 'noticia'));
  const ideia = e.ideias.mt5.at(-1);
  assert.equal(ideia.noticiaContra, true);
  assert.equal(ideia.status, 'pendente', 'com 90% de autonomia, notícia forte contra sobe para o Head');
  assert.ok(ideia.tese.some((x) => /Notícias:.*CONTRA/.test(x)));
  assert.ok(e.equipe.mt5.find((m) => m.funcao === 'noticias').log.some((l) => /impacto 85/.test(l.texto)));
  // calendário: CPI em 20 min bloqueia a entrada
  const e2 = T.novoEstado(plataformas);
  so(e2, 'mt5', 21);
  const calendario = { 'XAU/USD': [{ t: now + 20 * 60e3, titulo: 'CPI m/m', pais: 'USD', impacto: 'alto' }] };
  T.turnoAndar(e2, 'mt5', { ...ctxDe(new Map([['XAU/USD|M5', snap()]]), now), calendario });
  const i2 = e2.ideias.mt5.at(-1);
  assert.equal(i2.status, 'bloqueada');
  assert.match(i2.motivoFinal, /Calendário: CPI/);
  assert.ok(e2.equipe.mt5.find((m) => m.funcao === 'macro').log.some((l) => /CPI m\/m/.test(l.texto)));
});

test('teste demo guiado pelos bots: por padrão eles decidem, e cada operação guarda o porquê até depois de fechada', () => {
  const e = T.novoEstado(plataformas);
  assert.equal(e.autonomia, 'total');
  const ag = so(e, 'mt5', 21);
  ag.cfg = { ...ag.cfg, pontuacaoMin: 25, rrMin: 1.2, riscoPct: 0.5 };
  T.turnoAndar(e, 'mt5', ctxDe(new Map([['XAU/USD|M5', snap()]])));
  const pos = ag.conta.posicoes[0];
  const p = pos.projecao.porque;
  assert.ok(p.tese.some((x) => /^Técnico:/.test(x)) && !p.tese.some((x) => /^Debate:/.test(x)), 'o debate fica no campo dele');
  assert.ok(p.pareceres.some((x) => /^Risco/.test(x)) && p.altista.conviccao + p.baixista.conviccao > 0);
  e.ideias.mt5.length = 0; // a lista do comitê é cortada; o porquê não pode sumir junto
  assert.deepEqual(JSON.parse(JSON.stringify(ag.conta)).posicoes[0].projecao.porque, JSON.parse(JSON.stringify(p)));
});

test('porquê: só as 30 operações mais recentes levam o texto completo, para o estado do turno não crescer sem parar', () => {
  const conta = { historico: Array.from({ length: 45 }, (_, i) => ({ id: i, projecao: { cenario: 'x', porque: { tese: ['t'] } } })) };
  E.enxugarPorques(conta);
  assert.equal(conta.historico.filter((h) => h.projecao.porque).length, 30);
  assert.ok(conta.historico[44].projecao.porque && !conta.historico[14].projecao.porque && conta.historico[0].projecao.cenario);
});

test('escritório salvo com nome de função recebe nome de gente; nome escolhido por você não muda', () => {
  const e = T.novoEstado(plataformas);
  const [a, b] = e.andares.mt5;
  a.nome = 'Scalper Ouro';
  b.nome = 'Meu trader';
  T.prepararAndar(e, 'mt5', 'USD');
  assert.equal(a.nome, 'Vitor');
  assert.equal(b.nome, 'Meu trader');
});
