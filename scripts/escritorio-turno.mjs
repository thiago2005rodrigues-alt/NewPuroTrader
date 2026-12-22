#!/usr/bin/env node
// Turno 24 h do Escritório: roda no GitHub Actions a cada ~5 min, mesmo com o site fechado.
// Lê o estado (branch escritorio-estado), busca os dados pelo próprio site (mesmas chaves e cache da Vercel),
// roda o comitê de cada andar com o MESMO código do navegador e grava o estado de volta.
// Só conta demo. Dado simulado nunca vira operação.
//
// Uso: node scripts/escritorio-turno.mjs <arquivo-estado.json>
// Ambiente: NPT_SITE (padrão https://newpurotrader.vercel.app), ESCRITORIO_TOKEN (obrigatório se o login estiver ativo)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { novoEstado, prepararAndar, turnoAndar, compactar, aplicarDecisoesHead } from '../public/js/escritorio/turno.js';
import { inicioDiaBrasilia, inicioSemanaBrasilia, horaBrasilia } from '../public/js/escritorio/agentes.js';

const ARQ = process.argv[2] || 'estado.json';
const SITE = (process.env.NPT_SITE || 'https://newpurotrader.vercel.app').replace(/\/$/, '');
const TOKEN = process.env.ESCRITORIO_TOKEN || '';
const TF_SEC = { M1: 60, M5: 300, M15: 900, H1: 3600, H4: 14400, D1: 86400 };
const log = (...a) => console.log('[turno]', ...a);

async function api(path) {
  const r = await fetch(`${SITE}${path}`, {
    headers: TOKEN ? { authorization: `Bearer ${TOKEN}` } : {},
    signal: AbortSignal.timeout(25000),
  });
  let d = {};
  try {
    d = await r.json();
  } catch {}
  if (!r.ok) throw new Error(d.erro || `HTTP ${r.status} em ${path}`);
  return d;
}

async function main() {
  const t0 = Date.now();
  const cfg = await api('/api/config');
  let e = existsSync(ARQ) ? JSON.parse(readFileSync(ARQ, 'utf8')) : null;
  if (!e || e.versao !== 2) {
    log('estado novo');
    e = novoEstado(cfg.plataformas);
  }
  for (const p of cfg.plataformas) prepararAndar(e, p.id, p.moeda);
  e.fetchEm = e.fetchEm || {};
  e.radarCache = e.radarCache || {};
  e.headAplicadas = e.headAplicadas || [];
  e.turnos = (e.turnos || 0) + 1;
  const now = Date.now();
  const contratoDe = (plat) => (sym) => cfg.plataformas.find((p) => p.id === plat)?.ativos.find((a) => a.symbol === sym)?.contrato;

  // decisões do Head que chegaram pelo site
  let decisoes = [];
  try {
    decisoes = (await api('/api/escritorio/head')).decisoes.filter((d) => !e.headAplicadas.includes(d.id));
  } catch (err) {
    log('sem decisões do Head:', err.message);
  }

  const resumo = [];
  for (const p of cfg.plataformas) {
    const snaps = new Map();
    const grupos = new Set(e.andares[p.id].map((a) => `${a.symbol}|${a.tf}`));
    for (const k of grupos) {
      const [symbol, tf] = k.split('|');
      // cadência: cripto (Binance, sem cota) a cada turno; o resto a cada vela ou 10 min, o que for maior (poupa a cota)
      const binance = cfg.symbols?.[symbol]?.fonte === 'binance';
      const passo = binance ? 0 : Math.max(TF_SEC[tf] || 300, 600) * 1000;
      if (now - (e.fetchEm[k] || 0) < passo - 30e3) continue;
      try {
        const s = await api(`/api/snapshot?symbol=${encodeURIComponent(symbol)}&tf=${tf}`);
        snaps.set(k, s);
        e.fetchEm[k] = now;
      } catch (err) {
        log(p.id, k, 'snapshot falhou:', err.message);
      }
    }
    const radar = {};
    for (const symbol of new Set(e.andares[p.id].map((a) => a.symbol))) {
      const c = e.radarCache[symbol];
      if (c && now - c.em < 15 * 60e3) radar[symbol] = c.v;
      else {
        try {
          const v = await api(`/api/personalidades?symbol=${encodeURIComponent(symbol)}`);
          radar[symbol] = { alertas: v.alertas, agora: v.agora };
          e.radarCache[symbol] = { em: now, v: radar[symbol] };
        } catch (err) {
          radar[symbol] = c?.v || {};
        }
      }
    }
    // notícias (15 min) e calendário (1 h) por ativo: o repórter e o economista trabalham com isso
    e.noticiasCache = e.noticiasCache || {};
    e.calCache = e.calCache || {};
    const noticias = {};
    const calendario = {};
    for (const symbol of new Set(e.andares[p.id].map((a) => a.symbol))) {
      const n = e.noticiasCache[symbol];
      if (!n || now - n.em > 15 * 60e3) {
        try {
          const r = await api(`/api/news?symbol=${encodeURIComponent(symbol)}&h=aovivo`);
          // guarda só o que interessa ao repórter (alto impacto, últimas 6 h): o estado fica pequeno
          e.noticiasCache[symbol] = {
            em: now,
            itens: r.exemplo
              ? []
              : (r.itens || [])
                  .filter((x) => x.impacto >= 70 && now - x.t < 6 * 3600e3)
                  .slice(0, 8)
                  .map(({ titulo, impacto, direcao, t, fonte }) => ({ titulo, impacto, direcao, t, fonte })),
          };
        } catch (err) {
          log(p.id, symbol, 'notícias falharam:', err.message);
        }
      }
      noticias[symbol] = e.noticiasCache[symbol]?.itens || [];
      const c = e.calCache[symbol];
      if (!c || now - c.em > 60 * 60e3) {
        try {
          const r = await api(`/api/calendario?symbol=${encodeURIComponent(symbol)}`);
          e.calCache[symbol] = {
            em: now,
            eventos: (r.eventos || [])
              .filter((x) => x.impacto === 'alto')
              .slice(0, 10)
              .map(({ t, titulo, pais, impacto }) => ({ t, titulo, pais, impacto })),
          };
        } catch (err) {
          log(p.id, symbol, 'calendário falhou:', err.message);
        }
      }
      calendario[symbol] = e.calCache[symbol]?.eventos || [];
    }
    const ctx = {
      snaps,
      radar,
      noticias,
      calendario,
      contratoDe: contratoDe(p.id),
      now,
      agora: horaBrasilia(now),
      hojeInicioMs: inicioDiaBrasilia(now),
      semanaInicioMs: inicioSemanaBrasilia(now),
      headPresente: true,
    };
    // autonomia, "desligar tudo" e os andares valem para todos os mercados; o resto só para o mercado da decisão
    const global = (d) => d.tipo === 'autonomia' || d.tipo === 'conhecimento' || (d.tipo === 'ligar' && d.alvo !== 'mercado');
    const minhas = decisoes.filter((d) => d.plat === p.id || global(d));
    const aplicadas = aplicarDecisoesHead(e, p.id, minhas, ctx);
    // decisão de ideia que ainda não existe aqui fica para o próximo turno; o resto é marcado como aplicado
    e.headAplicadas.push(...minhas.filter((d) => global(d) || aplicadas.includes(d.id) || aplicadas.includes(d.ideia)).map((d) => d.id));
    const ev = turnoAndar(e, p.id, ctx);
    resumo.push(
      `${p.id}: ${snaps.size} snapshots, ${ev.length} eventos${aplicadas.length ? `, ${aplicadas.length} decisões do Head` : ''}`,
    );
    e.eventos = [...(e.eventos || []), ...ev.map((x) => ({ ...x, plat: p.id, t: now }))].slice(-80);
  }
  e.headAplicadas = e.headAplicadas.slice(-500);
  e.atualizado = Date.now();
  e.fonte = 'turno-24h';
  compactar(e);
  writeFileSync(ARQ, JSON.stringify(e));
  log(`turno ${e.turnos} em ${Date.now() - t0} ms ·`, resumo.join(' · '));
}

main().catch((err) => {
  // não derruba o agendamento: o próximo turno tenta de novo
  console.error('[turno] erro:', err.message);
  process.exitCode = 0;
});
