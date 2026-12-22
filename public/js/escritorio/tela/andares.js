// Abas de mercado (MT5, B3, Cripto, Nasdaq).
import { $, esc } from '../../comum/util.js';
import { estado, platCfg, store } from '../estado.js';
import { ciclo } from '../motor.js';
import { render } from './index.js';

export function renderAndares() {
  const nums = { mt5: '01', b3: '02', cripto: '03', nasdaq: '04' };
  $('andares').innerHTML = estado.cfg.plataformas
    .map(
      (p, i) =>
        `<button type="button" data-andar="${esc(p.id)}" aria-pressed="${p.id === estado.plat}"><span class="num">${nums[p.id] || String(i + 1).padStart(2, '0')}</span><span><b>${esc(p.nome)}</b><small>${(estado.andares[p.id] || []).length} traders + ${(estado.equipe[p.id] || []).length} · ${esc(p.moeda)}</small></span></button>`,
    )
    .join('');
}

export function trocarAndar(p) {
  if (!platCfg(p)) return;
  estado.plat = p;
  store.setItem('npt-esc-andar', p);
  estado.aberto = null;
  $('painel').hidden = true;
  estado.simulado = false;
  renderAndares();
  render();
  ciclo();
}
