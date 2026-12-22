// Painel do admin. Toda alteração passa pela API (que exige sessão de admin e o cabeçalho X-NPT).
import { renderEstudos } from './estudos.js';
import { api } from '../comum/api.js';
import { $, esc } from '../comum/util.js';

const when = (iso) =>
  iso
    ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' }).format(new Date(iso))
    : '—';
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());

export const SECTIONS = [
  ['visao', 'Visão geral'],
  ['acessos', 'Acessos'],
  ['video', 'Vídeo do dia'],
  ['dashboard', 'Dashboard'],
  ['motores', 'Motores'],
  ['agentes', 'Agentes e skills'],
  ['auditoria', 'Auditoria'],
  ['estudos', 'Estudos'],
];

const state = { me: null, config: null };

function toast(msg, err = false) {
  const t = $('toast');
  t.textContent = msg;
  t.className = `toast${err ? ' err' : ''}`;
  t.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (t.hidden = true), 4500);
}

async function call(path, opts) {
  const r = await api(path, opts).catch(() => ({ ok: false, status: 0, data: { erro: 'Sem conexão com o servidor.' } }));
  if (r.status === 401 && state.me?.authAtivo) {
    showLogin();
    throw new Error(r.data.erro);
  }
  if (!r.ok) {
    toast(r.data.erro || `Erro ${r.status}`, true);
    throw new Error(r.data.erro);
  }
  return r.data;
}

const readOnly = () => state.me?.modoAberto;
const dis = () => (readOnly() ? 'disabled title="Bloqueado no modo aberto"' : '');

// ---------- entrada ----------
async function boot() {
  state.me = (await api('/api/admin/me')).data;
  $('openBanner').hidden = !state.me.modoAberto;
  if (state.me.authAtivo && !state.me.admin) return showLogin();
  showApp();
}

function showLogin() {
  $('admApp').hidden = true;
  $('admLogin').hidden = false;
  const f = $('admLoginForm');
  f.nome.focus();
  f.onsubmit = async (e) => {
    e.preventDefault();
    const msg = f.querySelector('.auth-msg');
    msg.textContent = '';
    const r = await api('/api/admin/login', { method: 'POST', body: { nome: f.nome.value, senha: f.senha.value } }).catch(() => ({
      ok: false,
      data: { erro: 'Sem conexão.' },
    }));
    f.senha.value = '';
    if (!r.ok) return (msg.textContent = r.data.erro || 'Não foi possível entrar.');
    state.me = (await api('/api/admin/me')).data;
    $('admLogin').hidden = true;
    showApp();
  };
}

function showApp() {
  $('admApp').hidden = false;
  $('admLogout').hidden = !state.me.authAtivo;
  $('admLogout').onclick = async () => {
    await api('/api/admin/logout', { method: 'POST' });
    location.reload();
  };
  $('admNav').innerHTML = SECTIONS.map(([id, nome]) => `<li><a href="#/${id}" data-sec="${id}"><span>${esc(nome)}</span></a></li>`).join(
    '',
  );
  window.addEventListener('hashchange', route);
  route();
}

async function route() {
  const id = location.hash.replace(/^#\/?/, '').split(/[/?]/)[0] || 'visao';
  const sec = RENDER[id] ? id : 'visao';
  document
    .querySelectorAll('#admNav a')
    .forEach((a) => (a.dataset.sec === sec ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  const view = $('admView');
  view.innerHTML = '<p class="muted">Carregando…</p>';
  try {
    await RENDER[sec](view);
  } catch (e) {
    view.innerHTML = `<p class="warn-box">Não foi possível carregar esta seção: ${esc(e.message)}</p>`;
  }
  $('admMain').focus({ preventScroll: true });
}

const head = (t, p) => `<header><h1>${esc(t)}</h1>${p ? `<p>${p}</p>` : ''}</header>`;

// ---------- Visão geral ----------
async function renderVisao(view) {
  const o = await call('/api/admin/overview');
  const fontes = Object.entries(o.fontes)
    .map(([k, v]) => `<li>${esc(k)}: <span class="pill ${v ? 'ok' : ''}">${v ? 'configurada' : 'sem chave'}</span></li>`)
    .join('');
  const saude = Object.values(o.saude);
  view.innerHTML = `<section class="adm-sec">
    ${head('Visão geral', 'Situação do site agora. Números desta instância do servidor.')}
    <dl class="cards">
      <div class="kpi"><dt>Pedidos pendentes</dt><dd>${o.usuarios.pendentes}</dd></div>
      <div class="kpi"><dt>Usuários aprovados</dt><dd>${o.usuarios.aprovados}</dd></div>
      <div class="kpi"><dt>Bloqueados</dt><dd>${o.usuarios.bloqueados}</dd></div>
      <div class="kpi"><dt>Vídeos</dt><dd>${o.videos}</dd></div>
    </dl>
    <div class="grid2">
      <div class="panel"><h2>Acesso e armazenamento</h2>
        <p>${o.modoAberto ? '<span class="pill pendente">Modo aberto</span> login desligado.' : '<span class="pill ok">Login ativo</span>'}</p>
        <p style="margin-top:8px">Armazenamento: <b>${o.armazenamento.tipo === 'supabase' ? 'Supabase' : 'arquivo local'}</b> ${o.armazenamento.persistente ? '' : '<span class="pill erro">não persistente</span>'}</p>
        ${o.armazenamento.persistente ? '' : '<p class="warn-box" style="margin-top:8px">Na Vercel, sem Supabase, contas e configurações ficam em /tmp e podem sumir a qualquer momento. Configure SUPABASE_URL e SUPABASE_SERVICE_KEY.</p>'}
      </div>
      <div class="panel"><h2>Chaves das fontes</h2><ul class="ph-list">${fontes}</ul></div>
    </div>
    <div class="panel"><h2>Saúde das fontes</h2>${saude.length ? saudeTable(saude) : '<p class="muted">Nenhuma chamada registrada nesta instância ainda.</p>'}</div>
  </section>`;
}

function saudeTable(rows) {
  return `<div class="tbl-wrap" tabindex="0" role="region" aria-label="Tabela (role para os lados se precisar)"><table class="tbl"><thead><tr><th>Fonte</th><th class="num">Chamadas</th><th class="num">Erros</th><th class="num">429</th><th>Último sucesso</th><th>Último erro</th></tr></thead><tbody>
  ${rows.map((r) => `<tr><td>${esc(r.fonte)}</td><td class="num">${r.chamadas}</td><td class="num">${r.erros}</td><td class="num">${r.limite429}</td><td>${when(r.ultimoSucesso)}</td><td>${r.ultimoErro ? `${esc(r.ultimoErro)}<br><small class="muted">${when(r.ultimoErroEm)}</small>` : '—'}</td></tr>`).join('')}
  </tbody></table></div>`;
}

// ---------- Acessos ----------
async function renderAcessos(view, q = '') {
  const { usuarios } = await call(`/api/admin/users?q=${encodeURIComponent(q)}`);
  const pend = usuarios.filter((u) => u.status === 'pendente');
  const outros = usuarios.filter((u) => u.status !== 'pendente');
  const row = (u) =>
    `<tr data-id="${esc(u.id)}"><td><b>${esc(u.nome)}</b></td><td><span class="pill ${u.status}">${u.status}</span></td><td>${when(u.criado_em)}</td><td>${when(u.ultimo_acesso)}</td><td><div class="acts">${
      u.status === 'pendente'
        ? `<button class="mini ok" data-act="aprovar" ${dis()}>Aprovar</button><button class="mini danger" data-act="recusar" ${dis()}>Recusar</button>`
        : `${u.status === 'bloqueado' ? `<button class="mini" data-act="desbloquear" ${dis()}>Desbloquear</button>` : `<button class="mini" data-act="bloquear" ${dis()}>Bloquear</button>`}<button class="mini" data-act="senha" ${dis()}>Redefinir senha</button><button class="mini danger" data-act="remover" ${dis()}>Remover</button>`
    }</div></td></tr>`;
  const table = (rows, vazio) =>
    rows.length
      ? `<div class="tbl-wrap" tabindex="0" role="region" aria-label="Tabela (role para os lados se precisar)"><table class="tbl"><thead><tr><th>Usuário</th><th>Situação</th><th>Pedido em</th><th>Último acesso</th><th>Ações</th></tr></thead><tbody>${rows.map(row).join('')}</tbody></table></div>`
      : `<p class="muted">${vazio}</p>`;
  view.innerHTML = `<section class="adm-sec">
    ${head('Acessos', 'Aprove ou recuse pedidos e gerencie as contas.')}
    <div class="row"><label class="sr-only" for="uq">Buscar usuário</label><input id="uq" class="search" type="search" placeholder="Buscar por nome…" value="${esc(q)}" /></div>
    <div class="panel"><h2>Pendentes (${pend.length})</h2>${table(pend, 'Nenhum pedido aguardando.')}</div>
    <div class="panel"><h2>Contas (${outros.length})</h2>${table(outros, 'Nenhuma conta ainda.')}</div>
    <div id="senhaBox"></div>
  </section>`;
  let t;
  $('uq').oninput = (e) => {
    clearTimeout(t);
    t = setTimeout(() => renderAcessos(view, e.target.value).then(() => $('uq').focus()), 300);
  };
  view.querySelectorAll('[data-act]').forEach(
    (b) =>
      (b.onclick = async () => {
        const tr = b.closest('tr');
        const nome = tr.querySelector('b').textContent;
        const act = b.dataset.act;
        const confirmar = {
          recusar: `Recusar o pedido de ${nome}?`,
          remover: `Remover a conta de ${nome}? Isso não pode ser desfeito.`,
          bloquear: `Bloquear ${nome}? A sessão dele termina na próxima consulta.`,
          senha: `Gerar uma senha temporária para ${nome}? A senha atual deixa de valer.`,
        }[act];
        if (confirmar && !confirm(confirmar)) return;
        const r = await call(`/api/admin/users/${tr.dataset.id}/${act}`, { method: 'POST', body: {} });
        if (r.senhaTemporaria) {
          await renderAcessos(view, q);
          $('senhaBox').innerHTML =
            `<div class="panel" role="alert"><h2>Senha temporária de ${esc(nome)}</h2><p>Passe para o usuário por um canal seguro. Ela aparece só agora.</p><p class="secret" style="margin-top:8px">${esc(r.senhaTemporaria)}</p></div>`;
          return;
        }
        toast('Feito.');
        renderAcessos(view, q);
      }),
  );
}

// ---------- Vídeo do dia ----------
async function renderVideo(view) {
  const { videos, storage, maxBytes } = await call('/api/admin/videos');
  view.innerHTML = `<section class="adm-sec">
    ${head('Vídeo do dia', 'O vídeo com a data de hoje (horário de Brasília) aparece uma vez por dia para cada usuário depois de entrar. Sem vídeo para hoje, vale o mais recente.')}
    ${storage ? '' : '<p class="warn-box">O envio de arquivo precisa do Supabase (SUPABASE_URL e SUPABASE_SERVICE_KEY). Por enquanto, use um link https direto para um arquivo mp4 ou webm.</p>'}
    <form id="vForm" class="panel grid2" novalidate>
      <h2 style="grid-column:1/-1">Novo vídeo</h2>
      <label class="field">Título<input name="titulo" maxlength="120" required /></label>
      <label class="field">Data de exibição<input name="data" type="date" value="${today()}" required /></label>
      ${storage ? `<label class="field">Arquivo (mp4 ou webm, até 100 MB)<input name="arquivo" type="file" accept="video/mp4,video/webm" /></label>` : ''}
      <label class="field">${storage ? 'Ou link https do vídeo' : 'Link https do vídeo'}<input name="link" type="url" placeholder="https://…/video.mp4" /></label>
      <label class="tg"><input name="pulavel" type="checkbox" /> Pode pular depois de 5 segundos</label>
      <div class="preview" style="grid-column:1/-1" hidden><video id="vPrev" controls muted playsinline></video></div>
      <div style="grid-column:1/-1" hidden id="vProgWrap"><div class="progress" role="progressbar" aria-label="Envio do vídeo" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i id="vProg"></i></div><small id="vProgTxt" class="muted"></small></div>
      <div class="row" style="grid-column:1/-1"><button class="btn" type="submit" ${dis()}>Salvar vídeo</button></div>
    </form>
    <div class="panel"><h2>Vídeos (${videos.length})</h2>${videos.length ? `<div class="tbl-wrap" tabindex="0" role="region" aria-label="Tabela (role para os lados se precisar)"><table class="tbl"><thead><tr><th>Título</th><th>Data</th><th>Pular</th><th>Origem</th><th>Ações</th></tr></thead><tbody>${videos.map((v) => `<tr data-id="${esc(v.id)}"><td>${esc(v.titulo)}</td><td>${esc(v.data_exibicao)}${v.data_exibicao === today() ? ' <span class="pill ok">hoje</span>' : ''}</td><td>${v.pulavel ? 'sim' : 'não'}</td><td>${/^https:/i.test(v.caminho) ? 'link' : 'arquivo'}</td><td><div class="acts"><button class="mini" data-act="editar" ${dis()}>Trocar data e opções</button><button class="mini danger" data-act="excluir" ${dis()}>Excluir</button></div></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Nenhum vídeo cadastrado.</p>'}</div>
  </section>`;
  const f = $('vForm');
  const prev = view.querySelector('.preview');
  const showPrev = (src) => {
    prev.hidden = !src;
    if (src) $('vPrev').src = src;
  };
  if (f.arquivo)
    f.arquivo.onchange = () => {
      const file = f.arquivo.files[0];
      if (!file) return showPrev(null);
      if (!['video/mp4', 'video/webm'].includes(file.type)) return toast('Escolha um vídeo mp4 ou webm.', true);
      if (file.size > maxBytes) return toast('O vídeo pode ter no máximo 100 MB.', true);
      showPrev(URL.createObjectURL(file));
    };
  f.link.onchange = () => /^https:\/\//i.test(f.link.value) && showPrev(f.link.value);
  f.onsubmit = async (e) => {
    e.preventDefault();
    const titulo = f.titulo.value.trim();
    if (titulo.length < 2) return toast('Informe o título.', true);
    const file = f.arquivo?.files[0];
    let caminho = f.link.value.trim();
    if (file) {
      const up = await call('/api/admin/videos/upload-url', { method: 'POST', body: { tipo: file.type, tamanho: file.size } });
      $('vProgWrap').hidden = false;
      await uploadWithProgress(up.uploadUrl, file);
      caminho = up.caminho;
    }
    if (!caminho) return toast('Escolha um arquivo ou informe o link do vídeo.', true);
    await call('/api/admin/videos', { method: 'POST', body: { titulo, caminho, data_exibicao: f.data.value, pulavel: f.pulavel.checked } });
    toast('Vídeo salvo.');
    renderVideo(view);
  };
  view.querySelectorAll('[data-act]').forEach(
    (b) =>
      (b.onclick = async () => {
        const id = b.closest('tr').dataset.id;
        const v = videos.find((x) => x.id === id);
        if (b.dataset.act === 'excluir') {
          if (!confirm(`Excluir o vídeo "${v.titulo}"?`)) return;
          await call(`/api/admin/videos/${id}/remover`, { method: 'POST', body: {} });
        } else {
          const data = prompt('Nova data de exibição (AAAA-MM-DD):', v.data_exibicao);
          if (!data) return;
          const pulavel = confirm('Permitir pular depois de 5 segundos? (OK = sim, Cancelar = não)');
          await call(`/api/admin/videos/${id}`, { method: 'POST', body: { data_exibicao: data, pulavel } });
        }
        toast('Feito.');
        renderVideo(view);
      }),
  );
}

// Envio direto ao Storage pela URL assinada (não passa pela função da Vercel). XHR para ter progresso.
function uploadWithProgress(url, file) {
  return new Promise((ok, fail) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.setRequestHeader('content-type', file.type);
    xhr.setRequestHeader('x-upsert', 'false');
    xhr.upload.onprogress = (e) => {
      if (!e.lengthComputable) return;
      const p = Math.round((e.loaded / e.total) * 100);
      $('vProg').style.width = `${p}%`;
      $('vProg').parentElement.setAttribute('aria-valuenow', String(p));
      $('vProgTxt').textContent = `${p}% enviado`;
    };
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? ok()
        : (toast(`O Storage recusou o envio (HTTP ${xhr.status}).`, true), fail(new Error('upload')));
    xhr.onerror = () => (toast('O envio falhou. Verifique a conexão.', true), fail(new Error('upload')));
    xhr.send(file);
  });
}

// ---------- Dashboard ----------
const BLOCOS = {
  sessoes: 'Sessões de mercado',
  grafico: 'Gráfico',
  leitura: 'Leitura e cenários',
  chat: 'Chat ao vivo',
  carrosseis: 'Carrosséis de notícias',
  termometro: 'Termômetro',
  calculadora: 'Calculadora de lote',
  conta: 'Resumo da conta demo',
};

const CAMADAS = {
  medias: 'Médias 20 e 50',
  zonas: 'Zonas de suporte e resistência',
  rsi: 'RSI',
  narracao: 'Narração por voz',
  termometro: 'Termômetro de notícias',
};

async function renderDashboard(view) {
  const [cfg, pub] = await Promise.all([call('/api/admin/config'), fetch('/api/config').then((r) => r.json())]);
  const d = cfg.dashboard;
  const ativos = pub.plataformas.flatMap((p) => p.ativos.map((a) => ({ ...a, plat: p.nome })));
  view.innerHTML = `<section class="adm-sec">
    ${head('Dashboard', 'Vale para todos os usuários. O que você desligar aqui some do Painel e da tela Personalizar de todos. A ordem padrão vale para quem ainda não personalizou.')}
    <form id="dForm" class="adm-sec">
      <div class="panel"><h2>Blocos do Painel</h2><div class="toggles">${Object.entries(BLOCOS)
        .map(([k, n]) => `<label class="tg"><input type="checkbox" name="b-${k}" ${d.blocos[k] ? 'checked' : ''}/> ${n}</label>`)
        .join('')}</div></div>
      <div class="panel"><h2>Ordem padrão</h2><ol class="order" id="ordem">${d.ordemPadrao.map((k) => `<li data-k="${k}"><span>${BLOCOS[k]}</span><span class="acts"><button type="button" class="mini" data-mv="up" aria-label="Subir ${BLOCOS[k]}">↑</button><button type="button" class="mini" data-mv="down" aria-label="Descer ${BLOCOS[k]}">↓</button></span></li>`).join('')}</ol></div>
      <div class="panel"><h2>Plataformas e ativos visíveis</h2>
        <div class="toggles">${pub.plataformas.map((p) => `<label class="tg"><input type="checkbox" name="p-${p.id}" ${d.plataformas[p.id] !== false ? 'checked' : ''}/> ${esc(p.nome)}</label>`).join('')}</div>
        <h3 style="margin-top:12px">Ativos</h3>
        <div class="toggles">${ativos.map((a) => `<label class="tg"><input type="checkbox" name="a-${esc(a.symbol)}" ${d.ativosOcultos.includes(a.symbol) ? '' : 'checked'}/> ${esc(a.symbol)} <small class="muted">${esc(a.plat)}</small></label>`).join('')}</div>
      </div>
      <div class="panel grid2"><h2 style="grid-column:1/-1">Carrossel de notícias</h2>
        <label class="field">Segundos por cartão (3 a 30)<input name="seg" type="number" min="3" max="30" value="${d.carrossel.segundosPorCartao}" /></label>
        <div><label class="tg"><input type="checkbox" name="c-recentes" ${d.carrossel.fontes.recentes ? 'checked' : ''}/> Trilho de recentes (ao vivo e 7 dias)</label><label class="tg"><input type="checkbox" name="c-contexto" ${d.carrossel.fontes.contexto ? 'checked' : ''}/> Trilho de contexto (1 mês a 1 ano)</label></div>
      </div>
      <div class="panel"><h2>Camadas</h2><div class="toggles">${Object.entries(CAMADAS)
        .map(([k, n]) => `<label class="tg"><input type="checkbox" name="l-${k}" ${d.camadas[k] ? 'checked' : ''}/> ${n}</label>`)
        .join('')}</div></div>
      <div class="row"><button class="btn" type="submit" ${dis()}>Salvar para todos</button></div>
    </form>
  </section>`;
  const ol = $('ordem');
  ol.onclick = (e) => {
    const b = e.target.closest('[data-mv]');
    if (!b) return;
    const li = b.closest('li');
    if (b.dataset.mv === 'up' && li.previousElementSibling) ol.insertBefore(li, li.previousElementSibling);
    if (b.dataset.mv === 'down' && li.nextElementSibling) ol.insertBefore(li.nextElementSibling, li);
    li.querySelector(`[data-mv="${b.dataset.mv}"]`).focus();
  };
  $('dForm').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    const chk = (n) => f.elements[n]?.checked;
    const valor = {
      blocos: Object.fromEntries(Object.keys(BLOCOS).map((k) => [k, chk(`b-${k}`)])),
      ordemPadrao: [...ol.children].map((li) => li.dataset.k),
      plataformas: Object.fromEntries(pub.plataformas.map((p) => [p.id, chk(`p-${p.id}`)])),
      ativosOcultos: ativos.filter((a) => !chk(`a-${a.symbol}`)).map((a) => a.symbol),
      carrossel: { segundosPorCartao: +f.seg.value, fontes: { recentes: chk('c-recentes'), contexto: chk('c-contexto') } },
      camadas: Object.fromEntries(Object.keys(CAMADAS).map((k) => [k, chk(`l-${k}`)])),
    };
    await call('/api/admin/config/dashboard', { method: 'POST', body: { valor } });
    toast('Salvo. Os usuários veem a mudança em até 30 segundos.');
  };
}

// ---------- Motores ----------
const MOTORES = {
  dados: ['Dados de mercado', []],
  noticias: ['Notícias', [['atualizarMin', 'Atualizar a cada (min)', 1, 60]]],
  analise: ['Análise (leitura e cenários)', [['minVelas', 'Mínimo de velas', 60, 400]]],
  voz: ['Voz (narração)', [['limiteDiario', 'Limite diário da ElevenLabs (caracteres)', 0, 2000000]]],
  risco: ['Risco (calculadora)', [['riscoMaxPct', 'Risco máximo por operação (%)', 0.5, 5]]],
  bot: ['Bot (só conta demo)', []],
  cerebro: ['Cérebro (estatística do histórico)', [['amostraMinima', 'Amostra mínima para sugerir', 10, 500]]],
};

// Motores > Voz: modelo e uso do dia (a chave nunca chega ao navegador, só se ela existe)
function vozExtra(m) {
  const v = m.voz || {};
  const uso = v.uso || { caracteres: 0, pedidos: 0, cache: 0 };
  const pct = v.limite ? Math.min(100, Math.round((uso.caracteres / v.limite) * 100)) : 0;
  return `<label class="field" style="max-width:260px;margin-top:8px">Modelo
      <select name="voz-modelo"><option value="flash" ${v.modelo !== 'multilingual' ? 'selected' : ''}>Flash v2.5 (rápido, mais barato)</option><option value="multilingual" ${v.modelo === 'multilingual' ? 'selected' : ''}>Multilingual v2 (mais natural)</option></select></label>
    <p class="small" style="margin-top:8px">${v.configurada ? 'ElevenLabs configurada.' : 'ElevenLabs não configurada: defina ELEVENLABS_API_KEY e ELEVENLABS_VOICE_ID na Vercel. Até lá, o site usa a voz do navegador.'}</p>
    <p class="small">Uso de hoje: <b class="num">${uso.caracteres.toLocaleString('pt-BR')}</b> de ${Number(v.limite || 0).toLocaleString('pt-BR')} caracteres (${pct}%), ${uso.pedidos} áudio${uso.pedidos === 1 ? '' : 's'} gerado${uso.pedidos === 1 ? '' : 's'} e ${uso.cache} repetido${uso.cache === 1 ? '' : 's'} do cache.</p>
    <div class="meter-bar" role="img" aria-label="Uso do dia: ${pct}% do limite"><i style="width:${pct}%"></i></div>`;
}

async function renderMotores(view) {
  const m = await call('/api/admin/motores');
  const saude = Object.values(m.saude);
  view.innerHTML = `<section class="adm-sec">
    ${head('Motores', 'Ligue, desligue e ajuste cada etapa. Desligar um motor esconde o que depende dele para todos.')}
    <form id="mForm" class="panel">
      ${Object.entries(MOTORES)
        .map(
          ([k, [nome, ps]]) => `<div class="motor"><div><h3>${nome}</h3><p>${esc(m.fontes[k])}</p>
        ${ps.map(([p, label, min, max]) => `<label class="field" style="max-width:260px;margin-top:8px">${label}<input type="number" step="any" name="${k}-${p}" min="${min}" max="${max}" value="${m.motores[k].params[p]}" /></label>`).join('')}
        ${k === 'voz' ? vozExtra(m) : ''}
      </div><label class="tg"><input type="checkbox" name="${k}-ativo" ${m.motores[k].ativo ? 'checked' : ''}/> Ligado</label></div>`,
        )
        .join('')}
      <div class="row" style="margin-top:12px"><button class="btn" type="submit" ${dis()}>Salvar motores</button></div>
    </form>
    <div class="panel"><h2>Saúde e cota (nesta instância)</h2>${saude.length ? saudeTable(saude) : '<p class="muted">Nenhuma chamada registrada ainda.</p>'}
      <p class="muted small" style="margin-top:8px">Na Vercel cada instância conta separado. 429 = limite da fonte; a brapi é pausada por 5 min só quando a cota estoura.</p></div>
  </section>`;
  $('mForm').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    const valor = Object.fromEntries(
      Object.entries(MOTORES).map(([k, [, ps]]) => [
        k,
        { ativo: f.elements[`${k}-ativo`].checked, params: Object.fromEntries(ps.map(([p]) => [p, +f.elements[`${k}-${p}`].value])) },
      ]),
    );
    valor.voz.params.modelo = f.elements['voz-modelo'].value;
    await call('/api/admin/config/motores', { method: 'POST', body: { valor } });
    toast('Motores salvos.');
  };
}

// ---------- Agentes e skills ----------
async function renderAgentes(view) {
  const k = await call('/api/admin/kiro');
  const cfg = await call('/api/admin/config');
  const list = (items, tipo) =>
    items.length
      ? `<div class="tbl-wrap" tabindex="0" role="region" aria-label="Tabela (role para os lados se precisar)"><table class="tbl"><thead><tr><th>${tipo}</th><th>Descrição</th><th>Ativo no app</th></tr></thead><tbody>${items.map((a) => `<tr><td><b>${esc(a.id)}</b></td><td>${esc(a.descricao)}</td><td><label class="tg"><input type="checkbox" data-id="${esc(a.id)}" ${a.ativo ? 'checked' : ''} ${dis()}/> <span class="sr-only">${esc(a.id)} ativo</span></label></td></tr>`).join('')}</tbody></table></div>`
      : '<p class="muted">Nada encontrado neste ambiente.</p>';
  view.innerHTML = `<section class="adm-sec">
    ${head('Agentes e skills', 'Lista do que está em .kiro no repositório. O interruptor só marca se o app deve considerar o item; nada é executado daqui.')}
    <div class="panel"><h2>Agentes (${k.agentes.length})</h2>${list(k.agentes, 'Agente')}</div>
    <div class="panel"><h2>Skills (${k.skills.length})</h2>${list(k.skills, 'Skill')}</div>
  </section>`;
  view.querySelectorAll('input[data-id]').forEach(
    (i) =>
      (i.onchange = async () => {
        const valor = { ...cfg.agentes, [i.dataset.id]: i.checked };
        cfg.agentes = (await call('/api/admin/config/agentes', { method: 'POST', body: { valor } })).valor;
        toast(`${i.dataset.id}: ${i.checked ? 'ativo' : 'inativo'}.`);
      }),
  );
}

// ---------- Auditoria ----------
async function renderAuditoria(view) {
  const { auditoria } = await call('/api/admin/audit');
  view.innerHTML = `<section class="adm-sec">
    ${head('Auditoria', 'As últimas 300 ações registradas.')}
    <div class="panel">${auditoria.length ? `<div class="tbl-wrap" tabindex="0" role="region" aria-label="Tabela (role para os lados se precisar)"><table class="tbl"><thead><tr><th>Quando</th><th>Quem</th><th>Ação</th><th>Detalhe</th></tr></thead><tbody>${auditoria.map((a) => `<tr><td>${when(a.quando)}</td><td>${esc(a.ator)}</td><td>${esc(a.acao)}</td><td>${esc(a.detalhe ? JSON.stringify(a.detalhe) : '')}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Nenhuma ação registrada.</p>'}</div>
  </section>`;
}

const RENDER = {
  visao: renderVisao,
  acessos: renderAcessos,
  video: renderVideo,
  dashboard: renderDashboard,
  motores: renderMotores,
  agentes: renderAgentes,
  auditoria: renderAuditoria,
};

// seções extras (ex.: Estudos) recebem os utilitários por parâmetro: sem import circular
const ui = { call, toast, esc, head, dis, when, readOnly };

RENDER.estudos = (view) => renderEstudos(view, ui);
boot();
