// Alertas de preço com som e notificação.
import { $, esc } from '../comum/util.js';
import { guardado, app, save } from './estado.js';

export function renderAlerts() {
  const list = guardado.alerts[app.state.symbol] || [];
  app.chart.setAlerts(list.map((a) => a.preco));
  $('alertList').innerHTML = list
    .map(
      (a, i) =>
        `<span class="al">${a.direcao === 'acima' ? '▲' : '▼'} ${esc(app.fmtPrice(app.state.symbol, a.preco))}<button type="button" data-i="${i}" aria-label="Apagar alerta em ${esc(app.fmtPrice(app.state.symbol, a.preco))}">×</button></span>`,
    )
    .join('');
  $('alertList')
    .querySelectorAll('button')
    .forEach(
      (b) =>
        (b.onclick = () => {
          list.splice(+b.dataset.i, 1);
          save('alertas', guardado.alerts);
          renderAlerts();
        }),
    );
}

export function criarAlerta(v) {
  const preco = app.state.snap?.candles?.at(-1)?.c;
  if (!(v > 0) || preco == null) return;
  const list = guardado.alerts[app.state.symbol] || [];
  list.push({ preco: v, direcao: v >= preco ? 'acima' : 'abaixo', criado: Date.now() });
  guardado.alerts[app.state.symbol] = list.slice(-10);
  save('alertas', guardado.alerts);
  if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
  renderAlerts();
}

// som curto sem arquivo (Web Audio)
function beep() {
  try {
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.25, ac.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.5);
    o.connect(g).connect(ac.destination);
    o.start();
    o.stop(ac.currentTime + 0.55);
  } catch {
    // sem áudio: segue só com a notificação
  }
}

// Confere os alertas a cada preço novo (só com cotação real)
export function checkAlerts(preco) {
  if (!app || preco == null || app.state.snap?.status?.simulado) return;
  const list = guardado.alerts[app.state.symbol];
  if (!list?.length) return;
  const disparados = list.filter((a) => (a.direcao === 'acima' ? preco >= a.preco : preco <= a.preco));
  if (!disparados.length) return;
  guardado.alerts[app.state.symbol] = list.filter((a) => !disparados.includes(a));
  save('alertas', guardado.alerts);
  for (const a of disparados) {
    const txt = `Alerta: ${app.state.symbol} chegou em ${app.fmtPrice(app.state.symbol, a.preco)}.`;
    app.addMsg(txt, 'ia');
    beep();
    if ('Notification' in window && Notification.permission === 'granted')
      new Notification('newpurotrader', { body: txt, icon: '/assets/icon-192.png' });
  }
  renderAlerts();
}
