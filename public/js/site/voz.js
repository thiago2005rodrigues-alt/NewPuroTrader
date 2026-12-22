// Voz do narrador. Resumos importantes tentam a voz ElevenLabs (rota /api/tts, tocada com Web Audio);
// o resto, e qualquer falha (sem chave, limite do dia, erro), usa a voz do navegador. Uma fila só, sem sobrepor falas.
// Desligada = modo chat (só texto).
export class Narrator {
  constructor({ api } = {}) {
    this.api = api;
    this.on = localStorage.getItem('npt-voice') === '1';
    this.queue = [];
    this.busy = false;
    this.voice = null;
    this.premium = null; // null = ainda não perguntou ao servidor (/api/health diz se a ElevenLabs está configurada)
    this.lastRemote = null; // 'elevenlabs' | 'navegador'
    this.audioCtx = null;
    this.source = null;
    this.supported = 'speechSynthesis' in window || 'AudioContext' in window;
    if ('speechSynthesis' in window) {
      const pick = () => {
        const vs = speechSynthesis.getVoices();
        this.voice =
          vs.find((v) => v.lang === 'pt-BR' && /google|luciana|francisca|natural/i.test(v.name)) ||
          vs.find((v) => v.lang?.startsWith('pt')) ||
          null;
      };
      pick();
      speechSynthesis.onvoiceschanged = pick;
    }
  }

  // o navegador só libera áudio depois de um gesto: o clique em "Narração" cria o contexto
  unlock() {
    if (!this.audioCtx && 'AudioContext' in window) this.audioCtx = new AudioContext();
    this.audioCtx?.resume?.().catch(() => {});
  }

  toggle() {
    this.on = !this.on;
    localStorage.setItem('npt-voice', this.on ? '1' : '0');
    if (this.on) this.unlock();
    else this.stop();
    return this.on;
  }

  // para tudo o que está falando ou na fila, sem mudar a preferência (usado quando o dashboard desliga)
  stop() {
    this.queue = [];
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    try {
      this.source?.stop();
    } catch {}
    this.source = null;
    this.busy = false;
  }

  // importante = resumo (vai para a ElevenLabs). Importante entra na frente e descarta falas comuns pendentes.
  speak(text, { importante = false } = {}) {
    if (!this.on || !this.supported || !text) return;
    if (importante) this.queue = [{ text, importante }, ...this.queue.filter((x) => x.importante)];
    else this.queue.push({ text, importante });
    this.queue = this.queue.slice(0, 4);
    this.next();
  }

  async next() {
    if (this.busy) return;
    const item = this.queue.shift();
    if (!item) return;
    this.busy = true;
    try {
      if (item.importante && this.premium === null)
        this.premium = await fetch('/api/health')
          .then((r) => r.json())
          .then((h) => Boolean(h.vozPremium))
          .catch(() => false);
      if (item.importante && this.premium && this.audioCtx && (await this.playRemote(item.text))) this.lastRemote = 'elevenlabs';
      else {
        await this.playLocal(item.text);
        this.lastRemote = 'navegador';
      }
    } catch {
      // segue a fila mesmo com erro
    }
    this.busy = false;
    if (this.on) this.next();
  }

  async playRemote(text) {
    try {
      const r = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-npt': '1' },
        body: JSON.stringify({ texto: text }),
      });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        if (d.motivo === 'sem-chave' || r.status === 503) this.premium = false; // não tenta de novo nesta sessão
        return false;
      }
      const buf = await this.audioCtx.decodeAudioData(await r.arrayBuffer());
      if (!this.on) return true;
      await new Promise((resolve) => {
        const src = this.audioCtx.createBufferSource();
        src.buffer = buf;
        src.connect(this.audioCtx.destination);
        src.onended = resolve;
        this.source = src;
        src.start();
      });
      this.source = null;
      return true;
    } catch {
      return false;
    }
  }

  playLocal(text) {
    if (!('speechSynthesis' in window)) return Promise.resolve();
    return new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance(text.replace(/–/g, ' a ').replace(/\//g, ' '));
      u.lang = 'pt-BR';
      if (this.voice) u.voice = this.voice;
      u.rate = 1.05;
      u.onend = u.onerror = () => resolve();
      speechSynthesis.speak(u);
      setTimeout(resolve, 30000); // nunca trava a fila
    });
  }
}
