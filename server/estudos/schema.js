// Esquema versionado da biblioteca de estudos (fontes e regras) e validação.
// As regras precisam ser escritas com palavras próprias: a descrição é curta (até 280 caracteres) e não
// pode conter trechos longos copiados de livro ou vídeo.

export const VERSAO = 1;
export const TIPOS_FONTE = ['youtube', 'livro', 'artigo', 'trader'];
export const PAISES = ['BR', 'UK', 'US', 'outro'];
export const STATUS_FONTE = ['estudando', 'estudada', 'descartada'];
export const CATEGORIAS = [
  'estrutura',
  'suporte e resistência',
  'vela',
  'rompimento',
  'falso rompimento',
  'gestão de risco',
  'sessão e horário',
  'volume',
  'psicologia',
  'notícia',
];
export const STATUS_REGRA = ['em teste', 'ativa', 'descartada'];

// Campos que o motor sabe avaliar (ver server/engine/regras.js)
export const CAMPOS = {
  estrutura: { tipo: 'texto', valores: ['alta', 'baixa', 'lateral', 'indefinida'] },
  vies: { tipo: 'texto', valores: ['comprador', 'vendedor', 'neutro'] },
  em_zona: { tipo: 'texto', valores: ['suporte', 'resistencia', 'nenhuma'] },
  zona_toques: { tipo: 'numero' },
  zona_inversao: { tipo: 'booleano' },
  rompimento: {
    tipo: 'texto',
    valores: ['rompimento_alta', 'rompimento_baixa', 'falso_rompimento_alta', 'falso_rompimento_baixa', 'nenhum'],
  },
  evento_estrutura: { tipo: 'texto', valores: ['BOS_alta', 'BOS_baixa', 'CHoCH_alta', 'CHoCH_baixa', 'nenhum'] },
  padrao_vies: { tipo: 'texto', valores: ['alta', 'baixa', 'neutro', 'nenhum'] },
  padrao: { tipo: 'lista' },
  rsi: { tipo: 'numero' },
  divergencia: { tipo: 'texto', valores: ['alta', 'baixa', 'nenhuma'] },
  preco_vs_ema20: { tipo: 'texto', valores: ['acima', 'abaixo'] },
  ema20_vs_ema50: { tipo: 'texto', valores: ['acima', 'abaixo'] },
  sessao: { tipo: 'lista' }, // sessões abertas agora: asia, londres, novayork, b3futuros, b3acoes
  minutos_desde_abertura: { tipo: 'numero' }, // da sessão aberta mais recente
  mercado_aberto: { tipo: 'booleano' },
  volume_relativo: { tipo: 'numero' }, // volume da última vela / média de 20
  rr_cenario: { tipo: 'numero' }, // risco:retorno do cenário favorecido
  amplitude_atr: { tipo: 'numero' }, // tamanho da última vela em ATRs
};
export const OPERADORES = { igual: 1, diferente: 1, maior: 1, menor: 1, maior_igual: 1, menor_igual: 1, em: 1, contem: 1 };

const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
const isId = (x) => typeof x === 'string' && /^[a-z0-9][a-z0-9_-]{1,59}$/.test(x);
const isDate = (x) => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) && !Number.isNaN(Date.parse(x));

export function validateFonte(f) {
  const e = [];
  if (!isObj(f)) return ['fonte não é um objeto'];
  if (!isId(f.id)) e.push('id inválido (use letras minúsculas, números, - ou _)');
  if (!TIPOS_FONTE.includes(f.tipo)) e.push(`tipo deve ser ${TIPOS_FONTE.join(', ')}`);
  if (typeof f.autor !== 'string' || !f.autor.trim() || f.autor.length > 120) e.push('autor obrigatório (até 120 caracteres)');
  if (typeof f.titulo !== 'string' || !f.titulo.trim() || f.titulo.length > 200) e.push('título obrigatório (até 200 caracteres)');
  if (!PAISES.includes(f.pais)) e.push(`país deve ser ${PAISES.join(', ')}`);
  if (typeof f.idioma !== 'string' || !/^[a-z]{2}(-[A-Z]{2})?$/.test(f.idioma)) e.push('idioma no formato pt, en ou pt-BR');
  if (f.url != null && f.url !== '' && !/^https:\/\/\S+$/.test(f.url)) e.push('url precisa ser https');
  if (!isDate(f.data_estudo)) e.push('data_estudo no formato AAAA-MM-DD');
  if (!STATUS_FONTE.includes(f.status)) e.push(`status deve ser ${STATUS_FONTE.join(', ')}`);
  if (f.notas != null && (typeof f.notas !== 'string' || f.notas.length > 1000)) e.push('notas até 1000 caracteres');
  return e;
}

function validateCondicao(c, e) {
  if (!isObj(c) || !Array.isArray(c.todos) || !c.todos.length || c.todos.length > 8)
    return e.push('condição precisa de "todos": [1 a 8 critérios]');
  for (const [i, p] of c.todos.entries()) {
    const def = CAMPOS[p?.campo];
    if (!def) {
      e.push(`critério ${i + 1}: campo "${p?.campo}" não existe (válidos: ${Object.keys(CAMPOS).join(', ')})`);
      continue;
    }
    if (!OPERADORES[p.op]) e.push(`critério ${i + 1}: operador "${p.op}" inválido`);
    if (
      def.tipo === 'numero' &&
      ['maior', 'menor', 'maior_igual', 'menor_igual', 'igual', 'diferente'].includes(p.op) &&
      typeof p.valor !== 'number'
    )
      e.push(`critério ${i + 1}: valor numérico esperado`);
    if (def.tipo === 'booleano' && typeof p.valor !== 'boolean') e.push(`critério ${i + 1}: valor true ou false esperado`);
    if (def.tipo === 'texto' && p.op === 'em' && !(Array.isArray(p.valor) && p.valor.every((v) => def.valores.includes(v))))
      e.push(`critério ${i + 1}: lista com valores de ${def.valores.join(', ')}`);
    if (def.tipo === 'texto' && ['igual', 'diferente'].includes(p.op) && !def.valores.includes(p.valor))
      e.push(`critério ${i + 1}: valor deve ser ${def.valores.join(', ')}`);
  }
}

export function validateRegra(r, fontesIds) {
  const e = [];
  if (!isObj(r)) return ['regra não é um objeto'];
  if (!isId(r.id)) e.push('id inválido');
  if (!isId(r.fonte_id)) e.push('fonte_id inválido');
  else if (fontesIds && !fontesIds.has(r.fonte_id)) e.push(`fonte_id "${r.fonte_id}" não existe nas fontes`);
  if (r.minuto != null && !/^\d{1,3}:\d{2}(:\d{2})?$/.test(r.minuto)) e.push('minuto no formato mm:ss ou hh:mm:ss');
  if (r.pagina != null && !(Number.isInteger(r.pagina) && r.pagina > 0)) e.push('página precisa ser número inteiro');
  if (!CATEGORIAS.includes(r.categoria)) e.push(`categoria deve ser: ${CATEGORIAS.join(', ')}`);
  if (typeof r.descricao !== 'string' || r.descricao.trim().length < 10) e.push('descrição obrigatória (pelo menos 10 caracteres)');
  else if (r.descricao.length > 280) e.push('descrição longa demais (até 280 caracteres, com palavras próprias, sem copiar trechos)');
  validateCondicao(r.condicao, e);
  const ef = r.efeito;
  if (!isObj(ef) || !['confluencia', 'filtro'].includes(ef.tipo)) e.push('efeito.tipo deve ser confluencia ou filtro');
  else if (ef.tipo === 'confluencia' && !['alta', 'baixa'].includes(ef.direcao)) e.push('efeito.direcao deve ser alta ou baixa');
  else if (ef.tipo === 'filtro' && !['compra', 'venda', 'todos'].includes(ef.bloqueia))
    e.push('efeito.bloqueia deve ser compra, venda ou todos');
  if (!STATUS_REGRA.includes(r.status)) e.push(`status deve ser ${STATUS_REGRA.join(', ')}`);
  if (!(Number.isInteger(r.peso) && r.peso >= 1 && r.peso <= 30)) e.push('peso inteiro de 1 a 30');
  return e;
}

// Valida a biblioteca inteira. Devolve { ok, erros: [{ item, erros }] }.
export function validateBiblioteca({ fontes, regras }) {
  const erros = [];
  if (!Array.isArray(fontes)) erros.push({ item: 'fontes', erros: ['fontes precisa ser uma lista'] });
  if (!Array.isArray(regras)) erros.push({ item: 'regras', erros: ['regras precisa ser uma lista'] });
  if (erros.length) return { ok: false, erros };
  const ids = new Set();
  for (const f of fontes) {
    const e = validateFonte(f);
    if (ids.has(f?.id)) e.push('id repetido');
    ids.add(f?.id);
    if (e.length) erros.push({ item: `fonte ${f?.id ?? '?'}`, erros: e });
  }
  const rids = new Set();
  for (const r of regras) {
    const e = validateRegra(r, ids);
    if (rids.has(r?.id)) e.push('id repetido');
    rids.add(r?.id);
    if (e.length) erros.push({ item: `regra ${r?.id ?? '?'}`, erros: e });
  }
  return { ok: !erros.length, erros };
}

// Junta um pacote importado à biblioteca atual (mesmo id substitui). Devolve a prévia.
export function mergeBiblioteca(atual, pacote) {
  const fontes = new Map(atual.fontes.map((f) => [f.id, f]));
  const regras = new Map(atual.regras.map((r) => [r.id, r]));
  const previa = { fontes: { novas: [], atualizadas: [] }, regras: { novas: [], atualizadas: [] } };
  for (const f of pacote.fontes || []) {
    (fontes.has(f.id) ? previa.fontes.atualizadas : previa.fontes.novas).push(f.id);
    fontes.set(f.id, f);
  }
  for (const r of pacote.regras || []) {
    (regras.has(r.id) ? previa.regras.atualizadas : previa.regras.novas).push(r.id);
    // regra importada nunca entra ativa: precisa de amostra e da aprovação do admin
    regras.set(r.id, {
      ...r,
      status: r.status === 'descartada' ? 'descartada' : regras.get(r.id)?.status === 'ativa' ? 'ativa' : 'em teste',
    });
  }
  return { biblioteca: { fontes: [...fontes.values()], regras: [...regras.values()] }, previa };
}
