// O prédio: elevador entre os andares, recepção (chaves de cada mercado e área) e a lista da equipe.
import { api } from '../../comum/api.js';
import { $, esc } from '../../comum/util.js';
import { AREAS, graduacao } from '../equipe.js';
import { equipeDoAndar, estado, salvarRecepcao, platCfg, hhmm } from '../estado.js';
import { salvar } from '../guardar.js';
import { PISOS, PREDIO, pisoDo } from '../predio.js';
import { render } from './index.js';
import { setHtml, toast } from './util.js';

// ---------- o edifício: elevador e recepção ----------
export const areaLigada = (ar) =>
  equipeDoAndar()
    .filter((m) => m.area === ar)
    .some((m) => m.ligado !== false);

export function renderPredio(pessoas, pend) {
  const cont = Object.fromEntries(PISOS.map((p) => [p.id, 0]));
  for (const a of pessoas) cont[pisoDo(a)]++;
  const placas = {};
  const botao = (id, num, titulo, cor, ct, cls, aria) =>
    `<li><button type="button" data-piso="${id}" style="--piso:${cor}" aria-current="${estado.piso === id}" aria-label="${esc(aria)}"><span class="nm">${num}</span><span class="tt">${esc(titulo)}</span>${ct ? `<span class="ct ${cls}">${esc(ct)}</span>` : ''}</button></li>`;
  setHtml(
    $('predioLista'),
    botao(PREDIO, '▦', 'Prédio inteiro', '#a6e6ee', '', '', 'Ver o prédio inteiro') +
      PISOS.map((p) => {
        let ct = '';
        let cls = '';
        if (p.id === 'cobertura' && pend) {
          ct = `${pend} esperando`;
          cls = 'alerta';
        }
        if (p.id === 'recepcao' && (estado.desligado || Object.values(estado.mercadoOff).some(Boolean))) {
          ct = estado.desligado ? 'desligado' : 'parcial';
          cls = 'off';
        }
        placas[p.id] = { n: p.id === 'recepcao' ? null : cont[p.id], aviso: ct };
        return botao(p.id, p.num, p.titulo, p.cor, ct, cls, `${p.nome}: ${p.titulo}. ${ct ? `${ct}. ` : ''}${p.desc}`);
      }).join(''),
  );
  estado.cena?.setPlacas(placas);
}

export function irParaPiso(id, { animar = true } = {}) {
  if (id !== PREDIO && !PISOS.some((p) => p.id === id)) return;
  if (estado.cena && animar) estado.cena.irPara(id); // a cena avisa quando chegar (onPiso)
  if (!estado.cena || !animar) aoTrocarPiso(id);
}

export function aoTrocarPiso(id) {
  estado.piso = id;
  $('recepcao').hidden = id !== 'recepcao';
  $('btnPredio').hidden = id === PREDIO;
  $('predio').hidden = id === PREDIO && Boolean(estado.cena); // com o prédio na tela, as placas dos andares já são o elevador
  $('dica').textContent =
    id === PREDIO
      ? 'Clique num andar para entrar · botão direito abre as opções'
      : 'Clique na mesa de alguém para abrir o computador · botão direito abre as opções';
  if (id === 'recepcao') abrirEquipe(false);
  if (id === 'recepcao') renderRecepcao();
  render();
}

// a lista abre só quando é pedida: a cena fica limpa
export function abrirEquipe(abrir = true) {
  $('equipe').hidden = !abrir;
  if (abrir) $('escLista').querySelector('button')?.focus();
}

function anotarRecepcao(texto) {
  estado.recLog.push({ t: Date.now(), texto });
  estado.recLog = estado.recLog.slice(-30);
  salvarRecepcao();
}

async function enviarChave(corpo) {
  if (!estado.modo24h) return true;
  const r = await api('/api/escritorio/head', { method: 'POST', body: { tipo: 'ligar', plat: corpo.plat || estado.plat, ...corpo } });
  if (!r.ok) toast(r.data.erro || 'Não foi possível enviar ao turno 24 h.');
  else toast('Enviado ao turno 24 h (aplica em até 5 min).');
  return r.ok;
}

export async function ligarTudo(valor) {
  if (!(await enviarChave({ alvo: 'tudo', valor }))) return renderRecepcao();
  estado.desligado = !valor;
  anotarRecepcao(
    valor ? 'Você ligou o escritório inteiro.' : 'Você desligou o escritório inteiro. Posições abertas continuam com stop e alvo.',
  );
  salvarRecepcao();
  toast(valor ? 'Escritório ligado.' : 'Escritório desligado. Nenhuma ideia nova até você religar.');
  render();
}

export async function ligarMercado(plat, valor) {
  if (!(await enviarChave({ alvo: 'mercado', plat, valor }))) return renderRecepcao();
  estado.mercadoOff[plat] = !valor;
  anotarRecepcao(`${valor ? 'Ligou' : 'Desligou'} o mercado ${platCfg(plat)?.nome || plat}.`);
  salvarRecepcao();
  render();
}

export async function ligarArea(area, valor) {
  if (!(await enviarChave({ alvo: 'area', area, valor }))) return renderRecepcao();
  for (const eq of Object.values(estado.equipe)) for (const m of eq) if (m.area === area) m.ligado = valor;
  anotarRecepcao(
    `${valor ? 'Ligou' : 'Desligou'} o andar ${AREAS[area].nome}.${!valor && area === 'risco' ? ' Sem o risco, toda ideia sobe para você aprovar.' : ''}${!valor && area === 'research' ? ' Sem o research não sai ideia nova.' : ''}`,
  );
  salvar();
  render();
}

export function renderRecepcao() {
  if (!estado.cfg) return;
  const sw = (id, b, sub, on, attrs) =>
    `<label class="rec-sw"><input type="checkbox" role="switch" ${attrs} ${on ? 'checked' : ''} ${estado.desligado && id !== 'tudo' ? 'disabled' : ''} /><span class="trilho" aria-hidden="true"></span><span><b>${esc(b)}</b><small>${esc(sub)}</small></span></label>`;
  $('recTudo').checked = !estado.desligado;
  $('recTudoTxt').textContent = estado.desligado
    ? 'Desligado: nenhuma ideia nova em nenhum mercado.'
    : 'Ligado: cada mercado e andar abaixo pode ser desligado sozinho.';
  setHtml(
    $('recMercados'),
    estado.cfg.plataformas
      .map((p) => {
        const n = (estado.andares[p.id] || []).length;
        return sw(
          p.id,
          p.nome,
          `${n} traders · ${p.moeda} · ${estado.mercadoOff[p.id] ? 'desligado' : 'ligado'}`,
          !estado.mercadoOff[p.id],
          `data-mercado="${esc(p.id)}"`,
        );
      })
      .join(''),
  );
  const subArea = {
    research: 'Notícias, personalidades, técnico, macro e o debate. Desligado: não sai ideia nova.',
    risco: 'Risco, compliance e controller. Desligado: toda ideia sobe para você.',
    diretoria: 'Estrategista, quant e coach. Desligado: sem estrategista não sai ideia.',
  };
  setHtml(
    $('recAreas'),
    ['research', 'risco', 'diretoria'].map((ar) => sw(ar, AREAS[ar].nome, subArea[ar], areaLigada(ar), `data-area="${ar}"`)).join(''),
  );
  const nota = {
    mt5: 'Ouro, euro, dólar, Nasdaq 100 (CFD) e bitcoin. Suas contas MT5 entram só para leitura pelo EA.',
    b3: 'Mini índice, mini dólar e ações. Cotação com cerca de 15 min de atraso.',
    cripto: 'Cotação da Binance em tempo real, sem chave.',
    nasdaq: 'Ações e ETFs dos EUA no pregão de Nova York.',
  };
  setHtml(
    $('recConectores'),
    estado.cfg.plataformas
      .map((p) => `<li><span class="st">demo</span><b>${esc(p.nome)}</b><small>${esc(nota[p.id] || p.descricao)}</small></li>`)
      .join('') +
      '<li><span class="st bloq">bloqueado</span><b>Conta real em corretora</b><small>Nenhum conector instalado. Só depois da graduação na demo e com a sua dupla confirmação.</small></li>',
  );
  const contas = Object.values(estado.andares).flat();
  const grad = contas.filter((a) => graduacao(a).apto).length;
  const seg = [
    ['Contas da equipe', 'demo', true],
    ['Ordens em corretora real', 'nunca enviadas', true],
    ['Senhas e chaves', 'só na Vercel e no GitHub', true],
    ['Login do site', estado.authAtivo ? 'ativo' : 'aberto (sem login)', estado.authAtivo],
    ['Turno 24 h', estado.modo24h ? 'ligado' : 'só com a página aberta', estado.modo24h],
    ['Graduados para o real', `${grad} de ${contas.length}`, grad > 0],
  ];
  setHtml($('recSeg'), seg.map(([k, v, ok]) => `<li><span>${esc(k)}</span><b class="${ok ? 'ok' : 'nao'}">${esc(v)}</b></li>`).join(''));
  const decis = Object.entries(estado.ideias).flatMap(([p, li]) =>
    (li || [])
      .filter((i) => i.status && i.status !== 'descartada')
      .map((i) => ({
        t: i.t,
        texto: `${platCfg(p)?.nome || p}: ${i.lado} ${i.symbol} · ${i.status}${i.motivoFinal ? ` (${i.motivoFinal})` : ''}`,
      })),
  );
  const log = [...estado.recLog, ...decis].sort((a, b) => b.t - a.t).slice(0, 10);
  setHtml($('recLog'), log.map((l) => `<li><time>${hhmm(l.t)}</time>${esc(l.texto)}</li>`).join('') || '<li>Nada registrado ainda.</li>');
}
