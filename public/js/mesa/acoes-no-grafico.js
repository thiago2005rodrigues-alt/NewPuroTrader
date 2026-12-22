// Botões Fechar e Zero a zero na linha da posição, direto no gráfico.
import { $, esc } from '../comum/util.js';
import { app, contaEmUso } from './estado.js';
import { renderGaveta } from './gaveta.js';

// botões Fechar e Zero a zero na linha da posição, direto no gráfico
export function posicionarAcoes({ y, lo, hi, mainH }) {
  const box = $('posAcoes');
  if (!box) return;
  if (app.state.view !== 'mesa' || !contaEmUso()) {
    if (box.innerHTML) box.innerHTML = '';
    return;
  }
  const ps = contaEmUso()
    .mesaDados()
    .posicoes.filter((p) => p.symbol === app.state.symbol);
  const html = ps
    .filter((p) => p.entrada >= lo && p.entrada <= hi)
    .map((p) => {
      const top = Math.max(4, Math.min(mainH - 24, y(p.entrada) - 11));
      return `<div class="pos-acao" style="top:${Math.round(top)}px"><button type="button" class="mini" data-pa="be" data-id="${p.id}" ${p.stop === p.entrada ? 'disabled' : ''} aria-label="Mover o stop de ${esc(p.symbol)} para zero a zero">Zero a zero</button><button type="button" class="mini danger" data-pa="fechar" data-id="${p.id}" aria-label="Fechar a posição de ${esc(p.symbol)}">Fechar</button></div>`;
    })
    .join('');
  if (box.innerHTML !== html) box.innerHTML = html;
}

export function bindAcoesNoGrafico() {
  $('posAcoes').addEventListener('click', (e) => {
    const b = e.target.closest('[data-pa]');
    if (!b) return;
    try {
      if (b.dataset.pa === 'fechar') contaEmUso().fecharPos(b.dataset.id);
      else contaEmUso().zeroAZero(b.dataset.id);
      renderGaveta();
    } catch (err) {
      app.toast(err.message, 'down');
    }
  });
}
