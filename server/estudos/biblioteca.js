// Biblioteca de estudos: arquivos do repositório (biblioteca/*.json) como base, com o que o admin
// importar guardado no armazenamento. Estatística de cada regra (disparos, acertos, erros) também.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../config.js';
import { getStore } from '../store/index.js';
import { validateBiblioteca, VERSAO } from './schema.js';

function readRepo() {
  try {
    const f = JSON.parse(readFileSync(join(ROOT, 'biblioteca', 'fontes.json'), 'utf8'));
    const r = JSON.parse(readFileSync(join(ROOT, 'biblioteca', 'regras.json'), 'utf8'));
    return { versao: VERSAO, fontes: f.fontes || [], regras: r.regras || [] };
  } catch {
    return { versao: VERSAO, fontes: [], regras: [] };
  }
}
export const REPO = readRepo();

let current = { at: 0, data: REPO, origem: 'repositorio' };

// Síncrono para o motor (usa a última versão carregada)
export const bibliotecaSync = () => current.data;

export async function loadBiblioteca({ fresh = false } = {}) {
  if (!fresh && Date.now() - current.at < 30e3) return current.data;
  try {
    const salva = await getStore().getConfig('estudos');
    if (salva && validateBiblioteca(salva).ok) current = { at: Date.now(), data: { versao: VERSAO, ...salva }, origem: 'armazenamento' };
    else current = { at: Date.now(), data: REPO, origem: 'repositorio' };
  } catch {
    current = { ...current, at: Date.now() };
  }
  return current.data;
}
export const bibliotecaOrigem = () => current.origem;

export async function saveBiblioteca(b) {
  const v = validateBiblioteca(b);
  if (!v.ok) throw Object.assign(new Error('Biblioteca inválida.'), { erros: v.erros });
  const data = { versao: VERSAO, fontes: b.fontes, regras: b.regras };
  await getStore().setConfig('estudos', data);
  current = { at: Date.now(), data, origem: 'armazenamento' };
  return data;
}
export const _resetBiblioteca = () => (current = { at: 0, data: REPO, origem: 'repositorio' });

// ---------- estatística por regra ----------
const MAX_VISTOS = 5000;
const vazio = () => ({ regras: {}, vistos: [] });

export async function loadStats() {
  try {
    return (await getStore().getConfig('estudos_stats')) || vazio();
  } catch {
    return vazio();
  }
}

// eventos: [{ tipo: 'disparo' | 'desfecho', regras: [ids], simbolo, tf, t, resultado: 'acerto'|'erro', origem: 'demo'|'rastreado' }]
// Deduplica por chave para que várias abas ou recargas não contem o mesmo evento duas vezes.
export async function recordEvents(eventos, usuario = 'anon') {
  const stats = await loadStats();
  const vistos = new Set(stats.vistos);
  let novos = 0;
  for (const e of eventos.slice(0, 50)) {
    if (!['disparo', 'desfecho'].includes(e?.tipo) || !Array.isArray(e.regras)) continue;
    if (e.tipo === 'desfecho' && !['acerto', 'erro'].includes(e.resultado)) continue;
    const origem = e.origem === 'demo' || e.origem === 'mesa' ? 'demo' : 'rastreado';
    const dia = new Date(Number(e.t) || Date.now()).toISOString().slice(0, 10);
    for (const id of e.regras.slice(0, 30)) {
      if (typeof id !== 'string' || id.length > 60) continue;
      const k = `${usuario}:${e.tipo}:${id}:${e.simbolo}:${e.tf}:${e.t}:${origem}`;
      if (vistos.has(k)) continue;
      vistos.add(k);
      const r = (stats.regras[id] ||= {
        disparos: 0,
        acertos: 0,
        erros: 0,
        porOrigem: { demo: { acertos: 0, erros: 0 }, rastreado: { acertos: 0, erros: 0 } },
        porDia: {},
      });
      if (e.tipo === 'disparo') r.disparos++;
      else {
        const campo = e.resultado === 'acerto' ? 'acertos' : 'erros';
        r[campo]++;
        r.porOrigem[origem][campo]++;
        const d = (r.porDia[dia] ||= { acertos: 0, erros: 0 });
        d[campo]++;
        // seguiu ou contrariou o bot (operações do usuário na Mesa)
        if (['seguiu', 'contrariou'].includes(e.seguiuBot)) {
          r.porBot ||= { seguiu: { acertos: 0, erros: 0 }, contrariou: { acertos: 0, erros: 0 } };
          r.porBot[e.seguiuBot][campo]++;
        }
        // últimas operações em que a regra disparou, para o "Ver no gráfico"
        if (origem === 'demo' && typeof e.simbolo === 'string') {
          r.operacoes ||= [];
          r.operacoes.unshift({
            simbolo: String(e.simbolo).slice(0, 12),
            plataforma: ['mt5', 'b3', 'cripto', 'nasdaq'].includes(e.plataforma) ? e.plataforma : null,
            tf: String(e.tf || '').slice(0, 4),
            t: Number(e.tVela || e.t) || null,
            resultado: e.resultado,
            lado: e.lado === 'venda' ? 'venda' : 'compra',
            seguiuBot: ['seguiu', 'contrariou'].includes(e.seguiuBot) ? e.seguiuBot : null,
            r: Number.isFinite(+e.r) ? +e.r : null,
          });
          r.operacoes = r.operacoes.slice(0, 30);
        }
      }
      novos++;
    }
  }
  stats.vistos = [...vistos].slice(-MAX_VISTOS);
  if (novos) await getStore().setConfig('estudos_stats', stats);
  return { novos };
}

export function taxa(r) {
  const n = (r?.acertos || 0) + (r?.erros || 0);
  return { amostra: n, taxa: n ? r.acertos / n : null };
}

export async function loadEstudosConfig() {
  try {
    const c = await getStore().getConfig('estudos_config');
    return { amostraMinima: Math.max(5, Math.min(1000, Number(c?.amostraMinima) || 30)) };
  } catch {
    return { amostraMinima: 30 };
  }
}
