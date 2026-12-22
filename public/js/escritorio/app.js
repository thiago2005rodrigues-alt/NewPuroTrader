// O Escritório: controla os andares, roda os agentes (contas demo), desenha a cena e os painéis.
import { api } from '../access.js';
import {
  BANCADAS, MAX_AGENTES, andarPadrao, createAgente, stepAgente, statsAndar, statsAgente, agenteMt5,
  serializarAndar, carregarAndar, inicioDiaBrasilia, inicioSemanaBrasilia, horaBrasilia,
} from './agentes.js';
import { criarSom } from './som.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const reduzir = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const store = (() => {
  try {
    localStorage.setItem('npt-t', '1');
    return localStorage;
  } catch {
    const m = new Map();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
  }
})();

const S = {
  cfg: null,
  plat: store.getItem('npt-esc-andar') || 'mt5',
  andares: {},
  mt5: [],
  snaps: new Map(), // "symbol|tf" -> { snap, em }
  buscando: new Set(),
  modo: 'fechados',
  aberto: null, // id do agente no painel
  abaP: 'resultado',
  abaM: 'resultado',
  cena: null,
  som: criarSom(),
  sincroniza: false,
  simulado: false,
};

const platCfg = (id = S.plat) => S.cfg.plataformas.find((p) => p.id === id);
const ativo = (symbol, plat = S.plat) => platCfg(plat)?.ativos.find((a) => a.symbol === symbol);
const moedaDe = (plat = S.plat) => platCfg(plat)?.moeda || 'USD';
const fmtMoeda = (v, moeda = moedaDe(), sinal = false) => {
  if (v == null || Number.isNaN(v)) return '—';
  const s = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: moeda }).format(v);
  return sinal && v > 0 ? `+${s}` : s;
};
const hhmm = (ms) => new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }).format(new Date(ms));
const agentesDoAndar = () => [...(S.andares[S.plat] || []), ...(S.plat === 'mt5' ? S.mt5 : [])];
const opts = () => {
  const precos = {};
  for (const [k, v] of S.snaps) precos[k.split('|')[0]] = v.snap.candles.at(-1)?.c;
  return { precos, hojeInicioMs: inicioDiaBrasilia(), semanaInicioMs: inicioSemanaBrasilia() };
};

function toast(t) {
  const el = $('toast');
  el.textContent = t;
  el.classList.add('on');
  clearTimeout(toast.tm);
  toast.tm = setTimeout(() => el.classList.remove('on'), 3200);
}

// ---------- persistência ----------
function salvar() {
  for (const [p, ags] of Object.entries(S.andares)) store.setItem(`npt-esc-${p}`, serializarAndar(ags));
  if (!S.sincroniza) return;
  clearTimeout(salvar.tm);
  salvar.tm = setTimeout(() => {
    const valor = { versao: 1, atualizado: Date.now(), andares: Object.fromEntries(Object.entries(S.andares).map(([p, a]) => [p, JSON.parse(serializarAndar(a)).agentes])) };
    api('/api/dados/escritorio', { method: 'POST', body: { valor } }).catch(() => {});
  }, 4000);
}

async function carregar() {
  for (const p of S.cfg.plataformas) {
    const raw = store.getItem(`npt-esc-${p.id}`);
    S.andares[p.id] = raw ? carregarAndar(raw, p.id, p.moeda) : andarPadrao(p.id, p.moeda);
  }
  const r = await api('/api/dados/escritorio').catch(() => null);
  if (r?.ok && r.data.sincronizado) {
    S.sincroniza = true;
    const v = r.data.valor;
    const localAt = Number(store.getItem('npt-esc-atualizado') || 0);
    if (v?.versao === 1 && v.andares && v.atualizado > localAt) {
      for (const [p, ags] of Object.entries(v.andares)) if (S.andares[p] && Array.isArray(ags) && ags.length) S.andares[p] = ags;
    }
  }
}

async function carregarMt5() {
  const r = await api('/api/escritorio').catch(() => null);
  if (!r?.ok) return;
  S.mt5 = (r.data.contas || []).map(agenteMt5);
  S.recebeRelatorios = r.data.recebeRelatorios;
}

// ---------- motor: busca o snapshot de cada ativo do andar e roda os agentes ----------
async function ciclo() {
  const grupos = new Map();
  for (const a of S.andares[S.plat] || []) {
    const k = `${a.symbol}|${a.tf}`;
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(a);
  }
  const agora = Date.now();
  await Promise.all([...grupos].map(async ([k, ags]) => {
    const cache = S.snaps.get(k);
    const intervalo = Math.max(15000, cache?.snap?.pollMs || 30000);
    if ((cache && agora - cache.em < intervalo) || S.buscando.has(k)) return;
    S.buscando.add(k);
    try {
      const [symbol, tf] = k.split('|');
      const r = await api(`/api/snapshot?symbol=${encodeURIComponent(symbol)}&tf=${tf}`);
      if (!r.ok || r.data.erro) throw new Error(r.data.erro || `HTTP ${r.status}`);
      const snap = r.data;
      S.snaps.set(k, { snap, em: Date.now() });
      if (snap.status?.simulado) S.simulado = true;
      const contrato = ativo(symbol)?.contrato;
      for (const ag of ags) {
        const ev = stepAgente(ag, snap, { contrato, agora: horaBrasilia(), hojeInicioMs: inicioDiaBrasilia(), mercadoAberto: snap.status?.mercado?.aberto !== false });
        for (const e of ev) {
          if (e.tipo === 'fechada') {
            S.som.efeito(e.resultado >= 0 ? 'ganho' : 'perda');
            toast(`${ag.numero} · ${ag.nome}: ${e.desfecho} (${fmtMoeda(e.resultado, ag.conta.moeda, true)})`);
          }
          if (e.tipo === 'entrada') S.som.efeito('entrada');
        }
      }
    } catch (e) {
      S.erro = e.message;
    } finally {
      S.buscando.delete(k);
    }
  }));
  store.setItem('npt-esc-atualizado', String(Date.now()));
  salvar();
  render();
}

// ---------- gráfico em degraus (SVG) com dica pelo mouse, toque e setas ----------
function grafico(el, pontos, { modo = 'resultado', moeda }) {
  const serie = pontos.length ? pontos : [{ t: inicioDiaBrasilia(), v: 0 }];
  const W = 600;
  const H = 200;
  const pad = 14;
  const vs = serie.map((p) => p.v);
  const mn = Math.min(0, ...vs);
  const mx = Math.max(0, ...vs);
  const t0 = serie[0].t;
  const t1 = Math.max(serie.at(-1).t, t0 + 60e3);
  const x = (t) => pad + ((t - t0) / (t1 - t0)) * (W - pad * 2);
  const y = (v) => H - pad - ((v - mn) / (mx - mn || 1)) * (H - pad * 2);
  let d = `M${x(serie[0].t)},${y(serie[0].v)}`;
  for (let i = 1; i < serie.length; i++) d += ` H${x(serie[i].t)} V${y(serie[i].v)}`;
  d += ` H${W - pad}`;
  const neg = modo === 'drawdown' || serie.at(-1).v < 0;
  const cor = neg ? '#f0727a' : '#3ccf91';
  const area = `${d} V${y(0)} H${x(serie[0].t)} Z`;
  const gid = `g${Math.random().toString(36).slice(2, 7)}`;
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id="${gid}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${cor}" stop-opacity=".5"/><stop offset="1" stop-color="${cor}" stop-opacity="0"/></linearGradient>
    <filter id="${gid}f"><feGaussianBlur stdDeviation="3"/></filter></defs>
    <line x1="${pad}" x2="${W - pad}" y1="${y(0)}" y2="${y(0)}" stroke="#2a4048" stroke-dasharray="4 5"/>
    <path d="${area}" fill="url(#${gid})"/>
    <path d="${d}" fill="none" stroke="${cor}" stroke-width="5" opacity=".35" filter="url(#${gid}f)"/>
    <path d="${d}" fill="none" stroke="${cor}" stroke-width="2.2" vector-effect="non-scaling-stroke"/>
    <line class="mira" x1="0" x2="0" y1="${pad}" y2="${H - pad}" stroke="#a3b5bb" stroke-dasharray="3 4" visibility="hidden"/>
    <circle class="pt" r="5" fill="${cor}" stroke="#04141a" stroke-width="2" visibility="hidden"/>
  </svg><span class="tip" hidden></span><span class="eixo" style="left:0">${hhmm(t0)}</span><span class="eixo" style="left:50%;transform:translateX(-50%)">BRT</span><span class="eixo" style="right:0">${hhmm(t1)}</span>`;
  el.tabIndex = 0;
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', `${modo === 'drawdown' ? 'Rebaixamento' : 'Resultado acumulado'} do dia: ${fmtMoeda(serie.at(-1).v, moeda)} com ${serie.length - 1} lançamentos. Use as setas para percorrer.`);
  const tip = el.querySelector('.tip');
  const mira = el.querySelector('.mira');
  const pt = el.querySelector('.pt');
  let idx = serie.length - 1;
  const mostrar = (i) => {
    idx = Math.max(0, Math.min(serie.length - 1, i));
    const p = serie[idx];
    const px = x(p.t);
    mira.setAttribute('x1', px);
    mira.setAttribute('x2', px);
    pt.setAttribute('cx', px);
    pt.setAttribute('cy', y(p.v));
    mira.setAttribute('visibility', 'visible');
    pt.setAttribute('visibility', 'visible');
    tip.hidden = false;
    tip.style.left = `${(px / W) * 100}%`;
    tip.style.top = `${(y(p.v) / H) * 100}%`;
    tip.innerHTML = `${hhmm(p.t)} BRT · ${modo === 'drawdown' ? 'Rebaixamento' : 'Realizado'}<b class="${p.v < 0 ? 'down' : ''}">${fmtMoeda(p.v, moeda)}</b>`;
  };
  const esconder = () => {
    tip.hidden = true;
    mira.setAttribute('visibility', 'hidden');
    pt.setAttribute('visibility', 'hidden');
  };
  el.onpointermove = (e) => {
    const r = el.getBoundingClientRect();
    const tx = t0 + (((e.clientX - r.left) / r.width) * W - pad) / (W - pad * 2) * (t1 - t0);
    let best = 0;
    for (let i = 0; i < serie.length; i++) if (serie[i].t <= tx) best = i;
    mostrar(best);
  };
  el.onpointerleave = esconder;
  el.onblur = esconder;
  el.onkeydown = (e) => {
    if (e.key === 'ArrowLeft') mostrar(idx - 1);
    else if (e.key === 'ArrowRight') mostrar(idx + 1);
    else if (e.key === 'Home') mostrar(0);
    else if (e.key === 'End') mostrar(serie.length - 1);
    else return;
    e.preventDefault();
  };
}

// ---------- renderização ----------
function labelDe(a, s) {
  const valor = S.modo === 'abertos' ? s.aberto : S.modo === 'ambos' ? s.fechadoHoje + s.aberto : s.fechadoHoje;
  const mostra = s.status === 'operando' || valor !== 0;
  return {
    numero: a.numero,
    nome: `${a.nome}`,
    v: valor,
    valor: mostra ? fmtMoeda(valor, s.moeda, true) : '',
    aria: `${a.numero}, ${a.nome}, ${s.status === 'operando' ? 'em operação' : 'em descanso'}, hoje ${fmtMoeda(s.fechadoHoje, s.moeda)}. Abrir detalhes.`,
  };
}

function render() {
  if (!S.cfg) return;
  const ags = agentesDoAndar();
  const st = statsAndar(ags, opts());
  const moeda = moedaDe();
  const total = S.modo === 'abertos' ? st.aberto : S.modo === 'ambos' ? st.fechadoHoje + st.aberto : st.fechadoHoje;
  $('resumoTitulo').textContent = S.modo === 'abertos' ? 'Em aberto agora' : S.modo === 'ambos' ? 'Fechados + em aberto' : 'Fechados hoje';
  $('totalValor').textContent = fmtMoeda(total, moeda);
  $('totalValor').parentElement.classList.toggle('neg', total < 0);
  $('statusTexto').textContent = `${st.operando} em operação · ${st.descanso} em descanso`;
  $('hojeValor').textContent = fmtMoeda(st.fechadoHoje, moeda);
  $('hojeValor').classList.toggle('down', st.fechadoHoje < 0);
  $('atualizado').textContent = `Atualizado · ${new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }).format(new Date())}`;
  $('operandoTxt').textContent = `${st.operando} / ${ags.length} agentes`;
  const avisos = [];
  avisos.push('Contas demo dos robôs: cotações reais, dinheiro simulado. Os robôs trabalham enquanto o escritório está aberto; ao voltar, eles conferem stop e alvo nas velas que passaram.');
  if (S.simulado) avisos.unshift('Atenção: alguma fonte de preço caiu e há agentes operando com dados SIMULADOS.');
  $('aviso').textContent = avisos[0];
  $('aviso').classList.toggle('warn', S.simulado);

  // lista acessível
  $('escLista').innerHTML = ags.map((a) => {
    const s = st.porAgente[a.id];
    return `<li><button type="button" data-ag="${esc(a.id)}" aria-current="${S.aberto === a.id}">
      <span class="cor" style="background:${esc(a.cor)}"></span><span class="nm">${a.numero} · ${esc(a.nome)}</span>
      <span class="v ${s.fechadoHoje < 0 ? 'down' : s.fechadoHoje > 0 ? 'up' : ''}">${fmtMoeda(s.fechadoHoje, s.moeda, true)}</span>
      <span class="sub">${a.fonte === 'mt5' ? `MT5 ${a.real ? 'real' : 'demo'}` : `${esc(a.symbol)} ${esc(a.tf)}`} · <i class="${s.status === 'operando' ? '' : 'off'}">${s.status === 'operando' ? 'operando' : a.ligado === false ? 'desligado' : 'descanso'}</i></span>
    </button></li>`;
  }).join('') || '<li class="muted" style="padding:8px">Nenhum agente neste andar.</li>';
  $('btnNovo').disabled = (S.andares[S.plat] || []).length >= MAX_AGENTES;

  // cena
  if (S.cena) {
    S.cena.atualizarAgentes(ags.map((a) => ({ id: a.id, cor: a.cor, bancada: a.bancada, real: a.real, status: a.ligado === false && st.porAgente[a.id].status !== 'operando' ? 'descanso' : st.porAgente[a.id].status, label: labelDe(a, st.porAgente[a.id]) })));
    const acerto = ags.reduce((s, a) => s + (st.porAgente[a.id].operacoes || 0), 0);
    S.cena.desenharTelao({
      titulo: `${platCfg().nome} · fechado hoje`,
      valor: fmtMoeda(st.fechadoHoje, moeda),
      positivo: st.fechadoHoje >= 0,
      curva: st.curva,
      linhas: [
        ['Em aberto', fmtMoeda(st.aberto, moeda, true), st.aberto >= 0 ? '#3ccf91' : '#f0727a'],
        ['Lançamentos hoje', String(st.lancamentosHoje)],
        ['Semana', fmtMoeda(st.semana, moeda, true), st.semana >= 0 ? '#3ccf91' : '#f0727a'],
        ['Agentes', `${st.operando} / ${ags.length} operando`],
        ['Operações no total', String(acerto)],
      ],
    });
    S.cena.desenharFaixa(ags.map((a) => ({ nome: `${a.numero} · ${a.nome.toUpperCase()} · HOJE`, valor: fmtMoeda(st.porAgente[a.id].fechadoHoje, moeda, true), v: st.porAgente[a.id].fechadoHoje })));
  }
  if (S.aberto) renderPainel();
  if (!$('mural').hidden) renderMural(st);
}

function renderPainel() {
  const a = agentesDoAndar().find((x) => x.id === S.aberto);
  if (!a) return fecharPainel();
  const s = statsAgente(a, opts());
  const b = BANCADAS[a.bancada];
  const m = s.moeda;
  $('pBancada').textContent = `Bancada ${b.nome}`;
  $('pNome').textContent = `${a.numero} ${a.nome}`;
  $('pSub').textContent = a.fonte === 'mt5'
    ? `Conta MT5 ${a.real ? 'REAL' : 'demo'} (somente leitura) · ${s.status === 'operando' ? 'Em operação' : 'Sem posição aberta'}${s.desatualizado ? ' · relatório atrasado' : ''}`
    : `Conta demo · ${a.symbol} ${a.tf} · ${a.ligado === false ? 'Desligado' : s.status === 'operando' ? 'Em operação' : 'Em descanso'}`;
  const put = (id, v, sinal = true) => {
    $(id).textContent = fmtMoeda(v, m, sinal);
    $(id).className = `num ${v > 0 ? 'up' : v < 0 ? 'down' : ''}`;
  };
  $('pEquity').textContent = fmtMoeda(s.equity, m);
  put('pHoje', s.fechadoHoje);
  put('pSemana', s.semana);
  put('pTotal', s.total);
  $('pDecisao').textContent = a.fonte === 'mt5' ? 'Esta conta é operada pelo seu MT5. O site só mostra o que o EA de relatório envia.' : a.ultimaDecisao ? `Última decisão (${hhmm(a.ultimaDecisao.t)}): ${a.ultimaDecisao.entrou ? 'entrou. ' : 'ficou de fora. '}${a.ultimaDecisao.motivo}` : 'Aguardando a próxima vela fechada para decidir.';
  $('pPersonalizar').hidden = a.fonte === 'mt5';
  $('pRealizado').textContent = fmtMoeda(s.fechadoHoje, m);
  $('pRealizado').classList.toggle('down', s.fechadoHoje < 0);
  $('pLanc').textContent = `${s.lancamentosHoje} lançamento${s.lancamentosHoje === 1 ? '' : 's'}`;
  grafico($('pGrafico'), S.abaP === 'drawdown' ? s.ddSerie : s.curva, { modo: S.abaP, moeda: m });
  $('pMaior').textContent = fmtMoeda(s.maior, m);
  $('pMenor').textContent = fmtMoeda(s.menor, m);
  $('pDD').textContent = fmtMoeda(s.ddMax, m);
  $('pSobre').textContent = a.fonte === 'mt5'
    ? 'Números enviados pelo EA NewPuroTrader_Relatorio rodando no seu MetaTrader 5. Ele só lê o histórico e manda para o site: não abre, não fecha e não altera ordens.'
    : `Conta demo simulada pelo newpurotrader. Estilo ${b.nome.toLowerCase()}: ${b.desc} Entra só no cenário favorecido com força mínima ${a.cfg.pontuacaoMin}, alvo de pelo menos ${String(a.cfg.rrMin).replace('.', ',')} vez o risco e ${String(a.cfg.riscoPct).replace('.', ',')}% do saldo por operação. Acerto até agora: ${s.acerto == null ? 'sem operações' : `${Math.round(s.acerto * 100)}% em ${s.operacoes}`}. Resultado passado não garante resultado futuro.`;
  $('pLog').innerHTML = (a.log || []).slice(-8).reverse().map((l) => `<li><time>${hhmm(l.t)}</time>${esc(l.texto)}</li>`).join('') || '<li>Nenhum movimento ainda.</li>';
  $('pAtual').textContent = `Atualizado · ${hhmm(Date.now())}`;
  // formulário (só preenche quando não está sendo editado)
  const f = $('pForm');
  if (a.fonte !== 'mt5' && !f.contains(document.activeElement)) {
    f.nome.value = a.nome;
    f.numero.value = a.numero;
    f.cor.value = a.cor;
    f.bancada.value = a.bancada;
    f.symbol.innerHTML = platCfg().ativos.filter((x) => x.contrato).map((x) => `<option value="${esc(x.symbol)}">${esc(x.symbol)} · ${esc(x.curto || x.nome)}</option>`).join('');
    f.symbol.value = a.symbol;
    f.tf.innerHTML = S.cfg.timeframes.map((t) => `<option>${t}</option>`).join('');
    f.tf.value = a.tf;
    f.ligado.checked = a.ligado !== false;
  }
}

function abrirPainel(id) {
  S.aberto = id;
  $('painel').hidden = false;
  renderPainel();
  render();
  $('painel').focus();
  S.cena?.focar(id);
}
function fecharPainel() {
  const id = S.aberto;
  S.aberto = null;
  $('painel').hidden = true;
  S.cena?.resetar();
  render();
  document.querySelector(`[data-ag="${CSS.escape(id || '')}"]`)?.focus();
}

function renderMural(st = statsAndar(agentesDoAndar(), opts())) {
  const m = moedaDe();
  $('muralTitulo').textContent = `${platCfg().nome} · fechados hoje`;
  $('mRealizado').textContent = fmtMoeda(st.fechadoHoje, m);
  $('mRealizado').classList.toggle('down', st.fechadoHoje < 0);
  $('mLanc').textContent = `${st.lancamentosHoje} lançamentos`;
  grafico($('mGrafico'), S.abaM === 'drawdown' ? st.ddSerie : st.curva, { modo: S.abaM, moeda: m });
  $('mMaior').textContent = fmtMoeda(st.maior, m);
  $('mMenor').textContent = fmtMoeda(st.menor, m);
  $('mDD').textContent = fmtMoeda(st.ddMax, m);
  $('mTabela').innerHTML = agentesDoAndar().map((a) => {
    const s = st.porAgente[a.id];
    const c = (v) => `<td class="${v > 0 ? 'up' : v < 0 ? 'down' : ''}">${fmtMoeda(v, s.moeda, true)}</td>`;
    return `<tr><td>${a.numero} · ${esc(a.nome)}</td><td>${a.fonte === 'mt5' ? 'MT5' : `${esc(a.symbol)} ${esc(a.tf)}`}</td>${c(s.fechadoHoje)}${c(s.semana)}<td>${s.acerto == null ? '—' : `${Math.round(s.acerto * 100)}% (${s.operacoes})`}</td></tr>`;
  }).join('');
}
function abrirMural() {
  $('mural').hidden = false;
  renderMural();
  $('muralFechar').focus();
}
function fecharMural() {
  $('mural').hidden = true;
  $('cardHoje').focus();
}

function renderAndares() {
  const nums = { mt5: '01', b3: '02', cripto: '03' };
  $('andares').innerHTML = S.cfg.plataformas.map((p, i) => `<button type="button" data-andar="${esc(p.id)}" aria-pressed="${p.id === S.plat}"><span class="num">${nums[p.id] || String(i + 1).padStart(2, '0')}</span><span><b>${esc(p.nome)}</b><small>${(S.andares[p.id] || []).length} agentes · ${esc(p.moeda)}</small></span></button>`).join('');
}

function trocarAndar(p) {
  if (!platCfg(p)) return;
  S.plat = p;
  store.setItem('npt-esc-andar', p);
  S.aberto = null;
  $('painel').hidden = true;
  S.simulado = false;
  renderAndares();
  render();
  ciclo();
}

// ---------- eventos ----------
function ligarEventos() {
  $('andares').addEventListener('click', (e) => {
    const b = e.target.closest('[data-andar]');
    if (b) trocarAndar(b.dataset.andar);
  });
  $('modoTotal').addEventListener('click', (e) => {
    const b = e.target.closest('[data-modo]');
    if (!b) return;
    S.modo = b.dataset.modo;
    $('modoTotal').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    render();
  });
  $('escLista').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ag]');
    if (b) abrirPainel(b.dataset.ag);
  });
  $('pFechar').onclick = fecharPainel;
  $('pVoltar').onclick = fecharPainel;
  for (const [aba, chave, fn] of [['pAba', 'abaP', renderPainel], ['mAba', 'abaM', () => renderMural()]]) {
    $(aba).addEventListener('click', (e) => {
      const b = e.target.closest('[data-aba]');
      if (!b) return;
      S[chave] = b.dataset.aba;
      $(aba).querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      fn();
    });
  }
  $('cardHoje').onclick = abrirMural;
  $('muralFechar').onclick = fecharMural;
  $('mural').addEventListener('click', (e) => e.target === $('mural') && fecharMural());
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!$('mural').hidden) fecharMural();
    else if (S.aberto) fecharPainel();
  });
  $('zMais').onclick = () => S.cena?.zoomMais();
  $('zMenos').onclick = () => S.cena?.zoomMenos();
  $('zReset').onclick = () => S.cena?.resetar();
  $('btnMusica').onclick = () => $('btnMusica').setAttribute('aria-pressed', String(S.som.musica(!S.som.tocando())));
  $('btnSom').onclick = () => $('btnSom').setAttribute('aria-pressed', String(S.som.efeitos(!S.som.efeitosLigados())));
  $('btnFoto').onclick = () => {
    if (!S.cena) return;
    const a = document.createElement('a');
    a.href = S.cena.pngDataUrl();
    a.download = `escritorio-newpurotrader-${S.plat}.png`;
    a.click();
  };
  $('btnNovo').onclick = () => {
    const lista = S.andares[S.plat];
    if (lista.length >= MAX_AGENTES) return toast(`Limite de ${MAX_AGENTES} agentes por andar.`);
    const at = platCfg().ativos.find((x) => x.contrato);
    const numero = Math.max(0, ...lista.map((a) => a.numero)) + 1;
    const ag = createAgente({ numero, nome: `Agente ${numero}`, bancada: 'daytraders', symbol: at.symbol, tf: 'M15' }, { plataforma: S.plat, moeda: moedaDe() });
    lista.push(ag);
    salvar();
    renderAndares();
    abrirPainel(ag.id);
    $('pPersonalizar').open = true;
    toast(`Agente ${numero} contratado. Escolha o ativo e o estilo dele.`);
  };
  $('pForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const a = (S.andares[S.plat] || []).find((x) => x.id === S.aberto);
    if (!a) return;
    const f = e.target;
    const mudouMercado = a.symbol !== f.symbol.value || a.tf !== f.tf.value;
    if (mudouMercado && a.conta.posicoes.length) return toast('Feche ou espere as posições abertas antes de trocar o ativo ou o tempo gráfico.');
    const novaBanc = f.bancada.value;
    Object.assign(a, {
      nome: f.nome.value.trim().slice(0, 24) || a.nome,
      numero: Math.max(1, Math.min(999, Math.round(+f.numero.value) || a.numero)),
      cor: f.cor.value,
      symbol: f.symbol.value,
      tf: f.tf.value,
      ligado: f.ligado.checked,
    });
    if (novaBanc !== a.bancada) {
      const novo = createAgente({ ...a, bancada: novaBanc, cfg: undefined }, { plataforma: S.plat, moeda: moedaDe() });
      a.bancada = novaBanc;
      a.cfg = novo.cfg;
    }
    if (mudouMercado) {
      a.conta.ordens = [];
      a.ultimaVelaDecidida = null;
    }
    salvar();
    render();
    toast('Agente atualizado.');
    if (mudouMercado) ciclo();
  });
  $('pZerar').onclick = () => {
    const a = (S.andares[S.plat] || []).find((x) => x.id === S.aberto);
    if (!a || !confirm(`Zerar a conta demo de ${a.nome}? O histórico dele será apagado.`)) return;
    a.conta = createAgente(a, { plataforma: S.plat, moeda: moedaDe() }).conta;
    a.log = [];
    salvar();
    render();
  };
  $('pDemitir').onclick = () => {
    const lista = S.andares[S.plat];
    const a = lista.find((x) => x.id === S.aberto);
    if (!a || !confirm(`Demitir ${a.nome}? A conta demo dele some do escritório.`)) return;
    S.andares[S.plat] = lista.filter((x) => x.id !== a.id);
    salvar();
    fecharPainel();
    renderAndares();
  };
}

async function iniciarCena() {
  try {
    const teste = document.createElement('canvas');
    if (!(teste.getContext('webgl2') || teste.getContext('webgl'))) throw new Error('sem webgl');
    const { criarCena } = await import('./cena.js');
    S.cena = criarCena($('palco'), {
      reduzirMovimento: reduzir,
      onSelect: (p) => (p.tipo === 'mural' ? abrirMural() : abrirPainel(p.id)),
    });
  } catch {
    $('semWebgl').hidden = false;
  }
}

async function iniciar() {
  const me = await api('/api/me');
  if (me.data.authAtivo && !me.data.usuario && !me.data.admin) {
    location.replace('/#/mesa');
    return;
  }
  const cfg = await api('/api/config');
  if (!cfg.ok) {
    toast('Não foi possível carregar a configuração do site.');
    return;
  }
  S.cfg = cfg.data;
  if (!platCfg()) S.plat = S.cfg.plataformaPadrao || S.cfg.plataformas[0].id;
  ligarEventos();
  const pCena = iniciarCena();
  await Promise.all([carregar(), carregarMt5()]);
  renderAndares();
  await pCena;
  render();
  ciclo();
  setInterval(ciclo, 5000);
  setInterval(carregarMt5, 60000);
  document.addEventListener('visibilitychange', () => !document.hidden && ciclo());
}

iniciar();
// para testes no navegador
window.__escritorio = S;
