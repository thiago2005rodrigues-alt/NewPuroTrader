// Fase 7: Mesa de operação (boleta, semáforo do bot, seguir ou contrariar o bot, paleta e Estudos ligados à Mesa)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAccount, openPosition, placeOrder, moverNiveis, moverOrdem } from '../public/js/conta/demo.js';
import { semaforo, contextoBot, proximosEventos, SEGUIU_TXT, explicar } from '../public/js/comum/explica.js';
import { filtrarComandos, normalizar } from '../public/js/site/paleta.js';
import { createBrain, record, stats } from '../public/js/conta/cerebro.js';
import { setStore } from '../server/store/index.js';
import { jsonStore } from '../server/store/json.js';
import { recordEvents, loadStats } from '../server/estudos/biblioteca.js';

const contrato = { unidade: 'lote', lote: '100 oz', loteMin: 0.01, passo: 0.01, valorPorPontoPorLote: 100 };

test('mover stop e alvo de posição aberta (arrastar no gráfico) com validação', () => {
  const acc = createAccount({ moeda: 'USD' });
  const p = openPosition(acc, { symbol: 'XAU/USD', lado: 'compra', lotes: 0.1, preco: 100, stop: 99, alvo: 103, t: 1, contrato });
  moverNiveis(acc, p.id, { stop: 99.5 });
  assert.equal(acc.posicoes[0].stop, 99.5);
  moverNiveis(acc, p.id, { alvo: 105 });
  assert.equal(acc.posicoes[0].alvo, 105);
  assert.throws(() => moverNiveis(acc, p.id, { alvo: 98 }), /alvo precisa ficar acima/);
  assert.throws(() => moverNiveis(acc, p.id, { stop: 106 }), /outro lado do alvo/);
  assert.throws(() => moverNiveis(acc, 'x', { stop: 1 }), /não encontrada/);
  // stop acima da entrada vale (stop móvel no lucro)
  moverNiveis(acc, p.id, { stop: 101 });
  assert.equal(acc.posicoes[0].stop, 101);
});

test('mover ordem pendente (preço, stop, alvo)', () => {
  const acc = createAccount({ moeda: 'USD' });
  const o = placeOrder(acc, { symbol: 'XAU/USD', lado: 'venda', tipo: 'limite', preco: 110, lotes: 0.1, stop: 112, alvo: 105, t: 1, contrato });
  moverOrdem(acc, o.id, { preco: 111 });
  assert.equal(acc.ordens[0].preco, 111);
  assert.throws(() => moverOrdem(acc, o.id, { stop: 109 }), /stop fica acima/);
});

const analise = (extra = {}) => ({
  pronto: true, preco: 100, atr: 1,
  confluencia: { score: 40, vies: 'comprador', fatores: [] },
  cenarios: [{ lado: 'compra', titulo: 'Compra no reteste do suporte', favorecido: true, entrada: 99.8, stop: 99, alvo: 102, rr: 2.75, tipo: 'reteste' }, { lado: 'aguardar', favorecido: false }],
  ...extra,
});

test('semáforo "Operar agora": sim, esperar ou não operar com o motivo', () => {
  assert.equal(semaforo({ analise: analise(), mercado: { aberto: true } }).estado, 'sim');
  assert.equal(semaforo({ analise: analise(), simulado: true }).estado, 'nao');
  assert.equal(semaforo({ analise: analise(), mercado: { aberto: false } }).estado, 'nao');
  const ev = semaforo({ analise: analise(), eventos: [{ curto: 'dados dos EUA', emMin: 20 }] });
  assert.equal(ev.estado, 'esperar');
  assert.match(ev.motivo, /Dados dos EUA em 20 min/);
  assert.match(semaforo({ analise: analise({ confluencia: { score: 10, vies: 'neutro', fatores: [] }, cenarios: [{ lado: 'aguardar', favorecido: true }] }) }).motivo, /Sem cenário favorecido/);
  assert.match(semaforo({ analise: analise({ confluencia: { score: 15, vies: 'comprador', fatores: [] } }) }).motivo, /Força do sinal fraca/);
  assert.match(semaforo({ analise: analise({ cenarios: [{ lado: 'compra', favorecido: true, entrada: 99.8, stop: 99, alvo: 100.5, rr: 0.9, titulo: 'x' }] }) }).motivo, /Alvo de só/);
  assert.match(semaforo({ analise: analise({ preco: 103 }) }).motivo, /Esperar o preço chegar/);
  assert.equal(semaforo({ analise: analise({ cenarios: [{ lado: 'compra', favorecido: true, bloqueado: { texto: 'Bloqueado pela regra X' } }] }) }).estado, 'nao');
  assert.equal(semaforo({ analise: { pronto: false } }).estado, 'esperar');
});

test('contexto do bot na ordem: seguiu, contrariou ou bot sem sinal', () => {
  assert.equal(contextoBot(analise(), 'compra').seguiu, 'seguiu');
  assert.equal(contextoBot(analise(), 'venda').seguiu, 'contrariou');
  const c = contextoBot(analise(), 'compra', { parecer: 'Boa' });
  assert.deepEqual([c.vies, c.forca, c.cenario, c.ladoBot, c.parecer], ['comprador', 'Moderada', 'Compra no reteste do suporte', 'compra', 'Boa']);
  assert.equal(contextoBot(analise({ cenarios: [{ lado: 'aguardar', favorecido: true }] }), 'venda').seguiu, 'sem sinal');
  assert.equal(SEGUIU_TXT.contrariou, 'Contrariou o bot');
  assert.ok(explicar('painelbot', { semaforo: { texto: 'Esperar', motivo: 'x' } }).resumo.includes('esperar'));
  assert.ok(explicar('boleta', {}).uso.length > 20);
  assert.ok(explicar('mesa', {}).resumo.length > 5);
});

test('próximos eventos com nome curto para o semáforo', () => {
  const ev = proximosEventos(new Date('2026-03-04T12:00:00Z'), { horas: 3 });
  assert.equal(ev[0].curto, 'dados dos EUA');
});

test('cérebro separa "quando seguiu o bot" e "quando contrariou"', () => {
  const b = createBrain();
  const ctx = { symbol: 'X', tf: 'M5', sessao: 's', vies: 'comprador', estrutura: 'alta', padroes: [], regras: [] };
  record(b, { contexto: { ...ctx, seguiuBot: 'seguiu' }, resultado: 'acerto', r: 2, origem: 'demo', t: 1 });
  record(b, { contexto: { ...ctx, seguiuBot: 'contrariou' }, resultado: 'erro', r: -1, origem: 'demo', t: 2 });
  record(b, { contexto: { ...ctx, seguiuBot: 'seguiu' }, resultado: 'erro', r: -1, origem: 'demo', t: 3 });
  const g = stats(b).porContexto.filter((x) => x.dim === 'seguiuBot');
  assert.deepEqual(g.map((x) => [x.valor, x.acertos, x.erros]).sort(), [['quando contrariou o bot', 0, 1], ['quando seguiu o bot', 1, 1]]);
});

test('paleta de comandos: busca sem acento, prioriza o começo do título', () => {
  const cmds = [{ titulo: 'Ir para Notícias', grupo: 'Tela' }, { titulo: 'Trocar para PETR4', grupo: 'B3', palavras: 'petrobras' }, { titulo: 'Comprar (boleta da Mesa)', grupo: 'Operar', palavras: 'buy' }, { titulo: 'Ir para Mesa de operação', grupo: 'Tela' }];
  assert.equal(normalizar('Notícias'), 'noticias');
  assert.deepEqual(filtrarComandos(cmds, 'noticias').map((c) => c.titulo), ['Ir para Notícias']);
  assert.deepEqual(filtrarComandos(cmds, 'petrobras').map((c) => c.titulo), ['Trocar para PETR4']);
  assert.equal(filtrarComandos(cmds, 'comp')[0].titulo, 'Comprar (boleta da Mesa)');
  assert.deepEqual(filtrarComandos(cmds, 'ir mesa').map((c) => c.titulo), ['Ir para Mesa de operação']);
  assert.equal(filtrarComandos(cmds, '').length, 4);
  assert.equal(filtrarComandos(cmds, 'zzz').length, 0);
});

test('Estudos guardam as operações da Mesa por regra (vela exata) e o seguiu/contrariou', async () => {
  setStore(jsonStore(join(tmpdir(), `npt-mesa-${process.pid}.json`)));
  await recordEvents([
    { tipo: 'desfecho', regras: ['r1'], resultado: 'acerto', origem: 'demo', simbolo: 'XAU/USD', tf: 'M5', t: 2000, tVela: 1700000000, plataforma: 'mt5', seguiuBot: 'seguiu', lado: 'compra', r: 2 },
    { tipo: 'desfecho', regras: ['r1'], resultado: 'erro', origem: 'demo', simbolo: 'PETR4', tf: 'H1', t: 3000, tVela: 1700003600, plataforma: 'b3', seguiuBot: 'contrariou', lado: 'venda', r: -1 },
    { tipo: 'desfecho', regras: ['r1'], resultado: 'erro', origem: 'rastreado', simbolo: 'XAU/USD', tf: 'M5', t: 4000 },
  ], 'u1');
  const s = (await loadStats()).regras.r1;
  assert.equal(s.operacoes.length, 2, 'só as operações do usuário (demo/Mesa), não as rastreadas');
  assert.deepEqual(s.operacoes[0], { simbolo: 'PETR4', plataforma: 'b3', tf: 'H1', t: 1700003600, resultado: 'erro', lado: 'venda', seguiuBot: 'contrariou', r: -1 });
  assert.deepEqual(s.porBot, { seguiu: { acertos: 1, erros: 0 }, contrariou: { acertos: 0, erros: 1 } });
});
