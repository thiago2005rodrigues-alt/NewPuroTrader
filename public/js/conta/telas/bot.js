// Tela Bot: regras, estado e registro de decisões.
import { $, esc, BRT } from '../../comum/util.js';
import { normalizeBot } from '../bot.js';
import { dados, moduloLigado, save } from '../estado.js';

const BOT_CAMPOS = [
  ['pontuacaoMin', 'Força do sinal mínima (0 a 100; 25 = moderada, 50 = forte)', 'number', '1'],
  ['rrMin', 'Alvo mínimo em vezes o risco (1,5 = ganhar R$ 1,50 para cada R$ 1 arriscado)', 'number', '0.1'],
  ['riscoPct', 'Risco por operação (%)', 'number', '0.1'],
  ['maxPosicoes', 'Máximo de posições e ordens', 'number', '1'],
  ['horaInicio', 'Começa às (Brasília)', 'time', null],
  ['horaFim', 'Para às (Brasília)', 'time', null],
  ['pausaAposPerdas', 'Pausar após N perdas seguidas', 'number', '1'],
  ['perdaDiariaMaxPct', 'Perda diária máxima (%)', 'number', '0.1'],
];

export function renderBot() {
  const el = $('botView');
  if (!el) return;
  const cfg = normalizeBot(dados.bot.cfg);
  el.innerHTML = `${!moduloLigado('conta') ? '<p class="warn-box">O bot precisa da Conta demo ligada.</p>' : ''}
    <div class="ph-grid">
      <form id="botCfg" class="ph" novalidate><h2>Regras do bot</h2>
        <div class="risk-grid">${BOT_CAMPOS.map(([k, label, type, step]) => `<label>${label}<input name="${k}" type="${type}" ${step ? `step="${step}"` : ''} value="${esc(cfg[k])}" /></label>`).join('')}</div>
        <label class="tg" style="margin-top:8px"><input type="checkbox" name="soRegrasAtivas" ${cfg.soRegrasAtivas ? 'checked' : ''} /> Só entra se uma regra de estudo ativa confirmar</label>
        <p class="muted small">Entra só no cenário favorecido e não bloqueado. Funciona apenas com esta página aberta, no ativo que está na tela.</p>
        <button class="btn" type="submit" style="margin-top:8px">Salvar regras</button>
      </form>
      <div class="ph"><h2>Estado</h2><dl class="ph-dl"><div><dt>Modo</dt><dd>Somente conta demo, nunca ordem real</dd></div><div><dt>Agora</dt><dd>${moduloLigado('bot') ? (moduloLigado('conta') ? 'Ligado e observando' : 'Ligado, mas a conta demo está desligada') : 'Desligado'}</dd></div><div><dt>Última decisão</dt><dd>${esc(dados.bot.log[0]?.texto || '—')}</dd></div></dl></div>
    </div>
    <div class="ph wide"><h2>Registro de decisões</h2>${
      dados.bot.log.length
        ? `<div class="tbl-wrap" tabindex="0" role="region" aria-label="Tabela (role para os lados se precisar)"><table class="tbl"><thead><tr><th>Quando</th><th>Ativo</th><th>Decisão e porquê</th></tr></thead><tbody>${dados.bot.log
            .slice(0, 100)
            .map(
              (l) =>
                `<tr><td>${new Intl.DateTimeFormat('pt-BR', { timeZone: BRT, dateStyle: 'short', timeStyle: 'short' }).format(new Date(l.t))}</td><td>${esc(l.symbol)} ${esc(l.tf)}</td><td class="${l.entrou ? 'up' : ''}">${esc(l.texto)}</td></tr>`,
            )
            .join('')}</tbody></table></div>`
        : '<p class="empty">O bot ainda não registrou nenhuma decisão.</p>'
    }</div>`;
  $('botCfg').onsubmit = (e) => {
    e.preventDefault();
    const f = e.target;
    dados.bot.cfg = normalizeBot({
      ...Object.fromEntries(BOT_CAMPOS.map(([k]) => [k, f[k].value])),
      soRegrasAtivas: f.soRegrasAtivas.checked,
    });
    save('bot');
    renderBot();
  };
}
