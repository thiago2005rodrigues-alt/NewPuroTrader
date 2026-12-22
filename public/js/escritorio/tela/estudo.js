// Estudos da equipe: você entrega vídeos e e-books, os operadores tiram as lições e o arquivo é descartado.
import { api } from '../../comum/api.js';
import { $, esc, quando } from '../../comum/util.js';
import { conhecimentoNovo, licoesAprendidas, LICOES, normalizarConhecimento } from '../conhecimento.js';
import { equipeDoAndar, estado, membro, store, tradersDoAndar } from '../estado.js';
import { ACEITA, LE_VIDEO, precisaOuvir, textoDoArquivo, tipoDe } from '../estudo/arquivos.js';
import { lerTexto } from '../estudo/ler-texto.js';
import { logEq } from '../motor.js';
import { setHtml, toast } from './util.js';

const fila = []; // { id, arquivo, etapa, feito, erro?, resultado? } — o arquivo sai daqui assim que termina
let atual = null; // { sinal, worker } do que está sendo lido agora

// ---------- guardar ----------
export function carregarEstudo() {
  try {
    estado.conhecimento = normalizarConhecimento(JSON.parse(store.getItem('npt-esc-estudo') || 'null') || conhecimentoNovo());
  } catch {
    estado.conhecimento = conhecimentoNovo();
  }
}
export const salvarEstudo = () => store.setItem('npt-esc-estudo', JSON.stringify(estado.conhecimento));

/** O turno 24 h tem a própria cópia: vale a lista mais nova; o placar da prática vem de quem está operando. */
export function juntarComServidor(doServidor) {
  const s = normalizarConhecimento(doServidor);
  const meu = estado.conhecimento;
  estado.conhecimento = s.em >= meu.em ? s : { ...meu, placar: s.placar };
  salvarEstudo();
}
// o turno lê a caixa de recados do site a cada volta; repete até a cópia dele ficar igual
let enviadoEm = 0;
export async function mandarParaTurno() {
  const doTurno = estado.estado24h?.estado;
  if (!doTurno || (doTurno.conhecimento?.em || 0) >= estado.conhecimento.em || Date.now() - enviadoEm < 120e3) return;
  enviadoEm = Date.now();
  const { em, materiais } = estado.conhecimento;
  await api('/api/escritorio/head', { method: 'POST', body: { tipo: 'conhecimento', plat: estado.plat, valor: { em, materiais } } }).catch(
    () => {},
  );
}

function mudou(materiais) {
  estado.conhecimento = normalizarConhecimento({ ...estado.conhecimento, materiais, em: Date.now() });
  salvarEstudo();
  enviadoEm = 0;
  mandarParaTurno();
  renderEstudo();
}

// ---------- ler um arquivo ----------
function transcrever(arquivo, idioma, avisar, sinal) {
  return new Promise((ok, falha) => {
    const w = new Worker('/js/escritorio/estudo/transcrever.worker.js', { type: 'module' });
    const fim = (fn) => (x) => {
      w.terminate(); // o áudio e o modelo saem da memória aqui
      fn(x);
    };
    sinal.addEventListener('abort', () => fim(falha)(sinal.reason));
    w.onmessage = ({ data }) => {
      if (data.tipo === 'progresso') avisar(data);
      else if (data.tipo === 'pronto') fim(ok)(data.texto);
      else fim(falha)(new Error(data.erro));
    };
    w.onerror = () => fim(falha)(new Error('A transcrição não abriu neste navegador. Tente no Chrome ou no Edge, atualizados.'));
    w.postMessage({ arquivo, idioma });
  });
}

async function lerProximo() {
  const item = fila.find((x) => x.arquivo && !x.erro);
  if (atual || !item) return;
  const controle = new AbortController();
  atual = { id: item.id, controle };
  const avisar = ({ etapa, feito }) => {
    Object.assign(item, { etapa, feito });
    desenharFila();
  };
  try {
    avisar({ etapa: 'Abrindo', feito: null });
    const { arquivo, tipo, nome } = item;
    const texto = precisaOuvir(tipo)
      ? await transcrever(arquivo, $('estIdioma').value, avisar, controle.signal)
      : await textoDoArquivo(arquivo, { avisar, sinal: controle.signal });
    controle.signal.throwIfAborted();
    const { palavras, licoes } = lerTexto(texto); // o texto acaba aqui: só as lições seguem
    if (palavras < 30)
      throw new Error(
        tipo === 'livro' ? 'Não achei texto: as páginas devem ser imagens escaneadas.' : 'Quase não há fala ou texto neste arquivo.',
      );
    if (!licoes.length) throw new Error('Li tudo, mas não achei nenhuma técnica que a equipe saiba aplicar. Nada foi guardado.');
    item.resultado = licoes;
    const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    mudou([...estado.conhecimento.materiais.filter((m) => m.nome !== nome), { id, nome, tipo, em: Date.now(), palavras, licoes }]);
    const quem = membro('coach') || equipeDoAndar()[0];
    if (quem) logEq(quem, Date.now(), `A equipe estudou "${nome}": ${licoes.length} lições novas para praticar.`);
    toast(`A equipe estudou "${nome}" e tirou ${licoes.length} ${licoes.length === 1 ? 'lição' : 'lições'}.`);
  } catch (e) {
    if (controle.signal.aborted) fila.splice(fila.indexOf(item), 1);
    else item.erro = e.message;
  } finally {
    item.arquivo = null; // descarta o vídeo ou livro, tenha dado certo ou não
    atual = null;
    desenharFila();
    lerProximo();
  }
}

export function receberArquivos(arquivos) {
  for (const arquivo of arquivos) {
    const tipo = tipoDe(arquivo.name);
    const nome = arquivo.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').slice(0, 80); // prettier-ignore
    const semVideo = precisaOuvir(tipo) && !LE_VIDEO;
    const grande = !precisaOuvir(tipo) && arquivo.size > 200e6;
    fila.push({
      id: `${Date.now()}${fila.length}`,
      arquivo: tipo && !grande && !semVideo ? arquivo : null,
      nome,
      tipo,
      etapa: 'Na fila',
      feito: null,
      erro: semVideo
        ? 'A leitura de vídeo ainda não está ligada. Por enquanto, use a legenda do vídeo (SRT ou VTT) ou um e-book.'
        : !tipo
          ? 'Formato não aceito. Use PDF, EPUB, Word, texto ou legenda.'
          : grande
            ? 'Livro maior que 200 MB. Divida em partes.'
            : null,
    });
  }
  desenharFila();
  lerProximo();
}

// ---------- desenho ----------
const TIPO = { video: 'Vídeo', audio: 'Áudio', livro: 'Livro', texto: 'Texto' };

function desenharFila() {
  setHtml(
    $('estFila'),
    fila
      .map((x) => {
        const pct = x.feito == null ? null : Math.round(x.feito * 100);
        const estadoTxt = x.erro
          ? `<p class="down">${esc(x.erro)}</p>`
          : x.resultado
            ? `<p class="up">Pronto: ${x.resultado.length} ${x.resultado.length === 1 ? 'lição' : 'lições'}. O arquivo já foi descartado.</p>`
            : `<p>${esc(x.etapa)}${pct == null ? '…' : ` · ${pct}%`}</p><progress max="100" ${pct == null ? '' : `value="${pct}"`} aria-label="Lendo ${esc(x.nome)}"></progress>`;
        return `<li><div><b>${esc(x.nome)}</b>${estadoTxt}</div><button type="button" class="chip-btn" data-est-tirar="${x.id}">${x.arquivo ? 'Cancelar' : 'Limpar'}</button></li>`;
      })
      .join(''),
  );
}

function praticaTxt(l) {
  if (!l.argumento) return '';
  const p = l.placar;
  if (!p?.n) return 'Ainda não praticada';
  const r = (p.somaR / p.n).toFixed(2).replace('.', ',');
  return `${p.n} ${p.n === 1 ? 'operação' : 'operações'}, ${Math.round((p.ganhos / p.n) * 100)}% de acerto, média de ${r} vez o risco`;
}

export const licoesHtml = () =>
  licoesAprendidas(estado.conhecimento)
    .map(
      (l) =>
        `<li class="${l.pausada ? 'pausada' : ''}"><b>${esc(l.titulo)}</b>${l.pausada ? '<span class="est-tag">pausada</span>' : l.limite ? `<span class="est-tag">${esc(l.limite.texto(l.valor))}</span>` : ''}
        <p>${esc(l.como)}</p><small>${esc([...new Set(l.materiais)].join(', '))}${praticaTxt(l) ? ` · ${esc(praticaTxt(l))}` : ''}</small></li>`,
    )
    .join('');

export function renderEstudo() {
  if (!$('estudo').open) return;
  const { materiais } = estado.conhecimento;
  desenharFila();
  setHtml(
    $('estMateriais'),
    materiais.length
      ? [...materiais]
          .reverse()
          .map(
            (m) =>
              `<li><div><b>${esc(m.nome)}</b><p>${TIPO[m.tipo]} · ${quando(m.em / 1000)} · ${m.licoes.length} ${m.licoes.length === 1 ? 'lição' : 'lições'}</p></div><button type="button" class="chip-btn" data-est-esquecer="${esc(m.id)}" aria-label="Esquecer ${esc(m.nome)}">Esquecer</button></li>`,
          )
          .join('')
      : '<li class="muted">Nenhum material ainda.</li>',
  );
  const n = licoesAprendidas(estado.conhecimento).length;
  $('estResumo').textContent = n
    ? `${n} de ${Object.keys(LICOES).length} técnicas aprendidas, valendo para os ${tradersDoAndar().filter((t) => t.fonte !== 'mt5').length} traders deste mercado e para os outros mercados.`
    : `A equipe sabe praticar ${Object.keys(LICOES).length} técnicas. Ela começa a usar cada uma quando um material seu ensinar.`;
  setHtml($('estLicoes'), licoesHtml());
}

export function abrirEstudo() {
  if (!$('estudo').open) $('estudo').showModal();
  renderEstudo();
}

export function ligarEstudo() {
  const j = $('estudo');
  const solta = $('estSoltar');
  const campo = $('estArquivo');
  campo.accept = ACEITA;
  $('estIdiomaLinha').hidden = !LE_VIDEO;
  $('estFechar').onclick = () => j.close();
  j.addEventListener('click', (e) => e.target === j && j.close());
  campo.onchange = () => {
    receberArquivos([...campo.files]);
    campo.value = ''; // o navegador também larga o arquivo
  };
  for (const t of ['dragover', 'dragleave', 'drop'])
    solta.addEventListener(t, (e) => {
      e.preventDefault();
      solta.classList.toggle('sobre', t === 'dragover');
      if (t === 'drop') receberArquivos([...e.dataTransfer.files]);
    });
  j.addEventListener('click', (e) => {
    const tirar = e.target.closest('[data-est-tirar]')?.dataset.estTirar;
    const esquecer = e.target.closest('[data-est-esquecer]')?.dataset.estEsquecer;
    if (tirar) {
      if (atual?.id === tirar) atual.controle.abort();
      else {
        fila.splice(0, fila.length, ...fila.filter((x) => x.id !== tirar));
        desenharFila();
      }
    } else if (esquecer) {
      const m = estado.conhecimento.materiais.find((x) => x.id === esquecer);
      if (confirm(`Esquecer o que a equipe aprendeu com "${m.nome}"?`)) mudou(estado.conhecimento.materiais.filter((x) => x !== m));
    }
  });
  window.addEventListener('beforeunload', (e) => atual && e.preventDefault()); // sair no meio perde a leitura
}
