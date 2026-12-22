// Música ambiente (lo-fi gerado na hora com Web Audio, sem arquivo) e efeitos curtos.
// Tudo começa desligado: o navegador só toca som depois de um clique do usuário.
export function criarSom() {
  let ctx = null;
  let master = null;
  let tocando = false;
  let efeitosOn = false;
  let timer = null;
  let passo = 0;
  try {
    efeitosOn = localStorage.getItem('npt-esc-efeitos') === '1';
  } catch {}

  const garantir = () => {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.16;
      const filtro = ctx.createBiquadFilter();
      filtro.type = 'lowpass';
      filtro.frequency.value = 2400;
      master.connect(filtro).connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  };

  const nota = (freq, t, dur, { tipo = 'triangle', vol = 0.2, ataque = 0.02 } = {}) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = tipo;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + ataque);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + dur + 0.05);
  };
  const ruido = (t, dur, vol, freq) => {
    const buf = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const s = ctx.createBufferSource();
    s.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = vol;
    s.connect(f).connect(g).connect(master);
    s.start(t);
  };

  // Am7 - Fmaj7 - Cmaj7 - G6, 78 bpm
  const ACORDES = [
    [220, 261.6, 329.6, 392],
    [174.6, 220, 261.6, 329.6],
    [130.8, 164.8, 196, 246.9],
    [196, 246.9, 293.7, 329.6],
  ];
  const BPM = 78;
  const beat = 60 / BPM;
  function compasso() {
    const t = ctx.currentTime + 0.05;
    const ac = ACORDES[passo % ACORDES.length];
    for (const f of ac) nota(f, t, beat * 4, { tipo: 'sine', vol: 0.07, ataque: 0.4 });
    nota(ac[0] / 2, t, beat * 1.8, { tipo: 'triangle', vol: 0.12 });
    nota(ac[0] / 2, t + beat * 2, beat * 1.8, { tipo: 'triangle', vol: 0.1 });
    for (let i = 0; i < 4; i++) {
      // bumbo suave e chimbal
      if (i % 2 === 0) nota(60, t + i * beat, 0.25, { tipo: 'sine', vol: 0.18, ataque: 0.005 });
      ruido(t + i * beat + beat / 2, 0.06, 0.05, 6000);
    }
    // melodia esparsa
    if (passo % 2 === 1) nota(ac[3] * 2, t + beat * 2.5, beat, { tipo: 'sine', vol: 0.05 });
    passo++;
  }

  return {
    tocando: () => tocando,
    efeitosLigados: () => efeitosOn,
    musica(on) {
      if (on && !garantir()) return false;
      tocando = on;
      clearInterval(timer);
      if (on) {
        compasso();
        timer = setInterval(compasso, beat * 4 * 1000);
      }
      return tocando;
    },
    efeitos(on) {
      efeitosOn = on;
      try {
        localStorage.setItem('npt-esc-efeitos', on ? '1' : '0');
      } catch {}
      if (on && garantir()) nota(880, ctx.currentTime + 0.01, 0.15, { vol: 0.12 });
      return efeitosOn;
    },
    efeito(tipo) {
      if (!efeitosOn || !garantir()) return;
      const t = ctx.currentTime + 0.01;
      if (tipo === 'ganho') {
        nota(1318.5, t, 0.18, { tipo: 'square', vol: 0.06 });
        nota(1975.5, t + 0.08, 0.35, { tipo: 'square', vol: 0.06 });
      } else if (tipo === 'perda') {
        nota(220, t, 0.3, { tipo: 'sawtooth', vol: 0.05 });
        nota(164.8, t + 0.12, 0.35, { tipo: 'sawtooth', vol: 0.05 });
      } else nota(660, t, 0.12, { tipo: 'triangle', vol: 0.08 });
    },
  };
}
