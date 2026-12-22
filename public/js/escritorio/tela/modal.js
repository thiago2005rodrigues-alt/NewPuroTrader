// Abre e fecha a Caixa do Head e o Radar.
import { $ } from '../../comum/util.js';
import { renderCaixa } from './caixa.js';
import { renderRadar } from './radar.js';

export function abrirModal(id) {
  $(id).hidden = false;
  if (id === 'caixa') renderCaixa();
  if (id === 'radar') renderRadar();
  $(id).querySelector('.esc-x').focus();
}

export function fecharModal(id) {
  $(id).hidden = true;
  $(id === 'caixa' ? 'btnHead' : 'btnRadar').focus();
}
