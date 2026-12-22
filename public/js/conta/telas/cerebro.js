// Tela Cérebro: estatística do próprio histórico, sugestões e pareceres.
import { $, esc, quando, LADO } from '../../comum/util.js';
import { stats, suggestions } from '../cerebro.js';
import { app, dados, moduloLigado, fmtPx, pct } from '../estado.js';

export function renderCerebro() {
  const el = $('cerebroView');
  if (!el) return;
  const min = app.state.pub?.motores?.cerebro?.params?.amostraMinima || 30;
  const s = stats(dados.brain, { amostraMinima: min });
  const sug = suggestions(dados.brain, { amostraMinima: min });
  el.innerHTML = `${!moduloLigado('cerebro') ? '<p class="warn-box">O cérebro está desligado: ele não registra novos resultados nem rastreia cenários.</p>' : ''}
    <dl class="cards">
      <div class="kpi"><dt>Projeções registradas</dt><dd>${s.total}</dd></div>
      <div class="kpi"><dt>Acertos</dt><dd>${s.acertos}</dd></div>
      <div class="kpi"><dt>Erros</dt><dd>${s.erros}</dd></div>
      <div class="kpi"><dt>Taxa geral</dt><dd>${pct(s.taxa)}</dd></div>
      <div class="kpi"><dt>Rastreando agora</dt><dd>${dados.brain.virtuais.length}</dd></div>
    </dl>
    <div class="ph wide"><h2>O que o histórico mostra</h2>${sug.length ? `<ul class="ph-list">${sug.map((x) => `<li class="${x.tipo === 'filtrar' ? 'down' : 'up'}">${esc(x.texto)}</li>`).join('')}</ul><p class="muted small" style="margin-top:8px">São sugestões. Nada é aplicado sozinho: para filtrar, crie ou ajuste uma regra em Estudos.</p>` : `<p class="empty">Ainda sem sugestões. Elas aparecem quando um contexto junta pelo menos ${min} resultados e o resultado médio é claramente positivo ou negativo.</p>`}</div>
    <div class="ph wide"><h2>Por contexto</h2>${
      s.porContexto.length
        ? `<div class="tbl-wrap" tabindex="0" role="region" aria-label="Tabela (role para os lados se precisar)"><table class="tbl"><thead><tr><th>Contexto</th><th class="num">Amostra</th><th class="num">Acertos</th><th class="num">Erros</th><th class="num">Taxa</th><th class="num">R médio</th></tr></thead><tbody>${s.porContexto
            .slice(0, 60)
            .map(
              (g) =>
                `<tr><td>${esc(g.nome)}: <b>${esc(g.valor)}</b></td><td class="num">${g.amostra}${g.amostraPequena ? ' <small class="muted">pequena</small>' : ''}</td><td class="num">${g.acertos}</td><td class="num">${g.erros}</td><td class="num">${pct(g.taxa)}</td><td class="num ${g.mediaR > 0 ? 'up' : g.mediaR < 0 ? 'down' : ''}">${g.mediaR == null ? '—' : String(g.mediaR).replace('.', ',')}</td></tr>`,
            )
            .join('')}</tbody></table></div>`
        : '<p class="empty">Nenhum resultado ainda. Ligue o cérebro e deixe o Painel aberto: ele rastreia o cenário favorecido sozinho.</p>'
    }</div>
    ${pareceresHtml()}
    <div class="ph wide"><h2>Limitações</h2><ul class="ph-list">
      <li>É estatística do seu próprio histórico: conta quantas vezes cada contexto deu certo ou errado. Não é uma IA aprendendo sozinha.</li>
      <li>Amostra pequena engana. Com menos de ${min} resultados, trate qualquer taxa como ruído.</li>
      <li>Resultado passado não garante resultado futuro. O mercado muda.</li>
      <li>Stop e alvo na mesma vela contam como erro (pior caso). Dados simulados não entram.</li>
    </ul></div>`;
}

const DESFECHO = { alvo: ['up', 'Alvo'], stop: ['down', 'Stop'], 'não entrou': ['muted', 'Não entrou'] };

function pareceresHtml() {
  const lista = dados.brain.pareceres || [];
  if (!lista.length)
    return '<div class="ph wide"><h2>Pareceres da sua análise</h2><p class="empty">Nenhum parecer ainda. No gráfico, use "Minha análise", marque entrada, stop e alvo e peça o parecer.</p></div>';
  const porV = {};
  for (const p of lista.filter((x) => x.desfecho === 'alvo' || x.desfecho === 'stop')) {
    const g = (porV[p.veredito] ||= { alvo: 0, stop: 0 });
    g[p.desfecho]++;
  }
  const resumo = Object.entries(porV)
    .map(([v, g]) => `${v}: ${g.alvo} no alvo e ${g.stop} no stop`)
    .join(' · ');
  return `<div class="ph wide"><h2>Pareceres da sua análise</h2>${resumo ? `<p class="small">${esc(resumo)}</p>` : ''}
    <div class="tbl-wrap" tabindex="0" role="region" aria-label="Tabela (role para os lados se precisar)"><table class="tbl"><thead><tr><th>Quando</th><th>Ativo</th><th>Lado</th><th class="num">Entrada</th><th class="num">Stop</th><th class="num">Alvo</th><th>Parecer</th><th>Desfecho</th></tr></thead><tbody>
    ${lista
      .slice(0, 30)
      .map((p) => {
        const [cls, txt] = DESFECHO[p.desfecho] || ['muted', 'Em andamento'];
        return `<tr><td>${quando(p.criado)}</td><td translate="no">${esc(p.symbol)} · ${esc(p.tf)}</td><td>${LADO[p.lado]}</td><td class="num">${fmtPx(p.symbol, p.entrada)}</td><td class="num">${fmtPx(p.symbol, p.stop)}</td><td class="num">${fmtPx(p.symbol, p.alvo)}</td><td><span class="verdict-tag" data-v="${esc(p.veredito)}">${esc(p.veredito)}</span></td><td class="${cls}">${txt}${p.r != null && p.desfecho !== 'não entrou' ? ` · ${String(p.r).replace('.', ',')} R` : ''}</td></tr>`;
      })
      .join('')}
    </tbody></table></div></div>`;
}
