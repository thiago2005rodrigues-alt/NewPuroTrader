// Relógio das sessões de mercado, em horário de Brasília.
import { BRT, esc, $ } from '../comum/util.js';
import { state, plat, timeFmt, store } from './estado.js';

// ---------- relógio de sessões (horário de Brasília) ----------
function tzOffsetMin(tz, date) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
      .formatToParts(date)
      .map((x) => [x.type, x.value]),
  );
  return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - date.getTime()) / 60000);
}

export function renderClock(mercado) {
  const now = new Date();
  const brt = tzOffsetMin(BRT, now);
  const pct = (m) => `${(((m % 1440) + 1440) % 1440) / 14.4}%`;
  const defs = state.cfg.sessoes.filter((s) => plat().sessoes.includes(s.id));
  const parts = [];
  defs.forEach((s, lane) => {
    const start = (((s.abre - tzOffsetMin(s.tz, now) + brt) % 1440) + 1440) % 1440;
    const len = s.fecha - s.abre;
    const on = mercado?.sessions?.find((x) => x.id === s.id)?.ativa ? ' on' : '';
    const top = lane * 11 + 3;
    const pieces =
      start + len > 1440
        ? [
            [start, 1440 - start],
            [0, start + len - 1440],
          ]
        : [[start, len]];
    parts.push(`<span class="track" style="top:${top}px"></span>`);
    pieces.forEach(([a, l]) => parts.push(`<span class="seg-s${on}" style="top:${top}px;left:${pct(a)};width:${l / 14.4}%"></span>`));
    const hh = (m) => `${Math.floor(m / 60) % 24}h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`;
    const center = (start + len / 2) % 1440;
    const pos = start + len <= 1440 && center < 720 ? `left:calc(${pct(start + len)} + 4px)` : `right:calc(${100 - start / 14.4}% + 4px)`;
    parts.push(`<span class="lbl${on}" style="top:${top - 2}px;${pos}">${esc(s.nome)} ${hh(start)}–${hh(start + len)}</span>`);
  });
  const nowMin = (((now.getUTCHours() * 60 + now.getUTCMinutes() + brt) % 1440) + 1440) % 1440;
  const ativas = (mercado?.sessions || []).filter((s) => s.ativa && plat().sessoes.includes(s.id)).map((s) => s.nome);
  const ev = mercado?.eventos?.[0];
  $('clockSum').innerHTML =
    `<b>${timeFmt.format(now)}</b> · ${ativas.length ? `Abertas: ${esc(ativas.join(', '))}` : 'Nenhuma sessão desta plataforma aberta'}${ev ? ` · <span class="warn-t">${esc(ev.replace(/:.*$/, ''))}</span>` : mercado?.aberto === false ? ' · <span class="muted">mercado fechado</span>' : ''}`;
  const clock = $('clock');
  clock.style.height = `${defs.length * 11 + 16}px`;
  clock.setAttribute(
    'aria-label',
    `Sessões em horário de Brasília. Agora ${timeFmt.format(now)}. ${ativas.length ? `Abertas: ${ativas.join(', ')}.` : 'Nenhuma sessão desta plataforma aberta.'}`,
  );
  clock.innerHTML = `${parts.join('')}<span class="now" style="left:${pct(nowMin)};height:${defs.length * 11 + 1}px"></span><span class="hours" aria-hidden="true" style="top:${defs.length * 11 + 3}px"><span>0h</span><span>6h</span><span>12h</span><span>18h</span><span>24h</span></span>`;
}

// faixa fina das sessões: recolhida por padrão, lembra a escolha
export function setupClockToggle() {
  const b = $('clockToggle');
  const apply = (open) => {
    b.setAttribute('aria-expanded', String(open));
    $('clockBody').hidden = !open;
  };
  apply(store.getItem('npt-clock-open') === '1');
  b.onclick = () => {
    const open = b.getAttribute('aria-expanded') !== 'true';
    store.setItem('npt-clock-open', open ? '1' : '0');
    apply(open);
  };
}
