// Motor do Escritório. A cada ciclo: radar e notícias → snapshots dos ativos → turno do comitê (turno.js) → salvar → desenhar.
// No modo 24 h o turno roda no GitHub Actions e a página só mostra.
import { api } from '../comum/api.js';
import { horaBrasilia, inicioDiaBrasilia, inicioSemanaBrasilia } from './agentes.js';
import { estado, membro, fmtMoeda, ativo, store } from './estado.js';
import { salvar } from './guardar.js';
import { juntarComServidor, mandarParaTurno, salvarEstudo } from './tela/estudo.js';
import { render } from './tela/index.js';
import { toast } from './tela/util.js';
import { turnoAndar } from './turno.js';

// ---------- radar de personalidades (a cada 5 min por ativo do andar) ----------
async function atualizarRadar(symbol) {
  if (Date.now() - (estado.radarEm[symbol] || 0) < 5 * 60e3) return;
  estado.radarEm[symbol] = Date.now();
  const r = await api(`/api/personalidades?symbol=${encodeURIComponent(symbol)}`).catch(() => null);
  if (!r?.ok) return;
  const antes = new Set((estado.radar[symbol]?.alertas || []).map((a) => a.id));
  estado.radar[symbol] = r.data;
  const novos = r.data.alertas.filter((a) => !antes.has(a.id) && !a.decisao);
  const vip = membro('personalidades');
  const news = membro('noticias');
  const now = Date.now();
  if (news && r.data.alertas.length)
    logEq(news, now, `${r.data.alertas.length} notícia${r.data.alertas.length > 1 ? 's' : ''} de ${symbol} com personalidade citada.`);
  if (vip)
    for (const a of novos) {
      logEq(vip, now, `${a.nome} em ${symbol}: estudo pronto, levei para a Caixa do Head.`);
      toast(`Radar: ${a.nome} falou sobre ${symbol}. Aprove ou não na Caixa do Head.`);
    }
}

// ---------- notícias e calendário para a Rita e a Mara (10 e 30 min por ativo) ----------
async function atualizarNoticias(symbol) {
  const now = Date.now();
  if (now - (estado.noticiasEm[`n|${symbol}`] || 0) >= 10 * 60e3) {
    estado.noticiasEm[`n|${symbol}`] = now;
    const r = await api(`/api/news?symbol=${encodeURIComponent(symbol)}&h=aovivo`).catch(() => null);
    if (r?.ok && !r.data.exemplo) estado.noticias[symbol] = r.data.itens || [];
  }
  if (now - (estado.noticiasEm[`c|${symbol}`] || 0) >= 30 * 60e3) {
    estado.noticiasEm[`c|${symbol}`] = now;
    const r = await api(`/api/calendario?symbol=${encodeURIComponent(symbol)}`).catch(() => null);
    if (r?.ok) estado.calendario[symbol] = r.data.eventos || [];
  }
}

export function logEq(ag, t, texto) {
  ag.log = ag.log || [];
  ag.log.push({ t, texto });
  if (ag.log.length > 60) ag.log.splice(0, ag.log.length - 60);
  ag.ultimaAcao = { t, texto };
}

// ---------- motor: o comitê do andar (turno.js, o mesmo código do turno 24 h) ----------
// k = "symbol|tf"; respeita o intervalo da fonte e não repete um pedido que já está a caminho
export async function buscarSnap(k) {
  const cache = estado.snaps.get(k);
  const intervalo = Math.max(15000, cache?.snap?.pollMs || 30000);
  if ((cache && Date.now() - cache.em < intervalo) || estado.buscando.has(k)) return;
  estado.buscando.add(k);
  try {
    const [symbol, tf] = k.split('|');
    const r = await api(`/api/snapshot?symbol=${encodeURIComponent(symbol)}&tf=${tf}`);
    if (!r.ok || r.data.erro) throw new Error(r.data.erro || `HTTP ${r.status}`);
    estado.snaps.set(k, { snap: r.data, em: Date.now() });
  } catch (e) {
    estado.erro = e.message;
  } finally {
    estado.buscando.delete(k);
  }
}

const buscarSnaps = () => Promise.all([...new Set((estado.andares[estado.plat] || []).map((a) => `${a.symbol}|${a.tf}`))].map(buscarSnap));

function mostrarEventos(ev) {
  for (const e of ev) {
    if (e.tipo === 'fechada') {
      estado.som.efeito(e.resultado >= 0 ? 'ganho' : 'perda');
      toast(`${e.numero} · ${e.nome}: ${e.desfecho} (${fmtMoeda(e.resultado, e.moeda, true)})`);
    } else if (e.tipo === 'ideia-head') {
      estado.som.efeito('entrada');
      toast(`Nova ideia esperando você: ${e.lado} ${e.symbol}.`);
    } else if (e.tipo === 'entrada') {
      estado.som.efeito('entrada');
      toast(`${e.nome} deu ordem de ${e.lado} em ${e.symbol}. Está no telão.`);
    } else if (e.tipo === 'aprendizado') toast(`Cérebro: ${e.texto}`);
    else if (e.tipo === 'noticia' && e.impacto >= 80) toast(`Rita: notícia forte de ${e.symbol} (${e.direcao || 'neutra'}).`);
  }
}

export async function ciclo() {
  const now = Date.now();
  if (estado.modo24h) {
    await carregarServidor();
    render();
    return;
  }
  for (const sym of new Set((estado.andares[estado.plat] || []).map((a) => a.symbol))) {
    atualizarRadar(sym);
    atualizarNoticias(sym);
  }
  await buscarSnaps();
  const snaps = new Map([...estado.snaps].map(([k, v]) => [k, v.snap]));
  estado.simulado = [...snaps.values()].some((x) => x.status?.simulado);
  const ev = turnoAndar(estado, estado.plat, {
    snaps,
    radar: estado.radar,
    noticias: estado.noticias,
    calendario: estado.calendario,
    contratoDe: (sym) => ativo(sym)?.contrato,
    now,
    agora: horaBrasilia(now),
    hojeInicioMs: inicioDiaBrasilia(now),
    semanaInicioMs: inicioSemanaBrasilia(now),
    headPresente: true,
  });
  mostrarEventos(ev);
  store.setItem('npt-esc-atualizado', String(Date.now()));
  salvar();
  salvarEstudo();
  mandarParaTurno();
  render();
}

// ---------- modo 24 h: o turno roda no GitHub Actions e a página só mostra ----------
export async function carregarServidor() {
  const r = await api('/api/escritorio/estado').catch(() => null);
  const e = r?.ok ? r.data.estado : null;
  if (!e || r.data.idadeMin > 20) {
    estado.modo24h = false;
    estado.estado24h = r?.ok ? r.data : null;
    return false;
  }
  const antes = estado.estado24hEm;
  estado.modo24h = true;
  estado.estado24h = r.data;
  estado.estado24hEm = e.atualizado;
  for (const k of ['andares', 'equipe', 'ideias', 'sombras', 'sugestoes']) estado[k] = e[k] || {};
  estado.autonomia = e.autonomia || estado.autonomia;
  juntarComServidor(e.conhecimento);
  mandarParaTurno();
  estado.desligado = Boolean(e.desligado);
  estado.mercadoOff = e.mercadoOff || {};
  for (const [sym, c] of Object.entries(e.radarCache || {})) if (!estado.radar[sym]) estado.radar[sym] = { ...c.v, pessoas: [] };
  if (antes && antes !== e.atualizado) mostrarEventos((e.eventos || []).filter((x) => x.plat === estado.plat && x.t > antes));
  return true;
}
