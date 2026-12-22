// Painel do bot: semáforo "Operar agora", viés, risco, cenário favorecido, regras e eventos.
import { proximosEventos, semaforo, forcaSinal, riscoCenario, viesFrase } from '../comum/explica.js';
import { $, esc, BRT } from '../comum/util.js';
import { app, mesa, contaEmUso } from './estado.js';

// ---------- painel do bot ----------
const SEMAFORO_ICON = { sim: '●', esperar: '●', nao: '●' };

const abertos = new Set(); // detalhes que você abriu continuam abertos quando a análise muda
const aberto = (k) => (abertos.has(k) ? 'open' : '');

export function renderBotPanel() {
  if (!app || !$('botPanelBody')) return;
  const s = app.state.snap;
  const a = s?.analysis;
  if (!a?.pronto) {
    $('botPanelBody').innerHTML = '<div class="skel skel-line"></div><div class="skel skel-block"></div>';
    return;
  }
  const classe = app.asset()?.classe || 'fx';
  // calendário econômico real quando a fonte respondeu; senão, as janelas fixas de horário
  const cal = app.state.calendario;
  const agora = Date.now();
  const eventos = cal?.fonte
    ? (cal.eventos || [])
        .filter((e) => e.t >= agora && e.t <= agora + 24 * 3600e3)
        .map((e) => ({ curto: `${e.pais} ${e.titulo}`, emMin: Math.round((e.t - agora) / 60e3), impacto: e.impacto, previsao: e.previsao }))
    : proximosEventos(new Date(), { horas: 6, classe });
  const eventosSem = eventos.filter((e) => !e.impacto || e.impacto === 'alto');
  const sem = semaforo({ analise: a, mercado: s.status?.mercado, eventos: eventosSem, simulado: s.status?.simulado });
  mesa.semaforo = sem;
  const forca = forcaSinal(a.confluencia.score);
  const fav = a.cenarios.find((c) => c.favorecido && c.entrada != null);
  const risco = fav ? riscoCenario(fav, a.atr) : null;
  const regras = (a.confluencia.fatores || []).filter((f) => f.regra);
  const obs = a.regras?.observacoes || [];
  const alto = (app.state.newsAlto || []).slice(0, 2);
  const bot = contaEmUso()?.mesaDados?.().botLog?.[0];
  const botOn = app.moduleOn('bot');
  $('botPanelBody').innerHTML = `
    <div class="semaforo" data-s="${sem.estado}" role="status"><span class="sem-dot" aria-hidden="true">${SEMAFORO_ICON[sem.estado]}</span><div><b>Operar agora: ${esc(sem.texto.toLowerCase())}</b><p>${esc(sem.motivo)}</p></div></div>
    <dl class="bp-facts">
      <div><dt>Viés</dt><dd class="${a.confluencia.vies === 'comprador' ? 'up' : a.confluencia.vies === 'vendedor' ? 'down' : ''}">${esc(viesFrase(a.confluencia.vies, a.confluencia.score).replace(/^./, (c) => c.toUpperCase()))}</dd></div>
      <div><dt>Força do sinal</dt><dd><span class="forca" data-n="${forca.nivel}">${forca.nivel}</span> <small class="num muted">${forca.n}</small></dd></div>
      <div><dt>Risco do favorecido</dt><dd>${risco ? `<span class="risk-tag" data-r="${risco.nivel}">${risco.nivel}</span>` : '—'}</dd></div>
    </dl>
    <details data-bp="plano" ${aberto('plano')}><summary>Plano e motivos</summary>
    ${fav ? `<div class="bp-scn"><b>${esc(fav.titulo)}</b><p>${esc(fav.gatilho)}</p><p class="muted">${esc(fav.invalidacao || '')}</p><p class="num small">Entrada ${app.fmtPrice(app.state.symbol, fav.entrada)} · stop ${app.fmtPrice(app.state.symbol, fav.stop)} · alvo ${app.fmtPrice(app.state.symbol, fav.alvo)}</p></div>` : '<p class="muted small">Sem cenário favorecido com entrada agora.</p>'}
    <h3>Regras de estudo</h3>
    ${regras.length || obs.length ? `<ul class="bp-list">${regras.map((f) => `<li><b class="${f.peso > 0 ? 'up' : 'down'}">${f.peso > 0 ? '+' : '−'}${Math.abs(f.peso)}</b> ${esc(f.texto)} <a href="/admin#/estudos?q=${encodeURIComponent(f.regra)}" target="_blank" rel="noopener">ver a fonte</a></li>`).join('')}${obs.map((o) => `<li><span class="muted">em teste:</span> ${esc(o.texto)} <a href="/admin#/estudos?q=${encodeURIComponent(o.regra)}" target="_blank" rel="noopener">ver a fonte</a></li>`).join('')}</ul>` : '<p class="muted small">Nenhuma regra disparou nesta vela.</p>'}
    </details>
    <details data-bp="eventos" ${aberto('eventos')}><summary>Eventos de alto impacto${eventos.length ? ` <small class="num">${eventos.length}</small>` : ''}</summary>
    <p class="muted small">Fonte: ${cal?.fonte ? `calendário ${esc(cal.fonte)}` : 'horários fixos'}</p>
    ${
      eventos.length || alto.length
        ? `<ul class="bp-list">${eventos
            .slice(0, 6)
            .map(
              (e) =>
                `<li><span class="imp" role="img" data-i="${esc(e.impacto || 'alto')}" aria-label="impacto ${e.impacto === 'medio' ? 'médio' : 'alto'}"></span>${esc(e.curto)} em ${e.emMin < 60 ? `${e.emMin} min` : e.emMin < 1440 ? `${Math.floor(e.emMin / 60)} h ${String(e.emMin % 60).padStart(2, '0')}` : `${Math.floor(e.emMin / 1440)} d`}${e.previsao ? ` <span class="muted">(prev. ${esc(e.previsao)})</span>` : ''}</li>`,
            )
            .join('')}${alto.map((n) => `<li>Notícia: ${esc(n.titulo.slice(0, 80))}</li>`).join('')}</ul>`
        : `<p class="muted small">Nada de alto impacto nas próximas ${cal?.fonte ? '24' : '6'} horas.</p>`
    }${cal?.erro ? `<p class="muted small">${esc(cal.erro)}</p>` : ''}
    </details>
    <div class="bp-auto">
      <button type="button" class="switch" id="botSwitchMesa" aria-pressed="${botOn}"><span class="knob" aria-hidden="true"></span><span class="sw-label">Bot automático: ${botOn ? 'ligado' : 'desligado'}</span></button>
      <p class="small muted">${bot ? `Última decisão (${new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: BRT }).format(new Date(bot.t))}): ${esc(bot.texto)}` : 'Só na conta demo, com a página aberta. Ainda sem decisões.'}</p>
    </div>`;
  $('botPanelBody')
    .querySelectorAll('details')
    .forEach((d) => (d.ontoggle = () => abertos[d.open ? 'add' : 'delete'](d.dataset.bp)));
  $('botSwitchMesa').onclick = () => {
    const novo = !app.moduleOn('bot');
    app.setModule('bot', novo);
    if (novo && !app.moduleOn('conta')) app.setModule('conta', true);
    renderBotPanel();
  };
  app.refreshInfo();
}
