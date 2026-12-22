// Lógica do front sem DOM: layout do Painel, rotas e montagem dos carrosséis.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BLOCK_IDS, DEFAULT_LAYOUT, PRESETS, normalizeLayout, moveBlock, toggleBlock, setWidth, applyPreset, presetMatching, loadLayout, saveLayout, parseRoute, VIEWS, fillToMinimum, carouselItems } from '../public/js/comum/prefs.js';

test('os 8 blocos pedidos existem', () => {
  assert.deepEqual([...BLOCK_IDS].sort(), ['calculadora', 'carrosseis', 'chat', 'conta', 'grafico', 'leitura', 'sessoes', 'termometro']);
});

test('layout salvo corrompido ou antigo vira um layout válido', () => {
  for (const raw of [null, 'x', 42, { order: 'nada' }, { order: ['grafico', 'grafico', 'inexistente'], visible: { chat: 'sim' }, width: { grafico: 'gigante' } }]) {
    const l = normalizeLayout(raw);
    assert.deepEqual([...l.order].sort(), [...BLOCK_IDS].sort());
    for (const id of BLOCK_IDS) {
      assert.equal(typeof l.visible[id], 'boolean');
      assert.ok(['normal', 'larga'].includes(l.width[id]));
    }
  }
  assert.equal(normalizeLayout({ order: ['chat'] }).order[0], 'chat'); // ordem do usuário é mantida, blocos novos vão para o fim
});

test('subir, descer, ocultar e mudar largura', () => {
  let l = normalizeLayout(DEFAULT_LAYOUT);
  const first = l.order[0];
  assert.deepEqual(moveBlock(l, first, 'up').order, l.order); // primeiro não sobe
  l = moveBlock(l, l.order[1], 'up');
  assert.equal(l.order[1], first);
  l = toggleBlock(l, 'chat', false);
  assert.equal(l.visible.chat, false);
  l = setWidth(l, 'chat', 'larga');
  assert.equal(l.width.chat, 'larga');
  assert.equal(setWidth(l, 'chat', 'enorme').width.chat, 'larga');
});

test('predefinições Completo, Foco no gráfico, Notícias e Mínimo', () => {
  assert.deepEqual(Object.keys(PRESETS), ['completo', 'grafico', 'noticias', 'minimo']);
  const min = applyPreset('minimo');
  assert.deepEqual(min.order.filter((id) => min.visible[id]), ['grafico', 'leitura']);
  assert.equal(presetMatching(min), 'minimo');
  assert.equal(presetMatching(toggleBlock(min, 'chat', true)), null);
  assert.deepEqual(applyPreset('nao-existe'), normalizeLayout(DEFAULT_LAYOUT)); // restaurar padrão
});

test('salva e carrega do localStorage', () => {
  const mem = new Map();
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)) };
  saveLayout(storage, applyPreset('noticias'));
  assert.equal(presetMatching(loadLayout(storage)), 'noticias');
  mem.set('npt-layout', '{quebrado');
  assert.deepEqual(loadLayout(storage), normalizeLayout(DEFAULT_LAYOUT));
});

test('rotas por hash', () => {
  assert.deepEqual(VIEWS, ['mesa', 'painel', 'mercado', 'noticias', 'projecoes', 'conta', 'bot', 'cerebro', 'diario', 'relatorio', 'personalizar']);
  assert.equal(parseRoute('#/noticias'), 'noticias');
  assert.equal(parseRoute('#mercado'), 'mercado');
  assert.equal(parseRoute('#/bot?x=1'), 'bot');
  assert.equal(parseRoute(''), 'mesa');
  assert.equal(parseRoute('#/<script>'), 'mesa');
});

test('carrossel: completa a lista e separa recentes de contexto sem repetir', () => {
  assert.equal(fillToMinimum([1, 2], 6).length, 6);
  assert.deepEqual(fillToMinimum([], 6), []);
  const it = (titulo, t, impacto) => ({ titulo, t, impacto });
  const h = { aovivo: { itens: [it('A', 3, 10)] }, '7d': { itens: [it('A', 3, 10), it('B', 5, 20)] }, '1m': { itens: [it('B', 5, 20), it('C', 1, 90)] }, '6m': { itens: [it('D', 2, 50)] }, '1a': { itens: [] } };
  const top = carouselItems(h, ['aovivo', '7d']);
  assert.deepEqual(top.map((x) => x.titulo), ['B', 'A']); // mais recente primeiro, sem repetir
  const bottom = carouselItems(h, ['1m', '6m', '1a'], { exclude: new Set(top.map((x) => x.titulo.toLowerCase())), sort: 'impacto' });
  assert.deepEqual(bottom.map((x) => x.titulo), ['C', 'D']); // maior impacto primeiro, sem o que já está em cima
});
