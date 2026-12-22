// Configuração do admin: valores padrão, validação e versão pública (sem segredos).
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT } from '../config.js';
import { PLATFORMS } from '../platforms.js';
import { getStore } from '../store/index.js';

export const BLOCK_IDS = ['sessoes', 'grafico', 'leitura', 'chat', 'carrosseis', 'termometro', 'calculadora', 'conta'];
export const MOTOR_IDS = ['dados', 'noticias', 'analise', 'voz', 'risco', 'bot', 'cerebro'];

export const DEFAULTS = {
  dashboard: {
    blocos: Object.fromEntries(BLOCK_IDS.map((id) => [id, true])),
    ordemPadrao: [...BLOCK_IDS],
    plataformas: Object.fromEntries(Object.keys(PLATFORMS).map((p) => [p, true])),
    ativosOcultos: [],
    carrossel: { segundosPorCartao: 7, fontes: { recentes: true, contexto: true } },
    camadas: { medias: true, zonas: true, rsi: true, narracao: true, termometro: true },
  },
  motores: {
    dados: { ativo: true, params: {} },
    noticias: { ativo: true, params: { atualizarMin: 3 } },
    analise: { ativo: true, params: { minVelas: 60 } },
    voz: { ativo: true, params: { limiteDiario: 20000, modelo: 'flash' } },
    risco: { ativo: true, params: { riscoMaxPct: 5 } },
    bot: { ativo: true, params: {} },
    cerebro: { ativo: true, params: { amostraMinima: 30 } },
  },
  agentes: {},
};

const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
const bool = (v, d) => (typeof v === 'boolean' ? v : d);
const num = (v, d, min, max) => (Number.isFinite(+v) ? Math.min(max, Math.max(min, +v)) : d);

// Aceita qualquer coisa e devolve uma configuração válida, sempre partindo dos padrões
export function normalizeDashboard(raw) {
  const d = structuredClone(DEFAULTS.dashboard);
  if (!isObj(raw)) return d;
  for (const id of BLOCK_IDS) d.blocos[id] = bool(raw.blocos?.[id], true);
  if (Array.isArray(raw.ordemPadrao)) {
    const o = raw.ordemPadrao.filter((id, i, a) => BLOCK_IDS.includes(id) && a.indexOf(id) === i);
    d.ordemPadrao = [...o, ...BLOCK_IDS.filter((id) => !o.includes(id))];
  }
  for (const p of Object.keys(d.plataformas)) d.plataformas[p] = bool(raw.plataformas?.[p], true);
  if (!Object.values(d.plataformas).some(Boolean)) d.plataformas.mt5 = true; // sempre sobra uma plataforma
  const todos = new Set(Object.values(PLATFORMS).flatMap((p) => p.ativos));
  if (Array.isArray(raw.ativosOcultos)) d.ativosOcultos = [...new Set(raw.ativosOcultos.filter((s) => todos.has(s)))];
  d.carrossel.segundosPorCartao = num(raw.carrossel?.segundosPorCartao, 7, 3, 30);
  d.carrossel.fontes.recentes = bool(raw.carrossel?.fontes?.recentes, true);
  d.carrossel.fontes.contexto = bool(raw.carrossel?.fontes?.contexto, true);
  for (const k of Object.keys(d.camadas)) d.camadas[k] = bool(raw.camadas?.[k], true);
  return d;
}

export function normalizeMotores(raw) {
  const m = structuredClone(DEFAULTS.motores);
  if (!isObj(raw)) return m;
  for (const id of MOTOR_IDS) m[id].ativo = bool(raw[id]?.ativo, true);
  m.noticias.params.atualizarMin = num(raw.noticias?.params?.atualizarMin, 3, 1, 60);
  m.analise.params.minVelas = num(raw.analise?.params?.minVelas, 60, 60, 400);
  m.voz.params.limiteDiario = Math.round(num(raw.voz?.params?.limiteDiario, 20000, 0, 2_000_000));
  m.voz.params.modelo = ['flash', 'multilingual'].includes(raw.voz?.params?.modelo) ? raw.voz.params.modelo : 'flash';
  m.risco.params.riscoMaxPct = num(raw.risco?.params?.riscoMaxPct, 5, 0.5, 5);
  m.cerebro.params.amostraMinima = num(raw.cerebro?.params?.amostraMinima, 30, 10, 500);
  return m;
}

export function normalizeAgentes(raw) {
  if (!isObj(raw)) return {};
  return Object.fromEntries(Object.entries(raw).filter(([k, v]) => /^[a-z0-9-]{1,60}$/.test(k) && typeof v === 'boolean'));
}

const NORMALIZE = { dashboard: normalizeDashboard, motores: normalizeMotores, agentes: normalizeAgentes };
export const CONFIG_KEYS = Object.keys(NORMALIZE);

// cache curto por instância (o mesmo tempo do cache público)
let cache = { at: 0, data: null };
export const _clearConfigCache = () => (cache = { at: 0, data: null });

export async function loadAdminConfig({ fresh = false } = {}) {
  if (!fresh && cache.data && Date.now() - cache.at < 30e3) return cache.data;
  const store = getStore();
  const out = {};
  for (const k of CONFIG_KEYS) {
    let raw = null;
    try {
      raw = await store.getConfig(k);
    } catch {
      raw = null; // armazenamento fora do ar: segue com os padrões
    }
    out[k] = NORMALIZE[k](raw);
  }
  cache = { at: Date.now(), data: out };
  return out;
}

export async function saveAdminConfig(k, raw) {
  if (!NORMALIZE[k]) throw new Error('Configuração desconhecida.');
  const valor = NORMALIZE[k](raw);
  await getStore().setConfig(k, valor);
  _clearConfigCache();
  return valor;
}

// ---------- agentes e skills do .kiro (só leitura) ----------
function frontmatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---/);
  if (!m) return {};
  const get = (k) => {
    const line = m[1].split('\n').find((l) => l.startsWith(`${k}:`));
    return line
      ? line
          .slice(k.length + 1)
          .trim()
          .replace(/^"(.*)"$/, '$1')
          .replace(/\\"/g, '"')
      : '';
  };
  return { name: get('name'), description: get('description') };
}

export async function listKiro() {
  const out = { agentes: [], skills: [] };
  try {
    for (const f of (await readdir(join(ROOT, '.kiro', 'agents'))).filter((f) => f.endsWith('.md')).sort()) {
      const fm = frontmatter(await readFile(join(ROOT, '.kiro', 'agents', f), 'utf8'));
      out.agentes.push({ id: fm.name || f.replace(/\.md$/, ''), descricao: fm.description });
    }
    for (const d of (await readdir(join(ROOT, '.kiro', 'skills'), { withFileTypes: true }))
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort()) {
      try {
        const fm = frontmatter(await readFile(join(ROOT, '.kiro', 'skills', d, 'SKILL.md'), 'utf8'));
        out.skills.push({ id: fm.name || d, descricao: fm.description });
      } catch {
        // pasta sem SKILL.md (ex.: arquivos compartilhados)
      }
    }
  } catch {
    // .kiro ausente no ambiente publicado
  }
  return out;
}
