// Chat ao vivo e o botão da narração por voz.
import { api } from '../comum/api.js';
import { $, esc } from '../comum/util.js';
import { handleUnauthorized } from './aovivo.js';
import { narrator, state, timeSecFmt } from './estado.js';

export function renderVoiceBtn() {
  const b = $('voiceBtn');
  b.setAttribute('aria-pressed', String(narrator.on));
  $('voiceLabel').textContent = narrator.on ? 'Narração ligada' : 'Narração desligada';
  b.setAttribute('aria-label', narrator.on ? 'Narração ligada, clique para desligar' : 'Narração desligada, clique para ligar');
  $('chatMode').textContent = narrator.on ? 'Voz e texto' : 'Só texto';
  if (!narrator.supported) {
    b.disabled = true;
    b.title = 'Este navegador não tem síntese de voz. O chat continua funcionando.';
  }
}

export function addMsg(texto, who = 'ia', t = Date.now(), speak = true, importante = false) {
  if (!state.power) return;
  const log = $('chatLog');
  log.querySelector('.empty')?.remove();
  const d = document.createElement('div');
  d.className = `msg ${who}`;
  d.innerHTML = `<time datetime="${new Date(t).toISOString()}">${who === 'user' ? 'Você · ' : ''}${timeSecFmt.format(new Date(t))}</time>${esc(texto)}`;
  log.append(d);
  while (log.children.length > 120) log.firstChild.remove();
  log.scrollTop = log.scrollHeight;
  if (importante) d.classList.add('hermes');
  if (who === 'ia' && speak) narrator.speak(texto, { importante });
}

export async function onChat(e) {
  e.preventDefault();
  const input = $('chatInput');
  const q = input.value.trim();
  if (!q) return input.focus();
  if (!state.power) return;
  input.value = '';
  addMsg(q, 'user');
  state.history.push({ role: 'user', texto: q });
  try {
    const r = await api('/api/chat', {
      method: 'POST',
      body: { pergunta: q, symbol: state.symbol, tf: state.tf, historico: state.history.slice(-6) },
    });
    if (handleUnauthorized(r.status)) return;
    const d = r.data;
    const txt = d.texto || d.erro;
    addMsg(txt, 'ia');
    state.history.push({ role: 'assistant', texto: txt });
  } catch (err) {
    addMsg(`A pergunta não chegou ao servidor (${err.message}). Verifique a conexão e envie de novo.`, 'ia', Date.now(), false);
  }
}
