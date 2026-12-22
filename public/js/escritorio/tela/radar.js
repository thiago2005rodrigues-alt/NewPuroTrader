// Radar de personalidades.
import { api } from '../../comum/api.js';
import { esc, $ } from '../../comum/util.js';
import { estado } from '../estado.js';
import { cardFala } from './caixa.js';
import { pct } from './util.js';

export function renderRadar() {
  const simbolos = [...new Set((estado.andares[estado.plat] || []).map((a) => a.symbol))];
  const agora = simbolos
    .map(
      (sym) =>
        estado.radar[sym]?.agora &&
        `<b>${esc(sym)}</b>: ${estado.radar[sym].agora.vies ? `viés ${esc(estado.radar[sym].agora.vies)}` : 'sem viés'}${estado.radar[sym].agora.demanda ? `, ${esc(estado.radar[sym].agora.demanda.leitura)} (${estado.radar[sym].agora.demanda.compraPct}% nas velas de alta)` : ''}`,
    )
    .filter(Boolean);
  $('radarAgora').innerHTML = agora.length ? `Agora: ${agora.join(' · ')}` : '';
  const todos = simbolos.flatMap((sym) => estado.radar[sym]?.alertas || []);
  const semNoticia = simbolos.every((sym) => estado.radar[sym]?.semNoticias !== false);
  $('radarLista').innerHTML =
    todos.map((a) => cardFala(a)).join('') ||
    `<p class="esc-vazio">${semNoticia ? 'Sem notícias reais carregadas agora (fonte de notícias sem chave ou fora do ar). O histórico abaixo continua disponível.' : 'Nenhuma personalidade citada nas notícias de hoje para os ativos deste andar.'}</p>`;
  const f = $('radarForm');
  if (!f.pessoa.options.length) {
    const pessoas = new Map();
    for (const sym of Object.keys(estado.radar)) for (const p of estado.radar[sym].pessoas || []) pessoas.set(p.id, p);
    f.pessoa.innerHTML = [...pessoas.values()]
      .sort((a, b) => b.falas - a.falas)
      .map((p) => `<option value="${esc(p.id)}">${esc(p.nome)} · ${esc(p.cargo)}</option>`)
      .join('');
    f.symbol.innerHTML = Object.keys(estado.cfg.symbols)
      .map((sym) => `<option>${esc(sym)}</option>`)
      .join('');
    f.symbol.value = simbolos[0] || 'BTC/USD';
    if ([...f.pessoa.options].some((o) => o.value === 'musk')) f.pessoa.value = 'musk';
  }
}

export async function verEstudo(pessoa, symbol) {
  $('radarEstudo').innerHTML = '<p class="esc-vazio">Calculando com as velas diárias reais…</p>';
  const r = await api(`/api/personalidades/estudo?pessoa=${encodeURIComponent(pessoa)}&symbol=${encodeURIComponent(symbol)}`);
  if (!r.ok) return ($('radarEstudo').innerHTML = `<p class="esc-vazio">${esc(r.data.erro || 'Erro ao calcular.')}</p>`);
  const e = r.data;
  if (!e.falas.length) return ($('radarEstudo').innerHTML = `<p class="esc-vazio">${esc(e.motivo)}</p>`);
  const linha = (f) =>
    `<tr><td>${new Date(f.data).toLocaleDateString('pt-BR')}</td><td>${esc(f.resumo)}</td><td class="${f.direcao === 'alta' ? 'up' : 'down'}">${esc(f.direcao)}</td>${['d1', 'd7', 'd30'].map((k) => `<td class="${f.reacao?.[k] > 0 ? 'up' : f.reacao?.[k] < 0 ? 'down' : ''}">${f.reacao ? pct(f.reacao[k]) : '—'}</td>`).join('')}</tr>`;
  const res = ['alta', 'baixa']
    .map(
      (d) =>
        e.resumo?.[d] &&
        `<span class="chip ${d === 'alta' ? 'up' : 'down'}">Falas que pesavam para ${d} (${e.resumo[d].n}): 7 dias ${pct(e.resumo[d].d7?.media)}, foi a favor em ${d === 'alta' ? (e.resumo[d].d7?.subiu ?? 0) : (e.resumo[d].d7?.caiu ?? 0)} de ${e.resumo[d].d7?.n ?? 0}</span>`,
    )
    .filter(Boolean)
    .join('');
  $('radarEstudo').innerHTML =
    `${e.motivo ? `<p class="esc-vazio">${esc(e.motivo)}</p>` : ''}<div class="chips" style="margin:8px 0">${res}</div>
    <table class="esc-tabela"><thead><tr><th scope="col">Data</th><th scope="col">O que disse ou fez</th><th scope="col">Pesava para</th><th scope="col">1 dia</th><th scope="col">7 dias</th><th scope="col">30 dias</th></tr></thead><tbody>${e.falas.map(linha).join('')}</tbody></table>
    <p class="esc-vazio">Variação do fechamento do dia anterior à fala. Correlação não é causa: no mesmo dia aconteceram outras coisas.</p>`;
}
