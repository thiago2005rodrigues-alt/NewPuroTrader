// Resumo da conta demo no Painel e no topo das telas.
import { $, LADO, esc } from '../../comum/util.js';
import { resultadoDoDia, openResult } from '../demo.js';
import { conta, hojeInicioMs, money, precoAtual } from '../estado.js';

export function renderMini() {
  const acc = conta();
  const dia = resultadoDoDia(acc, hojeInicioMs());
  document.querySelectorAll('[data-conta="saldo"]').forEach((el) => (el.textContent = money(acc.saldo, acc.moeda)));
  document
    .querySelectorAll('[data-conta="dia"]')
    .forEach((el) => ((el.textContent = money(dia, acc.moeda)), (el.className = `num ${dia > 0 ? 'up' : dia < 0 ? 'down' : ''}`)));
  document.querySelectorAll('[data-conta="abertas"]').forEach((el) => (el.textContent = String(acc.posicoes.length)));
  const mini = $('contaMini');
  if (mini)
    mini.innerHTML = acc.posicoes.length
      ? acc.posicoes
          .map((p) => {
            const px = precoAtual(p.symbol);
            const r = px != null ? openResult(p, px) : null;
            return `<div>${LADO[p.lado]} ${esc(p.symbol)} ${r ? `<b class="${r.total >= 0 ? 'up' : 'down'}">${money(r.total, acc.moeda)}</b>` : ''}</div>`;
          })
          .join('')
      : '<span class="muted">Sem posições abertas.</span>';
}
