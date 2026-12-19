// Preferências do usuário (sem DOM: roda no navegador e nos testes do Node).
// Layout do Painel: quais blocos aparecem, em que ordem e com que largura.

export const BLOCKS = [
  { id: 'sessoes', nome: 'Sessões de mercado', descricao: 'Relógio com Ásia, Londres, Nova York ou B3 no horário de Brasília.' },
  { id: 'grafico', nome: 'Gráfico', descricao: 'Velas ao vivo, zonas, médias e RSI.' },
  { id: 'leitura', nome: 'Leitura e cenários', descricao: 'Estrutura, indicadores e cenários com entrada, stop e alvo.' },
  { id: 'chat', nome: 'Chat ao vivo', descricao: 'Narração das mudanças e perguntas para a IA.' },
  { id: 'carrosseis', nome: 'Carrosséis de notícias', descricao: 'Notícias recentes e de contexto passando em loop.' },
  { id: 'termometro', nome: 'Termômetro', descricao: 'Para que lado o noticiário pressiona o ativo.' },
  { id: 'calculadora', nome: 'Calculadora de lote', descricao: 'Tamanho da posição pelo risco por operação.' },
  { id: 'conta', nome: 'Resumo da conta demo', descricao: 'Saldo e resultado da conta simulada.' },
];
export const BLOCK_IDS = BLOCKS.map((b) => b.id);
export const WIDTHS = ['normal', 'larga'];

const all = (v) => Object.fromEntries(BLOCK_IDS.map((id) => [id, v]));

export const DEFAULT_LAYOUT = Object.freeze({
  order: ['sessoes', 'grafico', 'leitura', 'chat', 'carrosseis', 'termometro', 'calculadora', 'conta'],
  visible: all(true),
  width: { ...all('normal'), sessoes: 'larga', grafico: 'larga', carrosseis: 'larga' },
});

export const PRESETS = {
  completo: { nome: 'Completo', layout: DEFAULT_LAYOUT },
  grafico: {
    nome: 'Foco no gráfico',
    layout: {
      order: ['grafico', 'leitura', 'chat', 'sessoes', 'carrosseis', 'termometro', 'calculadora', 'conta'],
      visible: { ...all(false), grafico: true, leitura: true, chat: true, sessoes: true },
      width: { ...all('normal'), grafico: 'larga', sessoes: 'larga' },
    },
  },
  noticias: {
    nome: 'Notícias',
    layout: {
      order: ['carrosseis', 'termometro', 'chat', 'grafico', 'sessoes', 'leitura', 'calculadora', 'conta'],
      visible: { ...all(false), carrosseis: true, termometro: true, chat: true, grafico: true },
      width: { ...all('normal'), carrosseis: 'larga', grafico: 'larga' },
    },
  },
  minimo: {
    nome: 'Mínimo',
    layout: {
      order: ['grafico', 'leitura', 'sessoes', 'chat', 'carrosseis', 'termometro', 'calculadora', 'conta'],
      visible: { ...all(false), grafico: true, leitura: true },
      width: { ...all('normal'), grafico: 'larga', leitura: 'larga' },
    },
  },
};

const clone = (l) => ({ order: [...l.order], visible: { ...l.visible }, width: { ...l.width } });

// Aceita qualquer coisa vinda do localStorage e devolve um layout válido.
export function normalizeLayout(raw) {
  const base = clone(DEFAULT_LAYOUT);
  if (!raw || typeof raw !== 'object') return base;
  const order = Array.isArray(raw.order) ? raw.order.filter((id, i, a) => BLOCK_IDS.includes(id) && a.indexOf(id) === i) : [];
  for (const id of base.order) if (!order.includes(id)) order.push(id); // blocos novos entram no fim
  const visible = {};
  const width = {};
  for (const id of BLOCK_IDS) {
    visible[id] = typeof raw.visible?.[id] === 'boolean' ? raw.visible[id] : base.visible[id];
    width[id] = WIDTHS.includes(raw.width?.[id]) ? raw.width[id] : base.width[id];
  }
  return { order, visible, width };
}

export function moveBlock(layout, id, dir) {
  const l = clone(layout);
  const i = l.order.indexOf(id);
  const j = i + (dir === 'up' ? -1 : 1);
  if (i < 0 || j < 0 || j >= l.order.length) return l;
  [l.order[i], l.order[j]] = [l.order[j], l.order[i]];
  return l;
}

export function toggleBlock(layout, id, on) {
  const l = clone(layout);
  if (BLOCK_IDS.includes(id)) l.visible[id] = Boolean(on);
  return l;
}

export function setWidth(layout, id, w) {
  const l = clone(layout);
  if (BLOCK_IDS.includes(id) && WIDTHS.includes(w)) l.width[id] = w;
  return l;
}

export function applyPreset(name) {
  const p = PRESETS[name];
  return p ? normalizeLayout(clone(p.layout)) : clone(DEFAULT_LAYOUT);
}

export function presetMatching(layout) {
  const same = (a, b) => JSON.stringify(normalizeLayout(a)) === JSON.stringify(normalizeLayout(b));
  return Object.keys(PRESETS).find((k) => same(layout, PRESETS[k].layout)) || null;
}

const KEY = 'npt-layout';
export function loadLayout(storage) {
  try {
    return normalizeLayout(JSON.parse(storage.getItem(KEY) || 'null'));
  } catch {
    return clone(DEFAULT_LAYOUT);
  }
}
export function saveLayout(storage, layout) {
  storage.setItem(KEY, JSON.stringify(normalizeLayout(layout)));
}

// ---------- Telas e rotas por hash ----------
export const VIEWS = ['painel', 'mercado', 'noticias', 'projecoes', 'conta', 'bot', 'cerebro', 'personalizar'];
export function parseRoute(hash) {
  const id = String(hash || '').replace(/^#\/?/, '').split(/[/?]/)[0];
  return VIEWS.includes(id) ? id : 'painel';
}

// ---------- Carrossel ----------
// Repete a lista até ter pelo menos `min` cartões, para o trilho não abrir buraco em telas largas.
export function fillToMinimum(items, min = 6) {
  if (!items.length) return [];
  const out = [...items];
  while (out.length < min) out.push(...items);
  return out;
}

// Junta horizontes, remove títulos repetidos e ordena.
export function carouselItems(horizontes, keys, { exclude = new Set(), sort = 'recentes' } = {}) {
  const seen = new Set(exclude);
  const out = [];
  for (const k of keys) {
    for (const n of horizontes[k]?.itens || []) {
      const key = String(n.titulo || '').toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push({ ...n, horizonte: k });
    }
  }
  return out.sort(sort === 'recentes' ? (a, b) => b.t - a.t : (a, b) => b.impacto - a.impacto || b.t - a.t);
}
