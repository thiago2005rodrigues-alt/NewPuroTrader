// Voz ElevenLabs para os resumos importantes. A chave fica só no servidor (ELEVENLABS_API_KEY) e nunca
// aparece em resposta, log ou mensagem de erro. Cache por hash do texto (memória da instância e, com Supabase,
// bucket privado "tts"), limite diário de caracteres configurado no admin (Motores > Voz).
import { createHash } from 'node:crypto';
import { getStore } from '../store/index.js';

export const MODELOS = { flash: 'eleven_flash_v2_5', multilingual: 'eleven_multilingual_v2' };
export const TEXTO_MAX = 400;

const chave = () => process.env.ELEVENLABS_API_KEY || '';
const voz = () => process.env.ELEVENLABS_VOICE_ID || '';
export const ttsConfigurado = () => Boolean(chave() && voz());

export const hashTexto = (texto, modelo, vozId = voz()) =>
  createHash('sha256').update(`${modelo}|${vozId}|${texto}`).digest('hex').slice(0, 40);

// Texto que vai para a voz: sem espaços repetidos, travessão de faixa lido como "a", tamanho limitado
export function limparTexto(t) {
  return String(t || '')
    .replace(/[\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/(\d)\s*[–-]\s*(\d)/g, '$1 a $2')
    .trim()
    .slice(0, TEXTO_MAX);
}

// ---------- cache em memória (LRU simples) ----------
const mem = new Map();
const MEM_MAX = 120;
function memGet(k) {
  const v = mem.get(k);
  if (v) {
    mem.delete(k);
    mem.set(k, v);
  }
  return v || null;
}
function memSet(k, buf) {
  mem.set(k, buf);
  while (mem.size > MEM_MAX) mem.delete(mem.keys().next().value);
}
export const _clearTtsCache = () => mem.clear();

// ---------- uso do dia (fica no armazenamento, vale para todas as instâncias que compartilham o banco) ----------
const hojeSp = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
export async function usoHoje(store = getStore()) {
  let u = null;
  try {
    u = await store.getConfig('tts_uso');
  } catch {
    u = null;
  }
  return u && u.dia === hojeSp()
    ? { dia: u.dia, caracteres: u.caracteres || 0, pedidos: u.pedidos || 0, cache: u.cache || 0 }
    : { dia: hojeSp(), caracteres: 0, pedidos: 0, cache: 0 };
}
async function somarUso(store, { caracteres = 0, cache = 0 }) {
  const u = await usoHoje(store);
  const novo = { dia: u.dia, caracteres: u.caracteres + caracteres, pedidos: u.pedidos + (caracteres ? 1 : 0), cache: u.cache + cache };
  await store.setConfig('tts_uso', novo).catch(() => {});
  return novo;
}

export class TtsError extends Error {
  constructor(status, motivo, message) {
    super(message);
    this.status = status;
    this.motivo = motivo;
  }
}

// Devolve { audio: Buffer, cache: 'memoria'|'bucket'|null }. Lança TtsError com motivo: sem-chave, limite, desligado, erro.
export async function sintetizar(
  textoBruto,
  { limiteDiario = 20000, modelo = 'flash', fetchFn = (...a) => fetch(...a), store = getStore() } = {},
) {
  if (!ttsConfigurado()) throw new TtsError(503, 'sem-chave', 'Voz ElevenLabs não configurada: usando a voz do navegador.');
  const texto = limparTexto(textoBruto);
  if (!texto) throw new TtsError(400, 'vazio', 'Texto vazio.');
  const modelId = MODELOS[modelo] || MODELOS.flash;
  const k = hashTexto(texto, modelId);
  const hit = memGet(k);
  if (hit) {
    await somarUso(store, { cache: 1 }).catch(() => {});
    return { audio: hit, cache: 'memoria' };
  }
  if (store.getObject) {
    const b = await store.getObject('tts', `${k}.mp3`).catch(() => null);
    if (b) {
      memSet(k, b);
      await somarUso(store, { cache: 1 }).catch(() => {});
      return { audio: b, cache: 'bucket' };
    }
  }
  const uso = await usoHoje(store);
  if (uso.caracteres + texto.length > limiteDiario)
    throw new TtsError(
      429,
      'limite',
      `Limite diário da voz ElevenLabs atingido (${uso.caracteres} de ${limiteDiario} caracteres): usando a voz do navegador.`,
    );
  const body = { text: texto, model_id: modelId, voice_settings: { stability: 0.5, similarity_boost: 0.75 } };
  if (modelId === MODELOS.flash) body.language_code = 'pt'; // só os modelos Flash/Turbo aceitam forçar o idioma
  let res;
  try {
    res = await fetchFn(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voz())}?output_format=mp3_44100_64`, {
      method: 'POST',
      headers: { 'xi-api-key': chave(), 'content-type': 'application/json', accept: 'audio/mpeg' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
  } catch (e) {
    throw new TtsError(
      502,
      'erro',
      `A ElevenLabs não respondeu (${e.name === 'TimeoutError' ? 'tempo esgotado' : 'falha de rede'}): usando a voz do navegador.`,
    );
  }
  if (!res.ok) {
    // não repassa o corpo (pode ecoar dados da conta); só o código
    throw new TtsError(
      502,
      res.status === 429 ? 'limite-fonte' : 'erro',
      `A ElevenLabs recusou o pedido (HTTP ${res.status}): usando a voz do navegador.`,
    );
  }
  const audio = Buffer.from(await res.arrayBuffer());
  memSet(k, audio);
  await somarUso(store, { caracteres: texto.length });
  if (store.putObject) store.putObject('tts', `${k}.mp3`, audio, 'audio/mpeg').catch(() => {});
  return { audio, cache: null };
}
