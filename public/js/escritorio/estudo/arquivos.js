// Tira o texto de um arquivo dentro do navegador: PDF, EPUB, Word (.docx), texto e legenda. Nada é enviado.
const EXT = {
  video: ['mp4', 'm4v', 'mov', 'webm', 'mkv'],
  audio: ['mp3', 'm4a', 'wav', 'ogg', 'opus', 'flac', 'aac'],
  livro: ['pdf', 'epub', 'docx'],
  texto: ['txt', 'md', 'srt', 'vtt'],
};
// A leitura de vídeo está desligada: falta public/vendor/voz/transformers.min.js (@huggingface/transformers 4.3.2) no repositório.
// Com o arquivo lá, troque para true.
export const LE_VIDEO = false;
export const precisaOuvir = (tipo) => tipo === 'video' || tipo === 'audio';
export const ACEITA = Object.keys(EXT)
  .filter((t) => LE_VIDEO || !precisaOuvir(t))
  .flatMap((t) => EXT[t])
  .map((e) => `.${e}`)
  .join(',');
const extensao = (nome) => (/\.([a-z0-9]+)$/i.exec(nome)?.[1] || '').toLowerCase();
export const tipoDe = (nome) => Object.keys(EXT).find((t) => EXT[t].includes(extensao(nome))) || null;

// ---------- ZIP (epub e docx são ZIPs) ----------
const LIMITE_ITEM = 60e6; // um capítulo não passa disso; evita arquivo que "explode" ao abrir
async function abrirZip(arquivo) {
  const buf = await arquivo.arrayBuffer();
  const v = new DataView(buf);
  let fim = buf.byteLength - 22;
  while (fim >= 0 && v.getUint32(fim, true) !== 0x06054b50) fim--;
  if (fim < 0) throw new Error('Este arquivo está danificado ou não é um livro de verdade.');
  const itens = new Map();
  let p = v.getUint32(fim + 16, true);
  for (let n = v.getUint16(fim + 10, true); n > 0; n--) {
    const [met, tam, nl, xl, cl, pos] = [v.getUint16(p + 10, true), v.getUint32(p + 20, true), v.getUint16(p + 28, true), v.getUint16(p + 30, true), v.getUint16(p + 32, true), v.getUint32(p + 42, true)]; // prettier-ignore
    itens.set(new TextDecoder().decode(new Uint8Array(buf, p + 46, nl)), { met, tam, pos });
    p += 46 + nl + xl + cl;
  }
  return {
    nomes: [...itens.keys()],
    async texto(nome) {
      const it = itens.get(nome);
      if (!it) return '';
      const ini = it.pos + 30 + v.getUint16(it.pos + 26, true) + v.getUint16(it.pos + 28, true);
      const fluxo = new Blob([buf.slice(ini, ini + it.tam)]).stream();
      const partes = [];
      let total = 0;
      for await (const c of lerFluxo(it.met === 8 ? fluxo.pipeThrough(new DecompressionStream('deflate-raw')) : fluxo)) {
        total += c.length;
        if (total > LIMITE_ITEM) throw new Error('Este arquivo é grande demais para abrir com segurança.');
        partes.push(c);
      }
      return new Blob(partes).text();
    },
  };
}
async function* lerFluxo(fluxo) {
  const r = fluxo.getReader();
  for (let x = await r.read(); !x.done; x = await r.read()) yield x.value;
}

const semTags = (html) =>
  html
    .replace(/<(script|style|head)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(p|h\d|li|div|w:p)>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (_, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' })[e])
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(0x10ffff, Number(n))));

async function lerEpub(arquivo) {
  const z = await abrirZip(arquivo);
  const partes = [];
  for (const n of z.nomes.filter((x) => /\.x?html?$/i.test(x)).sort()) partes.push(semTags(await z.texto(n)));
  return partes.join('\n\n');
}
const lerDocx = async (arquivo) => semTags(await (await abrirZip(arquivo)).texto('word/document.xml'));

// ---------- PDF (pdfjs-dist 6.5.438, versão "legacy": funciona também em navegadores mais antigos) ----------
async function lerPdf(arquivo, { avisar, sinal }) {
  const pdfjs = await import('../../../vendor/pdf/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdf/pdf.worker.min.mjs';
  const tarefa = pdfjs.getDocument({
    data: await arquivo.arrayBuffer(),
    isEvalSupported: false,
    disableFontFace: true,
    useSystemFonts: false,
  });
  try {
    const doc = await tarefa.promise;
    const paginas = [];
    for (let i = 1; i <= doc.numPages; i++) {
      sinal?.throwIfAborted();
      const c = await (await doc.getPage(i)).getTextContent();
      paginas.push(c.items.map((x) => x.str + (x.hasEOL ? '\n' : '')).join(''));
      avisar?.({ etapa: `Lendo a página ${i} de ${doc.numPages}`, feito: i / doc.numPages });
    }
    return paginas.join('\n\n');
  } catch (e) {
    if (e.name === 'PasswordException') throw new Error('Este PDF tem senha. Salve uma cópia sem senha e tente de novo.', { cause: e });
    throw e;
  } finally {
    tarefa.destroy();
  }
}

// legenda: fica só a fala
export const semTempos = (t) =>
  t
    .replace(/^\uFEFF?WEBVTT.*$/m, '')
    .split(/\r?\n/)
    .filter((l) => l.trim() && !/-->/.test(l) && !/^\d+$/.test(l.trim()))
    .join(' ')
    .replace(/<[^>]+>/g, '');

export async function textoDoArquivo(arquivo, opcoes = {}) {
  const ext = extensao(arquivo.name);
  if (ext === 'pdf') return lerPdf(arquivo, opcoes);
  if (ext === 'epub') return lerEpub(arquivo);
  if (ext === 'docx') return lerDocx(arquivo);
  const t = await arquivo.text();
  return ['srt', 'vtt'].includes(ext) ? semTempos(t) : t;
}
