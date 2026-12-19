// Entrada animada, tela de acesso (Entrar / Pedir acesso) e vídeo do dia.
const $ = (id) => document.getElementById(id);
export const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// fetch com o cabeçalho anti-CSRF exigido pelo servidor em todo POST
export async function api(path, { method = 'GET', body } = {}) {
  const r = await fetch(path, {
    method,
    headers: method === 'GET' ? {} : { 'content-type': 'application/json', 'x-npt': '1' },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: 'same-origin',
  });
  let data = {};
  try {
    data = await r.json();
  } catch {
    data = {};
  }
  return { ok: r.ok, status: r.status, data };
}

// ---------- entrada ----------
export function playIntro() {
  return new Promise((done) => {
    const el = $('intro');
    if (reduceMotion() || sessionStorage.getItem('npt-intro') === '1') return done();
    sessionStorage.setItem('npt-intro', '1');
    el.hidden = false;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      el.classList.add('leaving');
      setTimeout(() => {
        el.hidden = true;
        el.classList.remove('leaving');
        done();
      }, 350);
    };
    $('introSkip').onclick = finish;
    $('introSkip').focus({ preventScroll: true });
    setTimeout(finish, 2500);
  });
}

// ---------- tela de acesso ----------
export function showAuth({ onLogin }) {
  const screen = $('authScreen');
  screen.hidden = false;
  const tabs = [$('tabLogin'), $('tabSignup')];
  const panels = [$('panelLogin'), $('panelSignup')];
  const select = (i, focus = true) => {
    tabs.forEach((t, j) => {
      t.setAttribute('aria-selected', String(i === j));
      t.tabIndex = i === j ? 0 : -1;
      panels[j].hidden = i !== j;
    });
    if (focus) tabs[i].focus();
    panels[i].querySelector('input')?.focus();
  };
  tabs.forEach((t, i) => {
    t.onclick = () => select(i);
    t.onkeydown = (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') select(i === 0 ? 1 : 0);
    };
  });

  const msg = (form, text, ok = false) => {
    const p = form.querySelector('.auth-msg');
    p.textContent = text;
    p.classList.toggle('ok', ok);
  };
  const busy = (form, on, label) => {
    const b = form.querySelector('button[type=submit]');
    b.disabled = on;
    if (label) b.textContent = label;
  };

  $('panelLogin').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    const nome = f.nome.value.trim();
    if (!nome || !f.senha.value) return msg(f, 'Preencha usuário e senha.');
    busy(f, true, 'Entrando…');
    const r = await api('/api/auth/login', { method: 'POST', body: { nome, senha: f.senha.value } }).catch(() => ({ ok: false, data: { erro: 'Sem conexão com o servidor. Tente de novo.' } }));
    busy(f, false, 'Entrar');
    if (!r.ok) {
      f.senha.value = '';
      return msg(f, r.data.erro || 'Não foi possível entrar.');
    }
    screen.hidden = true;
    onLogin(r.data.usuario);
  };

  $('panelSignup').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    const nome = f.nome.value.trim();
    f.querySelectorAll('input').forEach((i) => i.removeAttribute('aria-invalid'));
    if (!/^[A-Za-z0-9_]{3,20}$/.test(nome)) return (f.nome.setAttribute('aria-invalid', 'true'), f.nome.focus(), msg(f, 'O nome de usuário precisa ter de 3 a 20 caracteres: letras, números ou _.'));
    if (f.senha.value.length < 8) return (f.senha.setAttribute('aria-invalid', 'true'), f.senha.focus(), msg(f, 'A senha precisa ter pelo menos 8 caracteres.'));
    if (f.senha.value !== f.confirmacao.value) return (f.confirmacao.setAttribute('aria-invalid', 'true'), f.confirmacao.focus(), msg(f, 'A confirmação não é igual à senha.'));
    if (!f.aceite.checked) return (f.aceite.focus(), msg(f, 'Para pedir acesso, aceite os termos de uso e o aviso de risco.'));
    busy(f, true, 'Enviando…');
    const r = await api('/api/auth/signup', { method: 'POST', body: { nome, senha: f.senha.value, confirmacao: f.confirmacao.value, aceite: true } }).catch(() => ({ ok: false, data: { erro: 'Sem conexão com o servidor. Tente de novo.' } }));
    busy(f, false, 'Pedir acesso');
    if (!r.ok) return msg(f, r.data.erro || 'Não foi possível enviar o pedido.');
    f.reset();
    msg(f, r.data.mensagem, true);
  };
  select(0, false);
}

// ---------- vídeo do dia (uma vez por dia por usuário) ----------
export async function maybeShowVideo(usuario) {
  const r = await api('/api/video-do-dia').catch(() => null);
  const v = r?.ok ? r.data.video : null;
  if (!v) return;
  const key = `npt-video-${usuario || 'anon'}-${r.data.hoje}`;
  if (localStorage.getItem(key) === v.id) return;

  const dlg = $('videoModal');
  const player = $('videoPlayer');
  const cont = $('videoContinue');
  const sound = $('videoSound');
  const wait = $('videoWait');
  $('videoTitle').textContent = v.titulo;
  player.src = v.url;
  cont.hidden = true;
  sound.hidden = true;
  let timer;
  const showContinue = () => {
    cont.hidden = false;
    wait.textContent = '';
  };
  const close = () => {
    clearInterval(timer);
    localStorage.setItem(key, v.id);
    player.pause();
    player.removeAttribute('src');
    player.load();
    dlg.close();
  };
  cont.onclick = close;
  // Esc só fecha quando o Continuar já apareceu
  dlg.oncancel = (e) => {
    if (cont.hidden) e.preventDefault();
    else close();
  };
  player.onended = showContinue;
  player.onerror = () => {
    wait.textContent = 'O vídeo não carregou.';
    showContinue();
  };
  if (v.pulavel) {
    let s = 5;
    wait.textContent = `Você pode continuar em ${s} s.`;
    timer = setInterval(() => {
      s -= 1;
      if (s <= 0) {
        clearInterval(timer);
        showContinue();
      } else wait.textContent = `Você pode continuar em ${s} s.`;
    }, 1000);
  } else wait.textContent = 'O botão Continuar aparece quando o vídeo terminar.';

  dlg.showModal();
  player.muted = false;
  try {
    await player.play();
  } catch {
    // o navegador bloqueou o som: toca mudo e oferece o botão
    player.muted = true;
    sound.hidden = false;
    sound.onclick = () => {
      player.muted = false;
      sound.hidden = true;
      player.play().catch(() => {});
    };
    player.play().catch(() => {});
  }
}
