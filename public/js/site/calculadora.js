// Calculadora de lote (a conta é feita no servidor: server/engine/risk.js).
import { api } from '../comum/api.js';
import { refreshInfo } from '../comum/baloes.js';
import { rrTexto } from '../comum/explica.js';
import { $, esc } from '../comum/util.js';
import { handleUnauthorized } from './aovivo.js';
import { asset, plat, state } from './estado.js';

// ---------- calculadora ----------
export function renderRiskSpec() {
  const a = asset();
  $('riskSpec').textContent = a.contrato
    ? `${plat().nome}: 1 ${a.contrato.unidade} = ${a.contrato.lote}. Mínimo ${String(a.contrato.loteMin).replace('.', ',')}. O tamanho do contrato muda entre corretoras.`
    : `${a.nome} é um índice e não é negociado diretamente. Use WIN (mini índice) ou BOVA11 (ETF) para calcular posição.`;
}

const PLURAL = { lote: 'lotes', contrato: 'contratos', ação: 'ações', cota: 'cotas' };

export async function onRisk(e) {
  e.preventDefault();
  const body = Object.fromEntries(new FormData(e.target).entries());
  body.symbol = state.symbol;
  body.platform = state.platform;
  const out = $('riskOut');
  out.textContent = 'Calculando…';
  try {
    const r = await api('/api/risk', { method: 'POST', body });
    if (handleUnauthorized(r.status)) return;
    const d = r.data;
    if (d.erro) {
      out.innerHTML = `<span class="warn">${esc(d.erro)}</span>`;
      return;
    }
    const money = (v) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: d.moeda }).format(v);
    const q = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 5 }).format(d.lotes);
    const unit = d.lotes === 1 ? d.unidade : PLURAL[d.unidade] || d.unidade;
    const padrao =
      d.lotesPadrao != null
        ? `<div class="muted">${d.lotesPadrao} lote${d.lotesPadrao === 1 ? '' : 's'} padrão de 100 + ${d.fracionario} no fracionário.</div>`
        : '';
    state.calcResumo = `Último cálculo: ${q} ${unit} de ${state.symbol}, arriscando ${money(d.riscoReal)}${d.rr ? ` (${rrTexto(d.rr, d.moeda)})` : ''}.`;
    refreshInfo();
    out.innerHTML = `<div class="big">${q} ${esc(unit)}</div>${padrao}
       <div class="muted">Risco de ${money(d.riscoReal)} (limite ${money(d.riscoValor)})${d.rr ? `. ${rrTexto(d.rr, d.moeda).replace(/^p/, 'P')}: ganho no alvo de ${money(d.ganhoPotencial)}` : ''}.</div>
       ${d.aviso ? `<p class="warn">${esc(d.aviso)}</p>` : ''}`;
  } catch (err) {
    out.innerHTML = `<span class="warn">Não foi possível calcular (${esc(err.message)}). Tente de novo.</span>`;
  }
}
