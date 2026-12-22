// Menus do botão direito do Escritório: no funcionário, no andar e no resto da tela (o mesmo do botão "Mais").
import { abrirMenu, pontoDoEvento } from '../../comum/menu-contexto.js';
import { $ } from '../../comum/util.js';
import { MAX_AGENTES } from '../agentes.js';
import { AREAS } from '../equipe.js';
import { alertasPendentes, equipeDoAndar, estado, pendentesHead, tradersDoAndar } from '../estado.js';
import { PISOS, PREDIO, pisoDaArea } from '../predio.js';
import { abrirComputador } from './computador.js';
import { abrirEstudo } from './estudo.js';
import { abrirModal } from './modal.js';
import { abrirMural } from './mural.js';
import { contratar, demitir, ligarAgente, mudarAutonomia, zerarConta } from './acoes.js';
import { abrirPainel } from './painel.js';
import { abrirEquipe, areaLigada, irParaPiso, ligarArea, ligarTudo } from './predio.js';
import { baixarFoto, trocarEfeitos, trocarMusica } from './som-e-foto.js';

function menuFuncionario(id) {
  const t = tradersDoAndar().find((x) => x.id === id);
  const p = t || equipeDoAndar().find((x) => x.id === id);
  if (!p) return null;
  const demo = t && t.fonte !== 'mt5';
  return {
    titulo: p.nome,
    itens: [
      { rotulo: 'Abrir o computador', acao: () => abrirComputador(id) },
      { rotulo: 'Ver a ficha', acao: () => abrirPainel(id) },
      { rotulo: 'Ir até a mesa', acao: () => estado.cena?.focar(id) },
      ...(demo
        ? [
            '-',
            { rotulo: 'Pode abrir operações', marcado: t.ligado !== false, acao: () => ligarAgente(t, t.ligado === false) },
            { rotulo: 'Personalizar', acao: () => abrirPainel(id, { personalizar: true }) },
            '-',
            { rotulo: 'Zerar a conta demo', perigo: true, acao: () => zerarConta(t) },
            { rotulo: 'Demitir', perigo: true, acao: () => demitir(t) },
          ]
        : []),
    ],
  };
}

function menuAndar(id) {
  const p = PISOS.find((x) => x.id === id);
  const gente = [...tradersDoAndar().map((a) => [a, a.bancada]), ...equipeDoAndar().map((m) => [m, m.area])]
    .filter(([, area]) => pisoDaArea(area) === id)
    .map(([a]) => a);
  const area = { research: 'research', risco: 'risco', cobertura: 'diretoria' }[id];
  return {
    titulo: `${p.nome} · ${p.titulo}`,
    itens: [
      { rotulo: 'Entrar no andar', acao: () => irParaPiso(id) },
      ...(area
        ? [{ rotulo: `${AREAS[area].nome} trabalhando`, marcado: areaLigada(area), acao: () => ligarArea(area, !areaLigada(area)) }]
        : []),
      ...(id === 'lounge' || !gente.length
        ? []
        : ['-', ...gente.slice(0, 8).map((a) => ({ rotulo: `Computador de ${a.nome}`, acao: () => abrirComputador(a.id) }))]),
    ],
  };
}

function menuGeral() {
  const pend = pendentesHead();
  const alertas = alertasPendentes().length;
  return {
    titulo: 'Escritório',
    itens: [
      estado.piso !== PREDIO && { rotulo: 'Ver o prédio inteiro', acao: () => irParaPiso(PREDIO) },
      { rotulo: 'Resultado do dia', acao: abrirMural },
      { rotulo: `Caixa do Head${pend ? ` (${pend})` : ''}`, acao: () => abrirModal('caixa') },
      { rotulo: `Radar de personalidades${alertas ? ` (${alertas})` : ''}`, acao: () => abrirModal('radar') },
      { rotulo: 'Ensinar a equipe (vídeos e e-books)', acao: abrirEstudo },
      { rotulo: 'Lista da equipe', acao: () => abrirEquipe() },
      { rotulo: 'Contratar trader', desativado: (estado.andares[estado.plat] || []).length >= MAX_AGENTES, acao: contratar },
      '-',
      {
        rotulo: 'Bots decidem tudo na demo',
        marcado: estado.autonomia === 'total',
        acao: () => mudarAutonomia(estado.autonomia === 'total' ? 'manual' : 'total'),
      },
      { rotulo: 'Escritório ligado', marcado: !estado.desligado, acao: () => ligarTudo(estado.desligado) },
      '-',
      { rotulo: 'Música', marcado: estado.som.tocando(), acao: trocarMusica },
      { rotulo: 'Efeitos sonoros', marcado: estado.som.efeitosLigados(), acao: trocarEfeitos },
      { rotulo: 'Salvar foto do escritório', desativado: !estado.cena, acao: baixarFoto },
    ],
  };
}

/** p: { tipo, id } do que está sob o ponteiro (ou null). */
export function menuDaCena(p, e) {
  const m = p?.tipo === 'agente' || p?.tipo === 'computador' ? menuFuncionario(p.id) : p?.tipo === 'andar' ? menuAndar(p.id) : menuGeral();
  if (m) abrirMenu({ ...pontoDoEvento(e), ...m });
}

export const menuDaPagina = (alvo) => {
  const ag = alvo.closest('[data-ag]');
  if (ag) return menuFuncionario(ag.dataset.ag);
  const piso = alvo.closest('[data-piso]')?.dataset.piso;
  if (piso && piso !== PREDIO) return menuAndar(piso);
  return alvo.closest('.esc-modal, .esc-painel, .esc-recepcao, dialog') ? null : menuGeral();
};

export function abrirMais() {
  const r = $('btnMais').getBoundingClientRect();
  abrirMenu({ x: r.right - 260, y: r.bottom + 6, ...menuGeral() });
}
