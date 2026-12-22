// Transcreve a fala de um vídeo ou áudio dentro do computador de quem abriu a página (modelo Whisper).
// O arquivo é lido aos pedaços, direto do disco: não sobe para o site e não fica guardado em lugar nenhum.
// Só o programa de transcrição é baixado (uma vez; depois fica no cache do navegador).
// Este processo tem a própria regra de segurança (CSP_ESTUDO em server/acesso/security.js e vercel.json).
import { ALL_FORMATS, AudioSampleSink, BlobSource, Input } from '../../../vendor/voz/mediabunny.min.mjs';
import { env, pipeline } from '../../../vendor/voz/transformers.min.js';

const MODELO = 'onnx-community/whisper-base';
const REVISAO = '27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c'; // versão fixa: o modelo não muda sozinho
const MOTOR = {
  mjs: '/vendor/voz/ort-wasm-simd-threaded.asyncify.mjs',
  url: 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.0-dev.20260914-8d85527a0/dist/ort-wasm-simd-threaded.asyncify.wasm',
  integrity: 'sha384-JuzrCV6BUmTUbsgNhgU94qo0vZ4l3w0VqgQAKPm0La2hXL9kmv8P9pGenfsWJY9c', // arquivo diferente deste é recusado
};
const HZ = 16000;
const JANELA = 30 * HZ; // o modelo escuta 30 s por vez

const avisar = (etapa, feito = null) => postMessage({ tipo: 'progresso', etapa, feito });

async function carregarModelo() {
  env.allowLocalModels = false;
  env.useWasmCache = false;
  const { wasm } = env.backends.onnx;
  wasm.numThreads = 1;
  wasm.wasmPaths = { mjs: MOTOR.mjs };
  avisar('Baixando o programa de transcrição (só na primeira vez)');
  const r = await fetch(MOTOR.url, { integrity: MOTOR.integrity });
  if (!r.ok) throw new Error('Não consegui baixar o programa de transcrição. Confira a internet e tente de novo.');
  wasm.wasmBinary = await r.arrayBuffer();
  const total = {};
  const progress_callback = (p) => {
    if (p.status !== 'progress' || !p.total) return;
    total[p.file] = [p.loaded, p.total];
    const [a, b] = Object.values(total).reduce(([x, y], [l, t]) => [x + l, y + t], [0, 0]);
    avisar('Baixando o programa de transcrição (só na primeira vez)', a / b);
  };
  const placa = Boolean(await navigator.gpu?.requestAdapter().catch(() => null));
  const abrir = (device, dtype) =>
    pipeline('automatic-speech-recognition', MODELO, { device, dtype, revision: REVISAO, progress_callback });
  if (placa)
    try {
      return await abrir('webgpu', { encoder_model: 'fp32', decoder_model_merged: 'q4' });
    } catch {
      // placa de vídeo sem suporte: segue pelo processador, mais devagar
    }
  return abrir('wasm', 'q8');
}

// áudio do arquivo em pedaços de 30 s, mono, 16 kHz
async function* pedacos(faixa) {
  let saida = new Float32Array(JANELA);
  let n = 0;
  let fase = 0; // posição fracionária na entrada
  let soma = 0;
  let qtd = 0;
  for await (const s of new AudioSampleSink(faixa).samples()) {
    const canais = s.numberOfChannels;
    const dados = new Float32Array(s.numberOfFrames * canais);
    s.copyTo(dados, { planeIndex: 0, format: 'f32' });
    const passo = s.sampleRate / HZ;
    const fim = s.timestamp + s.duration;
    s.close();
    for (let i = 0; i < dados.length; i += canais) {
      for (let c = 0; c < canais; c++) soma += dados[i + c];
      qtd += canais;
      fase++;
      if (fase < passo) continue;
      fase -= passo;
      saida[n++] = soma / qtd;
      soma = qtd = 0;
      if (n === JANELA) {
        const corte = silencio(saida);
        yield { audio: saida.slice(0, corte), ate: fim };
        const resto = saida.slice(corte);
        saida = new Float32Array(JANELA);
        saida.set(resto);
        n = resto.length;
      }
    }
  }
  if (n > HZ / 2) yield { audio: saida.slice(0, n), ate: Infinity };
}
// melhor ponto para cortar: o trecho mais quieto dos últimos 6 s, para não partir uma frase no meio
function silencio(a) {
  const passo = HZ / 5;
  let melhor = JANELA;
  let menor = Infinity;
  for (let i = JANELA - 6 * HZ; i + passo <= JANELA; i += passo / 2) {
    let e = 0;
    for (let j = i; j < i + passo; j += 4) e += a[j] * a[j];
    if (e < menor) [menor, melhor] = [e, i + passo / 2];
  }
  return melhor;
}
const temSom = (a) => {
  let e = 0;
  for (let i = 0; i < a.length; i += 8) e += a[i] * a[i];
  return Math.sqrt(e / (a.length / 8)) > 0.003;
};

onmessage = async ({ data: { arquivo, idioma } }) => {
  try {
    const entrada = new Input({ source: new BlobSource(arquivo), formats: ALL_FORMATS });
    const faixa = await entrada.getPrimaryAudioTrack().catch(() => null);
    if (!faixa) throw new Error('Este arquivo não tem áudio que eu consiga ler. Tente MP4, MOV, WEBM ou MP3.');
    if (!(await faixa.canDecode()))
      throw new Error('Seu navegador não abre o áudio deste arquivo. Tente no Chrome ou no Edge, ou converta para MP4.');
    const duracao = await faixa.computeDuration();
    const ouvir = await carregarModelo();
    const partes = [];
    const t0 = Date.now();
    avisar('Ouvindo o vídeo', 0);
    for await (const { audio, ate } of pedacos(faixa)) {
      if (temSom(audio)) partes.push((await ouvir(audio, { language: idioma, task: 'transcribe' })).text.trim());
      const feito = Math.min(1, ate / duracao);
      const falta = feito < 1 && feito > 0.02 ? Math.ceil(((Date.now() - t0) * (1 - feito)) / feito / 60e3) : 0;
      avisar(`Ouvindo o vídeo${falta ? `, faltam uns ${falta} min` : ''}`, feito);
    }
    postMessage({ tipo: 'pronto', texto: partes.join(' '), duracao });
  } catch (e) {
    postMessage({ tipo: 'erro', erro: e.message });
  }
};
