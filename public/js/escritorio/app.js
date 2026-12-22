// O Escritório: controla os andares, roda os agentes (contas demo), desenha a cena e os painéis.
import { api } from '../access.js';
import {
  BANCADAS, MAX_AGENTES, andarPadrao, createAgente, stepAgente, statsAndar, statsAgente, agenteMt5,
  serializarAndar, carregarAndar, inicioDiaBrasilia, inicioSemanaBrasilia, horaBrasilia,
} from './agentes.js';
import { criarSom } from './som.js';
import { processCandles, processLive } from '../demo.js';
import {
  FUNCOES, AREAS, AUTONOMIAS, equipePadrao, descansando, minutosDescanso, recompensa, aplicarRecompensa, coachRodada,
  montarIdeia, avaliarRisco, rotear, executar, avancarSombra, humorNovo,
} from './equipe.js';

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
  equipe: {},
  ideias: {},
  sombras: {},
  sugestoes: {},
  radar: {}, // symbol -> resposta de /api/personalidades
  radarEm: {},
  autonomia: store.getItem('npt-esc-autonomia') || '90',
  ultimoController: 0,
  ultimoQuant: 0,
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
const tradersDoAndar = () => [...(S.andares[S.plat] || []), ...(S.plat === 'mt5' ? S.mt5 : [])];
const equipeDoAndar = () => S.equipe[S.plat] || [];
const agentesDoAndar = () => [...tradersDoAndar(), ...equipeDoAndar()];
const membro = (funcao) => equipeDoAndar().find((m) => m.funcao === funcao && m.ligado !== false);
const ideiasDoAndar = () => (S.ideias[S.plat] = S.ideias[S.plat] || []);
const pendentesHead = () => ideiasDoAndar().filter((i) => i.status === 'pendente').length + alertasPendentes().length + (S.sugestoes[S.plat] || []).filter((x) => !x.decidida).length;
function alertasPendentes() {
  const out = [];
  const simbolos = new Set((S.andares[S.plat] || []).map((a) => a.symbol));
  for (const sym of simbolos) for (const a of S.radar[sym]?.alertas || []) if (!a.decisao) out.push(a);
  return out;
}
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
  for (const [p, eq] of Object.entries(S.equipe)) store.setItem(`npt-esc-eq-${p}`, JSON.stringify(eq));
  for (const [p, li] of Object.entries(S.ideias)) store.setItem(`npt-esc-ideias-${p}`, JSON.stringify(li.slice(-60)));
  for (const [p, li] of Object.entries(S.sombras)) store.setItem(`npt-esc-sombras-${p}`, JSON.stringify(li.slice(-40)));
  if (!S.sincroniza) return;
  clearTimeout(salvar.tm);
  salvar.tm = setTimeout(() => {
    const valor = { versao: 1, atualizado: Date.now(), autonomia: S.autonomia, equipe: S.equipe, andares: Object.fromEntries(Object.entries(S.andares).map(([p, a]) => [p, JSON.parse(serializarAndar(a)).agentes])) };
    api('/api/dados/escritorio', { method: 'POST', body: { valor } }).catch(() => {});
  }, 4000);
}

async function carregar() {
  for (const p of S.cfg.plataformas) {
    const raw = store.getItem(`npt-esc-${p.id}`);
    S.andares[p.id] = raw ? carregarAndar(raw, p.id, p.moeda) : andarPadrao(p.id, p.moeda);
    for (const a of S.andares[p.id]) a.humor = a.humor || humorNovo();
    const ler = (k, def) => {
      try {
        const v = JSON.parse(store.getItem(k));
        return Array.isArray(v) ? v : def;
      } catch {
        return def;
      }
    };
    S.equipe[p.id] = ler(`npt-esc-eq-${p.id}`, null)?.filter((m) => FUNCOES[m.funcao]) || equipePadrao(p.id);
    S.ideias[p.id] = ler(`npt-esc-ideias-${p.id}`, []);
    S.sombras[p.id] = ler(`npt-esc-sombras-${p.id}`, []);
  }
  const r = await api('/api/dados/escritorio').catch(() => null);
  if (r?.ok && r.data.sincronizado) {
    S.sincroniza = true;
    const v = r.data.valor;
    const localAt = Number(store.getItem('npt-esc-atualizado') || 0);
    if (v?.versao === 1 && v.andares && v.atualizado > localAt) {
      for (const [p, ags] of Object.entries(v.andares)) if (S.andares[p] && Array.isArray(ags) && ags.length) S.andares[p] = ags;
      for (const [p, eq] of Object.entries(v.equipe || {})) if (S.equipe[p] && Array.isArray(eq) && eq.length) S.equipe[p] = eq.filter((m) => FUNCOES[m.funcao]);
      if (AUTONOMIAS[v.autonomia]) S.autonomia = v.autonomia;
    }
  }
}

async function carregarMt5() {
  const r = await api('/api/escritorio').catch(() => null);
  if (!r?.ok) return;
  S.mt5 = (r.data.contas || []).map(agenteMt5);
  S.recebeRelatorios = r.data.recebeRelatorios;
}

// ---------- radar de personalidades (a cada 5 min por ativo do andar) ----------
async function atualizarRadar(symbol) {
  if (Date.now() - (S.radarEm[symbol] || 0) < 5 * 60e3) return;
  S.radarEm[symbol] = Date.now();
  const r = await api(`/api/personalidades?symbol=${encodeURIComponent(symbol)}`).catch(() => null);
  if (!r?.ok) return;
  const antes = new Set((S.radar[symbol]?.alertas || []).map((a) => a.id));
  S.radar[symbol] = r.data;
  const novos = r.data.alertas.filter((a) => !antes.has(a.id) && !a.decisao);
  const vip = membro('personalidades');
  const news = membro('noticias');
  const now = Date.now();
  if (news && r.data.alertas.length) logEq(news, now, `${r.data.alertas.length} notícia${r.data.alertas.length > 1 ? 's' : ''} de ${symbol} com personalidade citada.`);
  if (vip) for (const a of novos) {
    logEq(vip, now, `${a.nome} em ${symbol}: estudo pronto, levei para a Caixa do Head.`);
    toast(`Radar: ${a.nome} falou sobre ${symbol}. Aprove ou não na Caixa do Head.`);
  }
}

function logEq(ag, t, texto) {
  ag.log = ag.log || [];
  ag.log.push({ t, texto });
  if (ag.log.length > 60) ag.log.splice(0, ag.log.length - 60);
  ag.ultimaAcao = { t, texto };
}

const trabalha = (funcao, now) => {
  const m = membro(funcao);
  return m && !descansando(m, now) ? m : null;
};

// recompensa quem participou de uma ideia que fechou
function premiarEquipe(ideia, r, now) {
  const lucro = r > 0;
  const rec = recompensa({ r, seguiuPlano: true, lucro });
  const quem = ['estrategista', 'tecnico', 'risco', ...(ideia.favor?.length ? ['personalidades'] : [])].map(membro).filter(Boolean);
  for (const m of quem) aplicarRecompensa(m, { ...rec, minutos: lucro ? 10 : 0, xp: Math.max(1, Math.round(rec.xp / 2)), motivo: lucro ? `ideia de ${ideia.symbol} fechou no alvo` : 'ideia fechou no stop, dentro do plano' }, now, { podeDescansarAgora: false });
}

// ---------- motor: o comitê do andar ----------
async function ciclo() {
  const now = Date.now();
  const traders = S.andares[S.plat] || [];
  const grupos = new Map();
  for (const a of traders) {
    const k = `${a.symbol}|${a.tf}`;
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(a);
  }
  for (const sym of new Set(traders.map((a) => a.symbol))) atualizarRadar(sym);
  const ideias = ideiasDoAndar();
  // expira o que ficou esperando o Head por mais de 30 min (o mercado já andou)
  for (const i of ideias) if (i.status === 'pendente' && now - i.t > 30 * 60e3) {
    i.status = 'expirada';
    i.motivoFinal = 'Expirou esperando o Head (30 min).';
  }
  await Promise.all([...grupos].map(async ([k, ags]) => {
    const cache = S.snaps.get(k);
    const intervalo = Math.max(15000, cache?.snap?.pollMs || 30000);
    if ((cache && now - cache.em < intervalo) || S.buscando.has(k)) return;
    S.buscando.add(k);
    try {
      const [symbol, tf] = k.split('|');
      const r = await api(`/api/snapshot?symbol=${encodeURIComponent(symbol)}&tf=${tf}`);
      if (!r.ok || r.data.erro) throw new Error(r.data.erro || `HTTP ${r.status}`);
      const snap = r.data;
      S.snaps.set(k, { snap, em: Date.now() });
      if (snap.status?.simulado) S.simulado = true;
      const contrato = ativo(symbol)?.contrato;
      const closed = snap.candles.slice(0, -1);
      const live = snap.candles.at(-1);
      const mercadoAberto = snap.status?.mercado?.aberto !== false;
      // sombras das ideias vetadas: o veto salvou ou custou?
      for (const sb of (S.sombras[S.plat] || []).filter((x) => x.symbol === symbol && !x.desfecho)) {
        avancarSombra(sb, closed);
        if (sb.desfecho) {
          const quem = membro(sb.vetadoPor) || membro('risco');
          if (quem && sb.desfecho === 'teria batido o stop') aplicarRecompensa(quem, { minutos: 10, dopamina: 15, xp: 8, motivo: `o veto em ${symbol} evitou um stop` }, now, { podeDescansarAgora: false });
          else if (quem) logEq(quem, now, `A ideia vetada em ${symbol} ${sb.desfecho}. Sem punição: veto é proteção.`);
        }
      }
      for (const ag of ags) {
        // 1) cuida das posições: stop e alvo vela a vela
        const ev = [...processCandles(ag.conta, symbol, closed), ...(live ? processLive(ag.conta, symbol, live) : [])];
        for (const e of ev) {
          if (e.tipo !== 'fechada') continue;
          const r = e.r ?? (e.resultado > 0 ? 1 : -1);
          const seguiuPlano = e.motivo === 'stop' || e.motivo === 'alvo';
          aplicarRecompensa(ag, recompensa({ r, seguiuPlano, lucro: e.resultado > 0 }), now, { podeDescansarAgora: false });
          ag.humor.perdasSeguidas = e.resultado < 0 ? (ag.humor.perdasSeguidas || 0) + 1 : 0;
          if (ag.humor.perdasSeguidas >= 2) {
            ag.humor.descansoAte = now + 15 * 60e3;
            ag.humor.motivo = 'Pausa de revisão de 15 min depois de 2 perdas seguidas (coach).';
            ag.humor.perdasSeguidas = 0;
            const coach = membro('coach');
            if (coach) logEq(coach, now, `Mandei ${ag.nome} pausar 15 min para revisão, depois de 2 perdas seguidas.`);
          }
          const ideia = ideias.find((i) => i.id === e.projecao?.ideia);
          if (ideia) {
            ideia.status = 'fechada';
            ideia.resultado = e.resultado;
            ideia.r = e.r;
            premiarEquipe(ideia, r, now);
          }
          S.som.efeito(e.resultado >= 0 ? 'ganho' : 'perda');
          toast(`${ag.numero} · ${ag.nome}: ${e.desfecho} (${fmtMoeda(e.resultado, ag.conta.moeda, true)})`);
        }
        // 2) uma ideia por vela fechada, se o trader estiver na mesa
        const lastT = closed.at(-1)?.t;
        if (!ag.ligado || lastT == null || ag.ultimaVelaDecidida === lastT) continue;
        ag.ultimaVelaDecidida = lastT;
        if (descansando(ag, now)) continue;
        const tec = trabalha('tecnico', now);
        const pm = trabalha('estrategista', now);
        if (!tec || !pm) {
          ag.ultimaDecisao = { t: now, entrou: false, motivo: `${!tec ? 'O analista técnico' : 'O estrategista'} está no descanso: sem ideia nesta vela.` };
          continue;
        }
        const { ideia, motivo } = montarIdeia({ trader: ag, snap, ctx: { agora: horaBrasilia(), hojeInicioMs: inicioDiaBrasilia(), mercadoAberto }, personalidades: S.radar[symbol]?.alertas || [], now });
        if (!ideia) {
          ag.ultimaDecisao = { t: now, entrou: false, motivo };
          continue;
        }
        logEq(pm, now, `Ideia: ${ideia.lado} ${symbol} ${tf} para ${ag.nome}. ${ideia.titulo}.`);
        logEq(tec, now, `Cenário de ${symbol}: ${ideia.titulo} (força ${ideia.forca}).`);
        ideias.push(ideia);
        // 3) risco
        const rk = trabalha('risco', now);
        const st = statsAndar(tradersDoAndar(), opts());
        const avaliacao = rk ? avaliarRisco(ideia, { traders, resultadoDia: st.fechadoHoje, saldoAndar: traders.reduce((s2, t) => s2 + t.conta.saldoInicial, 0) }) : null;
        if (avaliacao && !avaliacao.ok) {
          ideia.status = 'vetada';
          ideia.motivoFinal = `Risco vetou: ${avaliacao.motivo}`;
          logEq(rk, now, `Vetei ${symbol}: ${avaliacao.motivo}`);
          (S.sombras[S.plat] = S.sombras[S.plat] || []).push({ ...ideia, vetadoPor: 'risco' });
          ag.ultimaDecisao = { t: now, entrou: false, motivo: ideia.motivoFinal };
          continue;
        }
        ideia.pareceres.push(rk ? `Risco: ${avaliacao.motivo}` : 'Risco: o gestor está no descanso, a ideia sobe para o Head.');
        if (rk) logEq(rk, now, `Aprovei o risco de ${symbol}.`);
        // 4) compliance + autonomia
        const cp = trabalha('compliance', now);
        const rota = rotear(ideia, { autonomia: rk && cp ? S.autonomia : 'manual', mercadoAberto });
        ideia.pareceres.push(`Compliance: ${rota.motivo}`);
        if (cp) logEq(cp, now, `${symbol}: ${rota.motivo}`);
        if (rota.destino === 'bloqueada') {
          ideia.status = 'bloqueada';
          ideia.motivoFinal = rota.motivo;
          (S.sombras[S.plat] = S.sombras[S.plat] || []).push({ ...ideia, vetadoPor: 'compliance' });
          ag.ultimaDecisao = { t: now, entrou: false, motivo: rota.motivo };
        } else if (rota.destino === 'head') {
          ideia.status = 'pendente';
          ag.ultimaDecisao = { t: now, entrou: false, motivo: 'Ideia esperando o Head na Caixa.' };
          toast(`Nova ideia esperando você: ${ideia.lado} ${symbol}.`);
          S.som.efeito('entrada');
        } else executarIdeia(ideia, ag, live?.c ?? closed.at(-1).c, now);
      }
    } catch (e) {
      S.erro = e.message;
    } finally {
      S.buscando.delete(k);
    }
  }));
  rotinasEquipe(now);
  store.setItem('npt-esc-atualizado', String(Date.now()));
  salvar();
  render();
}

function executarIdeia(ideia, trader, preco, now) {
  try {
    executar(trader, ideia, { contrato: ativo(ideia.symbol)?.contrato, preco, now });
    ideia.status = 'executada';
    trader.ultimaDecisao = { t: now, entrou: true, motivo: `${ideia.titulo} (${ideia.pareceres.at(-1)})` };
    S.som.efeito('entrada');
  } catch (e) {
    ideia.status = 'recusada';
    ideia.motivoFinal = e.message;
    trader.ultimaDecisao = { t: now, entrou: false, motivo: e.message };
  }
}

// controller, quant e coach
function rotinasEquipe(now) {
  const todos = agentesDoAndar().filter((a) => a.fonte !== 'mt5');
  coachRodada(todos, now);
  const ctrl = trabalha('controller', now);
  if (ctrl && now - S.ultimoController > 10 * 60e3) {
    S.ultimoController = now;
    const st = statsAndar(tradersDoAndar(), opts());
    logEq(ctrl, now, `Fechamento parcial: ${fmtMoeda(st.fechadoHoje, moedaDe(), true)} hoje em ${st.lancamentosHoje} lançamentos, ${fmtMoeda(st.aberto, moedaDe(), true)} em aberto, DD do dia ${fmtMoeda(st.ddMax, moedaDe())}.`);
  }
  const q = trabalha('quant', now);
  if (q && now - S.ultimoQuant > 30 * 60e3) {
    S.ultimoQuant = now;
    const sug = (S.sugestoes[S.plat] = S.sugestoes[S.plat] || []);
    for (const t of S.andares[S.plat] || []) {
      const h = t.conta.historico;
      if (h.length < 10 || sug.some((x) => x.agente === t.id && !x.decidida)) continue;
      const ac = h.filter((x) => x.resultado > 0).length / h.length;
      const exp = h.reduce((a, x) => a + (x.r ?? 0), 0) / h.length;
      if (exp < 0) {
        sug.push({ id: `s${now.toString(36)}${t.numero}`, t: now, agente: t.id, texto: `${t.nome} tem expectativa de ${exp.toFixed(2).replace('.', ',')}R em ${h.length} operações (acerto ${Math.round(ac * 100)}%). Sugiro subir a força mínima de ${t.cfg.pontuacaoMin} para ${Math.min(90, t.cfg.pontuacaoMin + 10)}.`, campo: 'pontuacaoMin', valor: Math.min(90, t.cfg.pontuacaoMin + 10) });
        logEq(q, now, `Sugestão para ${t.nome} enviada ao Head.`);
      }
    }
  }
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
function labelEquipe(m, now) {
  const f = FUNCOES[m.funcao];
  const min = minutosDescanso(m, now);
  return { numero: f.sigla, nome: m.nome, v: 0, valor: min ? `☕ ${min} min` : '', cls: 'rest', aria: `${m.nome}, ${f.cargo}, ${min ? `descansando ${min} minutos` : 'trabalhando'}. Abrir detalhes.` };
}

function labelDe(a, s) {
  const now = Date.now();
  if (descansando(a, now)) return { numero: a.numero, nome: a.nome, v: 0, valor: `☕ ${minutosDescanso(a, now)} min`, cls: 'rest', aria: `${a.nome} descansando. Abrir detalhes.` };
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
  const now = Date.now();
  const ags = tradersDoAndar();
  const eq = equipeDoAndar();
  const st = statsAndar(ags, opts());
  const moeda = moedaDe();
  const total = S.modo === 'abertos' ? st.aberto : S.modo === 'ambos' ? st.fechadoHoje + st.aberto : st.fechadoHoje;
  $('resumoTitulo').textContent = S.modo === 'abertos' ? 'Em aberto agora' : S.modo === 'ambos' ? 'Fechados + em aberto' : 'Fechados hoje';
  $('totalValor').textContent = fmtMoeda(total, moeda);
  $('totalValor').parentElement.classList.toggle('neg', total < 0);
  const eqTrab = eq.filter((m) => !descansando(m, now)).length;
  const fora = [...ags, ...eq].filter((a) => descansando(a, now)).length;
  $('statusTexto').textContent = `${st.operando} operando · ${eqTrab} na equipe trabalhando · ${fora} no descanso`;
  $('hojeValor').textContent = fmtMoeda(st.fechadoHoje, moeda);
  $('hojeValor').classList.toggle('down', st.fechadoHoje < 0);
  $('atualizado').textContent = `Atualizado · ${new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }).format(new Date())}`;
  $('operandoTxt').textContent = `${st.operando} / ${ags.length} traders · ${eq.length} na equipe`;
  const pend = pendentesHead();
  $('headBadge').hidden = !pend;
  $('headBadge').textContent = String(pend);
  const alertas = alertasPendentes().length;
  $('radarBadge').hidden = !alertas;
  $('radarBadge').textContent = String(alertas);
  S.cena?.setHeadPendentes(pend);
  const avisos = [];
  avisos.push('Contas demo dos robôs: cotações reais, dinheiro simulado. Os robôs trabalham enquanto o escritório está aberto; ao voltar, eles conferem stop e alvo nas velas que passaram.');
  if (S.simulado) avisos.unshift('Atenção: alguma fonte de preço caiu e há agentes operando com dados SIMULADOS.');
  $('aviso').textContent = avisos[0];
  $('aviso').classList.toggle('warn', S.simulado);

  // lista acessível
  const itemTrader = (a) => {
    const s = st.porAgente[a.id];
    const rest = descansando(a, now);
    return `<li><button type="button" data-ag="${esc(a.id)}" aria-current="${S.aberto === a.id}">
      <span class="cor" style="background:${esc(a.cor)}"></span><span class="nm">${a.numero} · ${esc(a.nome)}</span>
      <span class="v ${s.fechadoHoje < 0 ? 'down' : s.fechadoHoje > 0 ? 'up' : ''}">${fmtMoeda(s.fechadoHoje, s.moeda, true)}</span>
      <span class="sub">${a.fonte === 'mt5' ? `MT5 ${a.real ? 'real' : 'demo'}` : `${esc(a.symbol)} ${esc(a.tf)}`} · <i class="${s.status === 'operando' && !rest ? '' : 'off'}">${rest ? `☕ ${minutosDescanso(a, now)} min` : s.status === 'operando' ? 'operando' : a.ligado === false ? 'desligado' : 'na mesa'}</i></span>
    </button></li>`;
  };
  const itemEq = (m) => {
    const f = FUNCOES[m.funcao];
    const rest = descansando(m, now);
    return `<li><button type="button" data-ag="${esc(m.id)}" aria-current="${S.aberto === m.id}">
      <span class="cor" style="background:${esc(m.cor)}"></span><span class="nm">${esc(m.nome)} · ${esc(f.sigla)}</span>
      <span class="v">Nv ${m.humor?.nivel || 1}</span>
      <span class="sub">${esc(f.cargo)} · <i class="${rest ? 'off' : ''}">${rest ? `☕ ${minutosDescanso(m, now)} min` : 'trabalhando'}</i></span>
    </button></li>`;
  };
  const grupo = (t) => `<li class="grupo" aria-hidden="true">${t}</li>`;
  $('escLista').innerHTML = grupo('Execução') + (ags.map(itemTrader).join('') || '<li class="muted" style="padding:8px">Nenhum trader neste andar.</li>')
    + ['research', 'risco', 'diretoria'].map((ar) => grupo(AREAS[ar].nome) + eq.filter((m) => m.area === ar).map(itemEq).join('')).join('');
  $('btnNovo').disabled = (S.andares[S.plat] || []).length >= MAX_AGENTES;

  // cena
  if (S.cena) {
    S.cena.atualizarAgentes([
      // trader na bancada quando está ligado (cuidando da mesa) e fora do descanso; no lounge quando descansa
      ...ags.map((a) => ({ id: a.id, cor: a.cor, bancada: a.bancada, real: a.real, status: descansando(a, now) || (a.ligado === false && st.porAgente[a.id].status !== 'operando') ? 'descanso' : 'operando', label: labelDe(a, st.porAgente[a.id]) })),
      ...eq.map((m) => ({ id: m.id, cor: m.cor, bancada: m.area, status: m.ligado === false || descansando(m, now) ? 'descanso' : 'operando', label: labelEquipe(m, now) })),
    ]);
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
        ['Agentes', `${st.operando} / ${ags.length} posicionados`],
        ['Operações no total', String(acerto)],
      ],
    });
    S.cena.desenharFaixa(ags.map((a) => ({ nome: `${a.numero} · ${a.nome.toUpperCase()} · HOJE`, valor: fmtMoeda(st.porAgente[a.id].fechadoHoje, moeda, true), v: st.porAgente[a.id].fechadoHoje })));
  }
  if (S.aberto) renderPainel();
  if (!$('mural').hidden) renderMural(st);
}

function renderHumor(a) {
  const now = Date.now();
  const h = a.humor || humorNovo();
  $('pDopa').textContent = `${Math.round(h.dopamina)}%`;
  $('pDopaBar').style.width = `${Math.round(h.dopamina)}%`;
  $('pNivel').textContent = String(h.nivel);
  $('pXp').textContent = String(h.xp);
  $('pDescanso').textContent = descansando(a, now) ? `☕ ${minutosDescanso(a, now)} min · ${h.motivo || ''}` : h.filaMin ? `${h.filaMin} min de descanso na fila` : '';
}

function renderPainelEquipe(m) {
  const f = FUNCOES[m.funcao];
  $('pBancada').textContent = AREAS[m.area].nome;
  $('pNome').textContent = `${m.nome} · ${f.cargo}`;
  $('pSub').textContent = `${descansando(m, Date.now()) ? 'No descanso' : 'Trabalhando'} · função ${f.sigla}`;
  $('pFuncao').hidden = false;
  $('pSkill').textContent = f.skill;
  $('pEntradas').textContent = f.entradas.join(', ');
  $('pSaidas').textContent = f.saidas.join(', ');
  $('pKpi').textContent = f.kpi;
  $('pInsp').textContent = f.inspiracao;
  renderHumor(m);
  $('pKpis').hidden = true;
  $('pGraficoBloco').hidden = true;
  $('pPersonalizar').hidden = true;
  $('pDecisao').textContent = m.ultimaAcao ? `Última ação (${hhmm(m.ultimaAcao.t)}): ${m.ultimaAcao.texto}` : 'Aguardando o próximo ciclo do comitê.';
  $('pSobre').textContent = 'A equipe não opera conta própria: ela analisa, aprova, veta, confere e sugere. Quem executa são os traders, sempre na conta demo. Recompensa: descanso quando o trabalho dela vira resultado dentro do plano.';
  $('pLog').innerHTML = (m.log || []).slice(-10).reverse().map((l) => `<li><time>${hhmm(l.t)}</time>${esc(l.texto)}</li>`).join('') || '<li>Nenhuma ação ainda.</li>';
  $('pAtual').textContent = `Atualizado · ${hhmm(Date.now())}`;
}

function renderPainel() {
  const eqm = equipeDoAndar().find((x) => x.id === S.aberto);
  if (eqm) return renderPainelEquipe(eqm);
  const a = tradersDoAndar().find((x) => x.id === S.aberto);
  if (!a) return fecharPainel();
  $('pFuncao').hidden = true;
  $('pKpis').hidden = false;
  $('pGraficoBloco').hidden = false;
  if (a.fonte !== 'mt5') renderHumor(a);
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

function renderMural(st = statsAndar(tradersDoAndar(), opts())) {
  const m = moedaDe();
  $('muralTitulo').textContent = `${platCfg().nome} · fechados hoje`;
  $('mRealizado').textContent = fmtMoeda(st.fechadoHoje, m);
  $('mRealizado').classList.toggle('down', st.fechadoHoje < 0);
  $('mLanc').textContent = `${st.lancamentosHoje} lançamentos`;
  grafico($('mGrafico'), S.abaM === 'drawdown' ? st.ddSerie : st.curva, { modo: S.abaM, moeda: m });
  $('mMaior').textContent = fmtMoeda(st.maior, m);
  $('mMenor').textContent = fmtMoeda(st.menor, m);
  $('mDD').textContent = fmtMoeda(st.ddMax, m);
  $('mTabela').innerHTML = tradersDoAndar().map((a) => {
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
  $('andares').innerHTML = S.cfg.plataformas.map((p, i) => `<button type="button" data-andar="${esc(p.id)}" aria-pressed="${p.id === S.plat}"><span class="num">${nums[p.id] || String(i + 1).padStart(2, '0')}</span><span><b>${esc(p.nome)}</b><small>${(S.andares[p.id] || []).length} traders + ${(S.equipe[p.id] || []).length} · ${esc(p.moeda)}</small></span></button>`).join('');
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

// ---------- Caixa do Head (a rédea) e Radar ----------
const fmtPx = (sym, v) => (v == null ? '—' : new Intl.NumberFormat('pt-BR', { maximumFractionDigits: S.cfg.symbols?.[sym]?.decimals ?? 2, minimumFractionDigits: S.cfg.symbols?.[sym]?.decimals ?? 2 }).format(v));
const pct = (x) => (x == null ? '—' : `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toFixed(1).replace('.', ',')}%`);

function chipsEstudo(a) {
  const r = a.direcao && a.estudo?.[a.direcao];
  if (!r) return `<span class="chip">${esc(a.motivoEstudo || 'Sem histórico desta pessoa para este ativo ainda.')}</span>`;
  return ['d1', 'd7', 'd30'].map((k) => (r[k] ? `<span class="chip ${r[k].media >= 0 ? 'up' : 'down'}">${k === 'd1' ? '1 dia' : k === 'd7' ? '7 dias' : '30 dias'}: ${pct(r[k].media)} · subiu ${r[k].subiu}, caiu ${r[k].caiu}</span>` : '')).join('');
}

function cardFala(a, comBotoes = true) {
  const dec = a.decisao;
  return `<article class="esc-card ${a.direcao === 'alta' ? 'compra' : a.direcao === 'baixa' ? 'venda' : ''}">
    <div class="topo"><b>${esc(a.nome)} · ${esc(a.symbol)}</b><small>${esc(a.cargo)} · ${hhmm(a.t)}</small></div>
    <p>${a.url ? `<a href="${esc(a.url)}" target="_blank" rel="noopener noreferrer">${esc(a.titulo)}</a>` : esc(a.titulo)}${a.fonte ? ` <span class="muted">(${esc(a.fonte)})</span>` : ''}</p>
    <div class="chips"><span class="chip ${a.direcao === 'alta' ? 'up' : a.direcao === 'baixa' ? 'down' : ''}">Fala pesa para ${esc(a.direcao || 'nenhum lado claro')}</span><span class="chip">impacto ${a.impacto}</span>${chipsEstudo(a)}</div>
    <p>${esc(a.texto)}</p>
    ${dec ? `<p class="decidido ${dec.decisao === 'aprovado' ? 'up' : 'down'}">${dec.decisao === 'aprovado' ? 'Aprovada' : 'Não aprovada'} por ${esc(dec.por)} às ${hhmm(dec.em)}.</p>` : comBotoes ? `<div class="acoes"><button class="btn aprovar" type="button" data-fala="${esc(a.id)}" data-ok="1">Aprovar</button><button class="btn btn-ghost reprovar" type="button" data-fala="${esc(a.id)}" data-ok="0">Não aprovar</button></div>` : ''}
  </article>`;
}

function renderCaixa() {
  document.querySelectorAll('input[name="autonomia"]').forEach((r) => (r.checked = r.value === S.autonomia));
  $('autonomiaTexto').textContent = AUTONOMIAS[S.autonomia];
  const pend = ideiasDoAndar().filter((i) => i.status === 'pendente');
  $('caixaIdeias').innerHTML = pend.map((i) => {
    const t = (S.andares[S.plat] || []).find((x) => x.id === i.traderId);
    return `<article class="esc-card ${i.lado}">
      <div class="topo"><b>${i.lado === 'compra' ? 'Compra' : 'Venda'} ${esc(i.symbol)} ${esc(i.tf)}</b><small>para ${esc(t?.nome || 'trader')} · ${hhmm(i.t)}</small></div>
      <div class="niveis"><span>Entrada <b>${fmtPx(i.symbol, i.entrada)}</b></span><span>Stop <b>${fmtPx(i.symbol, i.stop)}</b></span><span>Alvo <b>${fmtPx(i.symbol, i.alvo)}</b></span><span>Alvo/risco <b>${String(i.rr).replace('.', ',')}×</b></span><span>Força <b>${i.forca}</b></span><span>Risco <b>${String(i.riscoPct).replace('.', ',')}%</b></span></div>
      <ul>${[...i.tese, ...i.pareceres].map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      <div class="acoes"><button class="btn aprovar" type="button" data-ideia="${esc(i.id)}" data-ok="1">Aprovar e executar na demo</button><button class="btn btn-ghost reprovar" type="button" data-ideia="${esc(i.id)}" data-ok="0">Não aprovar</button></div>
    </article>`;
  }).join('') || '<p class="esc-vazio">Nenhuma ideia esperando você agora.</p>';
  $('caixaFalas').innerHTML = alertasPendentes().map((a) => cardFala(a)).join('') || '<p class="esc-vazio">Nenhuma fala nova de personalidade nos ativos deste andar.</p>';
  const sug = (S.sugestoes[S.plat] || []).filter((x) => !x.decidida);
  $('caixaSugestoes').innerHTML = sug.map((x) => `<article class="esc-card"><p>${esc(x.texto)}</p><div class="acoes"><button class="btn aprovar" type="button" data-sug="${esc(x.id)}" data-ok="1">Aplicar</button><button class="btn btn-ghost" type="button" data-sug="${esc(x.id)}" data-ok="0">Ignorar</button></div></article>`).join('') || '<p class="esc-vazio">O Quant ainda não tem sugestão (ele precisa de 10 operações por trader).</p>';
  const st = { executada: 'executada', fechada: 'fechada', vetada: 'vetada pelo risco', bloqueada: 'bloqueada', reprovada: 'não aprovada por você', expirada: 'expirou', recusada: 'recusada' };
  $('caixaHist').innerHTML = ideiasDoAndar().filter((i) => i.status !== 'pendente').slice(-12).reverse().map((i) => `<li><time>${hhmm(i.t)}</time>${i.lado} ${esc(i.symbol)}: ${st[i.status] || i.status}${i.resultado != null ? ` (${fmtMoeda(i.resultado, moedaDe(), true)})` : ''}${i.motivoFinal ? `. ${esc(i.motivoFinal)}` : ''}</li>`).join('') || '<li>Nenhuma decisão ainda.</li>';
}

function decidirIdeia(id, ok) {
  const i = ideiasDoAndar().find((x) => x.id === id && x.status === 'pendente');
  if (!i) return;
  const now = Date.now();
  if (ok) {
    const t = (S.andares[S.plat] || []).find((x) => x.id === i.traderId);
    const snap = S.snaps.get(`${i.symbol}|${i.tf}`)?.snap;
    if (!t || !snap) return toast('Sem cotação deste ativo agora. Tente de novo em instantes.');
    i.pareceres.push('Head: aprovado.');
    executarIdeia(i, t, snap.candles.at(-1).c, now);
    toast(i.status === 'executada' ? `Aprovada: ${i.lado} ${i.symbol} executada na demo.` : `Não deu para executar: ${i.motivoFinal}`);
  } else {
    i.status = 'reprovada';
    i.motivoFinal = 'O Head não aprovou.';
    (S.sombras[S.plat] = S.sombras[S.plat] || []).push({ ...i, vetadoPor: 'head' });
  }
  salvar();
  render();
  renderCaixa();
}

async function decidirFala(id, ok) {
  const a = Object.values(S.radar).flatMap((r) => r.alertas || []).find((x) => x.id === id);
  if (!a) return;
  const r = await api('/api/personalidades/decisao', { method: 'POST', body: { id, decisao: ok ? 'aprovado' : 'rejeitado', alerta: { pessoa: a.pessoa, symbol: a.symbol, titulo: a.titulo, direcao: a.direcao, t: a.t } } });
  if (!r.ok) return toast(r.data.erro || 'Não foi possível registrar a decisão.');
  a.decisao = r.data.decisao;
  const vip = membro('personalidades');
  if (vip) logEq(vip, Date.now(), `Head ${ok ? 'aprovou' : 'não aprovou'} a fala de ${a.nome} em ${a.symbol}.${ok ? ' Ela entra nas próximas ideias e na memória.' : ''}`);
  toast(ok ? `Fala de ${a.nome} aprovada: o comitê passa a considerar.` : `Fala de ${a.nome} ignorada.`);
  render();
  if (!$('caixa').hidden) renderCaixa();
  if (!$('radar').hidden) renderRadar();
}

function decidirSugestao(id, ok) {
  const x = (S.sugestoes[S.plat] || []).find((y) => y.id === id);
  if (!x) return;
  x.decidida = ok ? 'aplicada' : 'ignorada';
  const t = (S.andares[S.plat] || []).find((a) => a.id === x.agente);
  if (ok && t) {
    t.cfg[x.campo] = x.valor;
    toast(`Aplicado em ${t.nome}.`);
  }
  salvar();
  renderCaixa();
  render();
}

function renderRadar() {
  const simbolos = [...new Set((S.andares[S.plat] || []).map((a) => a.symbol))];
  const agora = simbolos.map((sym) => S.radar[sym]?.agora && `<b>${esc(sym)}</b>: ${S.radar[sym].agora.vies ? `viés ${esc(S.radar[sym].agora.vies)}` : 'sem viés'}${S.radar[sym].agora.demanda ? `, ${esc(S.radar[sym].agora.demanda.leitura)} (${S.radar[sym].agora.demanda.compraPct}% nas velas de alta)` : ''}`).filter(Boolean);
  $('radarAgora').innerHTML = agora.length ? `Agora: ${agora.join(' · ')}` : '';
  const todos = simbolos.flatMap((sym) => S.radar[sym]?.alertas || []);
  const semNoticia = simbolos.every((sym) => S.radar[sym]?.semNoticias !== false);
  $('radarLista').innerHTML = todos.map((a) => cardFala(a)).join('') || `<p class="esc-vazio">${semNoticia ? 'Sem notícias reais carregadas agora (fonte de notícias sem chave ou fora do ar). O histórico abaixo continua disponível.' : 'Nenhuma personalidade citada nas notícias de hoje para os ativos deste andar.'}</p>`;
  const f = $('radarForm');
  if (!f.pessoa.options.length) {
    const pessoas = new Map();
    for (const sym of Object.keys(S.radar)) for (const p of S.radar[sym].pessoas || []) pessoas.set(p.id, p);
    f.pessoa.innerHTML = [...pessoas.values()].sort((a, b) => b.falas - a.falas).map((p) => `<option value="${esc(p.id)}">${esc(p.nome)} · ${esc(p.cargo)}</option>`).join('');
    f.symbol.innerHTML = Object.keys(S.cfg.symbols).map((sym) => `<option>${esc(sym)}</option>`).join('');
    f.symbol.value = simbolos[0] || 'BTC/USD';
    if ([...f.pessoa.options].some((o) => o.value === 'musk')) f.pessoa.value = 'musk';
  }
}

async function verEstudo(pessoa, symbol) {
  $('radarEstudo').innerHTML = '<p class="esc-vazio">Calculando com as velas diárias reais…</p>';
  const r = await api(`/api/personalidades/estudo?pessoa=${encodeURIComponent(pessoa)}&symbol=${encodeURIComponent(symbol)}`);
  if (!r.ok) return ($('radarEstudo').innerHTML = `<p class="esc-vazio">${esc(r.data.erro || 'Erro ao calcular.')}</p>`);
  const e = r.data;
  if (!e.falas.length) return ($('radarEstudo').innerHTML = `<p class="esc-vazio">${esc(e.motivo)}</p>`);
  const linha = (f) => `<tr><td>${new Date(f.data).toLocaleDateString('pt-BR')}</td><td>${esc(f.resumo)}</td><td class="${f.direcao === 'alta' ? 'up' : 'down'}">${esc(f.direcao)}</td>${['d1', 'd7', 'd30'].map((k) => `<td class="${f.reacao?.[k] > 0 ? 'up' : f.reacao?.[k] < 0 ? 'down' : ''}">${f.reacao ? pct(f.reacao[k]) : '—'}</td>`).join('')}</tr>`;
  const res = ['alta', 'baixa'].map((d) => e.resumo?.[d] && `<span class="chip ${d === 'alta' ? 'up' : 'down'}">Falas que pesavam para ${d} (${e.resumo[d].n}): 7 dias ${pct(e.resumo[d].d7?.media)}, foi a favor em ${d === 'alta' ? e.resumo[d].d7?.subiu ?? 0 : e.resumo[d].d7?.caiu ?? 0} de ${e.resumo[d].d7?.n ?? 0}</span>`).filter(Boolean).join('');
  $('radarEstudo').innerHTML = `${e.motivo ? `<p class="esc-vazio">${esc(e.motivo)}</p>` : ''}<div class="chips" style="margin:8px 0">${res}</div>
    <table class="esc-tabela"><thead><tr><th scope="col">Data</th><th scope="col">O que disse ou fez</th><th scope="col">Pesava para</th><th scope="col">1 dia</th><th scope="col">7 dias</th><th scope="col">30 dias</th></tr></thead><tbody>${e.falas.map(linha).join('')}</tbody></table>
    <p class="esc-vazio">Variação do fechamento do dia anterior à fala. Correlação não é causa: no mesmo dia aconteceram outras coisas.</p>`;
}

function abrirModal(id) {
  $(id).hidden = false;
  if (id === 'caixa') renderCaixa();
  if (id === 'radar') renderRadar();
  $(id).querySelector('.esc-x').focus();
}
function fecharModal(id) {
  $(id).hidden = true;
  $(id === 'caixa' ? 'btnHead' : 'btnRadar').focus();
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
  $('btnHead').onclick = () => abrirModal('caixa');
  $('btnRadar').onclick = () => abrirModal('radar');
  document.querySelectorAll('[data-fechar]').forEach((b) => (b.onclick = () => fecharModal(b.dataset.fechar)));
  for (const id of ['caixa', 'radar']) $(id).addEventListener('click', (e) => e.target === $(id) && fecharModal(id));
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ideia],[data-fala],[data-sug]');
    if (!b) return;
    const ok = b.dataset.ok === '1';
    if (b.dataset.ideia) decidirIdeia(b.dataset.ideia, ok);
    else if (b.dataset.fala) decidirFala(b.dataset.fala, ok);
    else decidirSugestao(b.dataset.sug, ok);
  });
  document.querySelectorAll('input[name="autonomia"]').forEach((r) => r.addEventListener('change', () => {
    S.autonomia = r.value;
    store.setItem('npt-esc-autonomia', r.value);
    $('autonomiaTexto').textContent = AUTONOMIAS[r.value];
    toast(AUTONOMIAS[r.value]);
  }));
  $('radarForm').addEventListener('submit', (e) => {
    e.preventDefault();
    verEstudo(e.target.pessoa.value, e.target.symbol.value);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!$('caixa').hidden) fecharModal('caixa');
    else if (!$('radar').hidden) fecharModal('radar');
    else if (!$('mural').hidden) fecharMural();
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
  setInterval(() => {
    render();
    if (!$('caixa').hidden) renderCaixa();
  }, 30000);
  setInterval(carregarMt5, 60000);
  document.addEventListener('visibilitychange', () => !document.hidden && ciclo());
}

iniciar();
// para testes no navegador
window.__escritorio = S;
