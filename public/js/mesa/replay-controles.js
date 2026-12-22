// Botões e teclas do replay. O motor do replay fica em replay.js.
import { $, BRT } from '../comum/util.js';
import { app, carregarReplay, modReplay, mesa } from './estado.js';

// ---------- replay de mercado ----------
export function setupReplay() {
  const dlg = $('replayDlg');
  $('replayBtn').onclick = () => {
    const cs = app.state.snap?.candles || [];
    const dia = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: BRT }).format(new Date(t * 1000));
    const dias = [...new Set(cs.slice(60, -1).map((c) => dia(c.t)))];
    const hoje = dia(Date.now() / 1000);
    $('rpDia').innerHTML = dias.length
      ? dias
          .reverse()
          .map(
            (d) =>
              `<option value="${d}">${new Date(`${d}T12:00:00Z`).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short' })}${d === hoje ? ' (hoje)' : ''}</option>`,
          )
          .join('')
      : '<option value="">Sem dias disponíveis</option>';
    const ontem = dias.find((d) => d !== hoje);
    if (ontem) $('rpDia').value = ontem;
    dlg.showModal();
  };
  $('replayForm').addEventListener('submit', async (e) => {
    if (e.submitter?.value !== 'ok') return;
    const f = e.target;
    try {
      await carregarReplay();
      modReplay.setVelocidade(Number(f.vel.value) || 1);
      await modReplay.iniciar(app, { dia: f.dia.value || null });
      app.toast('Replay começou. Espaço toca ou pausa, → avança uma vela.', 'info');
    } catch (err) {
      app.toast(err.message, 'down');
    }
  });
  $('rpPlay').onclick = () => (modReplay.estado().timer ? modReplay.pausar() : modReplay.tocar());
  $('rpStep').onclick = () => modReplay.passo(1);
  $('rpBack').onclick = () => modReplay.sair();
  $('rpVel').onchange = (e) => modReplay.setVelocidade(Number(e.target.value));
  document.addEventListener('keydown', (e) => {
    if (
      !modReplay?.ativo() ||
      app.state.view !== 'mesa' ||
      ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName) ||
      document.querySelector('dialog[open]')
    )
      return;
    if (e.key === ' ') {
      e.preventDefault();
      modReplay.estado().timer ? modReplay.pausar() : modReplay.tocar();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      modReplay.passo(1);
    }
  });
}

export function onReplay(on) {
  $('replayBar').hidden = !on;
  $('mesa').classList.toggle('em-replay', on);
  mesa.boleta = null;
  mesa.desenhar = false;
  requestAnimationFrame(() => app.chart.resize());
}

export const sairReplay = (o) => modReplay?.sair(o);
