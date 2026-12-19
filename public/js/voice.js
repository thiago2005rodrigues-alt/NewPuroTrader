// Voz do narrador (Web Speech API do navegador). Desligada = modo chat (só texto).
export class Narrator {
  constructor() {
    this.on = localStorage.getItem('npt-voice') === '1';
    this.queue = [];
    this.voice = null;
    this.supported = 'speechSynthesis' in window;
    if (this.supported) {
      const pick = () => {
        const vs = speechSynthesis.getVoices();
        this.voice = vs.find((v) => v.lang === 'pt-BR' && /google|luciana|francisca|natural/i.test(v.name)) || vs.find((v) => v.lang?.startsWith('pt')) || null;
      };
      pick();
      speechSynthesis.onvoiceschanged = pick;
    }
  }

  toggle() {
    this.on = !this.on;
    localStorage.setItem('npt-voice', this.on ? '1' : '0');
    if (!this.on && this.supported) speechSynthesis.cancel();
    return this.on;
  }

  // para tudo o que está falando ou na fila, sem mudar a preferência (usado quando o dashboard desliga)
  stop() {
    this.queue = [];
    if (this.supported) speechSynthesis.cancel();
  }

  speak(text) {
    if (!this.on || !this.supported) return;
    // evita fila longa: se o mercado está agitado, fala só as 3 mensagens mais recentes
    if (speechSynthesis.pending || speechSynthesis.speaking) {
      this.queue.push(text);
      this.queue = this.queue.slice(-3);
      return;
    }
    const u = new SpeechSynthesisUtterance(text.replace(/–/g, ' a ').replace(/\//g, ' '));
    u.lang = 'pt-BR';
    if (this.voice) u.voice = this.voice;
    u.rate = 1.05;
    u.onend = () => {
      const next = this.queue.shift();
      if (next) this.speak(next);
    };
    speechSynthesis.speak(u);
  }
}
