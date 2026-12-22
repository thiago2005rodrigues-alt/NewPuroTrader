// Fase 4: mercados abertos, deep link, favoritos, diário, PWA e /api/mercados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { minutesToChange, liquidity, marketsNow } from '../server/engine/mercados.js';
import { marketStatus } from '../server/engine/sessions.js';
import { parseDeepLink, deepLink, normalizeFavs, toggleFav, humanMinutes, FAVORITOS_PADRAO, parseRoute } from '../public/js/comum/prefs.js';
import { isoWeek, weeklyReport, setNote, parseTags } from '../public/js/conta/diario.js';
import { platformList } from '../server/platforms.js';

// ---------- mercados ----------
test('minutos até abrir e fechar', () => {
  // quarta 10h30 em Brasília: ações da B3 fecham às 17h55 → 445 min
  assert.equal(minutesToChange('b3acao', new Date('2026-12-16T13:30:00Z')), 445);
  // sábado: forex reabre domingo 17h ET (22h UTC no inverno)
  assert.equal(minutesToChange('fx', new Date('2026-12-19T22:00:00Z')), 24 * 60);
  assert.equal(minutesToChange('crypto', new Date()), null, 'cripto 24 h');
  // véspera de Natal (feriado da B3): reabre dia 28 às 10h
  const m = minutesToChange('b3acao', new Date('2026-12-24T15:00:00Z'));
  assert.equal(m, Math.round((Date.parse('2026-12-28T13:00:00Z') - Date.parse('2026-12-24T15:00:00Z')) / 60e3));
});

test('liquidez: sobreposição Londres e Nova York é a maior para o câmbio', () => {
  const overlap = marketStatus('fx', new Date('2026-12-16T14:00:00Z'));
  const asia = marketStatus('fx', new Date('2026-12-16T02:00:00Z'));
  assert.equal(liquidity('fx', overlap), 3);
  assert.equal(liquidity('fx', asia), 1);
  assert.equal(liquidity('fx', marketStatus('fx', new Date('2026-12-19T15:00:00Z'))), 0, 'fechado');
});

test('lista de mercados: todos os ativos, com destaque só entre os abertos', () => {
  const d = marketsNow(new Date('2026-12-16T14:00:00Z'), { useCache: false });
  assert.equal(d.ativos.length, platformList().reduce((n, p) => n + p.ativos.length, 0));
  const xau = d.ativos.find((a) => a.symbol === 'XAU/USD');
  assert.deepEqual([xau.aberto, xau.liquidez, xau.destaque], [true, 3, true]);
  assert.deepEqual(xau.sessoes, ['Londres', 'Nova York']);
  assert.ok(d.ativos.filter((a) => a.destaque).every((a) => a.aberto));
  const fim = marketsNow(new Date('2026-12-19T15:00:00Z'), { useCache: false });
  assert.ok(fim.ativos.filter((a) => a.aberto).every((a) => a.classe === 'crypto'), 'sábado só cripto');
});

// ---------- deep link e favoritos ----------
test('deep link #/mercado?p=b3&s=WDO&tf=M5', () => {
  assert.deepEqual(parseDeepLink('#/mercado?p=b3&s=WDO&tf=M5'), { view: 'mercado', p: 'b3', s: 'WDO', tf: 'M5', t: null });
  assert.deepEqual(parseDeepLink('#/mercado?s=xau/usd&tf=h1'), { view: 'mercado', p: null, s: 'XAU/USD', tf: 'H1', t: null });
  assert.deepEqual(parseDeepLink('#/painel'), { view: 'painel', p: null, s: null, tf: null, t: null });
  assert.equal(parseDeepLink('#/mesa?s=PETR4&t=1766000000').t, 1766000000);
  assert.equal(parseDeepLink('#/mesa?t=abc').t, null);
  assert.equal(parseDeepLink('#/mercado?tf=X9&s=<script>').tf, null);
  assert.equal(parseDeepLink('#/mercado?s=<script>').s, null);
  assert.equal(deepLink({ p: 'b3', s: 'WDO', tf: 'M5' }), '#/mesa?p=b3&s=WDO&tf=M5');
  assert.equal(deepLink({ view: 'mercado', p: 'b3', s: 'WDO', tf: 'M5' }), '#/mercado?p=b3&s=WDO&tf=M5');
  assert.equal(parseRoute('#/diario'), 'diario');
});

test('favoritos: valida contra as plataformas, sem repetir, até 9', () => {
  const plats = platformList();
  assert.deepEqual(normalizeFavs(null, plats), FAVORITOS_PADRAO);
  const lixo = [{ p: 'mt5', s: 'XAU/USD', tf: 'M5' }, { p: 'mt5', s: 'XAU/USD', tf: 'M5' }, { p: 'b3', s: 'XAU/USD', tf: 'M5' }, { p: 'mt5', s: 'EUR/USD', tf: 'X' }, null];
  assert.deepEqual(normalizeFavs(lixo, plats), [{ p: 'mt5', s: 'XAU/USD', tf: 'M5' }]);
  const many = Array.from({ length: 12 }, (_, i) => ({ p: 'b3', s: ['WIN', 'WDO', 'PETR4', 'VALE3'][i % 4], tf: ['M1', 'M5', 'M15'][Math.floor(i / 4)] }));
  assert.equal(normalizeFavs(many, plats).length, 9);
  const f = { p: 'mt5', s: 'NDX', tf: 'H1' };
  assert.equal(toggleFav(toggleFav([], f), f).length, 0);
});

test('tempo legível', () => {
  assert.equal(humanMinutes(45), '45 min');
  assert.equal(humanMinutes(125), '2 h 5 min');
  assert.equal(humanMinutes(3 * 1440 + 10), '3 dias');
  assert.equal(humanMinutes(null), 'sem horário (24 h)');
});

// ---------- diário ----------
test('semana ISO no horário de Brasília', () => {
  assert.equal(isoWeek(Date.parse('2026-12-14T12:00:00Z') / 1000), '2026-W51'); // segunda
  assert.equal(isoWeek(Date.parse('2026-12-21T02:00:00Z') / 1000), '2026-W51'); // domingo 23h em Brasília
  assert.equal(isoWeek(Date.parse('2027-01-01T12:00:00Z') / 1000), '2026-W53');
});

test('notas e etiquetas; relatório semanal com resultado por moeda e etiquetas', () => {
  assert.deepEqual(parseTags('Pressa, #plano seguido; pressa'), ['pressa', 'plano seguido']);
  let d = setNote(null, 'p1', { nota: 'Entrei cedo demais', etiquetas: 'pressa' });
  d = setNote(d, 'p2', { nota: '', etiquetas: [] });
  assert.deepEqual(Object.keys(d.notas), ['p1']);
  const t = (id, r, res, dia, moeda = 'USD') => ({ id, symbol: 'XAU/USD', r, resultado: res, fechada: Date.parse(dia) / 1000, moeda });
  const rel = weeklyReport([t('p1', -1, -100, '2026-12-15T15:00:00Z'), t('p2', 2, 200, '2026-12-16T15:00:00Z'), t('p3', 1, 50, '2026-12-16T15:00:00Z', 'BRL'), t('p4', 1, 100, '2026-12-08T15:00:00Z')], d);
  assert.equal(rel.length, 2);
  const w = rel[0];
  assert.equal(w.semana, '2026-W51');
  assert.equal(w.operacoes, 3);
  assert.deepEqual(w.resultado, { USD: 100, BRL: 50 });
  assert.equal(w.melhor.id, 'p2');
  assert.equal(w.pior.id, 'p1');
  assert.deepEqual(w.etiquetas, [{ nome: 'pressa', n: 1, mediaR: -1 }]);
});

// ---------- PWA ----------
test('manifesto válido e ícones existentes', () => {
  const m = JSON.parse(readFileSync(new URL('../public/manifest.webmanifest', import.meta.url)));
  assert.equal(m.display, 'standalone');
  assert.equal(m.lang, 'pt-BR');
  for (const i of m.icons) assert.ok(readFileSync(new URL(`../public${i.src}`, import.meta.url)).length > 100, i.src);
  assert.ok(m.icons.some((i) => i.purpose === 'maskable'));
});

test('service worker guarda só o casco: nunca /api nem o admin', () => {
  const src = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
  const ctx = { self: { location: { origin: 'https://site.app' }, addEventListener() {} }, URL, caches: {}, fetch() {} };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  const ok = (u, m) => ctx.isShellRequest(u, m, 'https://site.app');
  assert.equal(ok('https://site.app/js/app.js'), true);
  assert.equal(ok('https://site.app/'), true);
  assert.equal(ok('https://site.app/api/snapshot?symbol=XAU/USD'), false);
  assert.equal(ok('https://site.app/api/news?h=1a'), false);
  assert.equal(ok('https://site.app/admin'), false);
  assert.equal(ok('https://site.app/js/app.js', 'POST'), false);
  assert.equal(ok('https://outro.site/x.js'), false);
  // todos os arquivos do casco existem
  const casco = vm.runInNewContext(src.match(/const CASCO = (\[[\s\S]*?\]);/)[1]);
  for (const f of casco) if (f !== '/') assert.ok(readFileSync(new URL(`../public${f}`, import.meta.url)).length > 0, f);
});

// ---------- API ----------
test('/api/mercados responde e o /api/health também', async () => {
  process.env.SIMULATED = '1';
  delete process.env.SESSION_SECRET;
  const { default: handler } = await import('../api/index.js');
  const call = (path) => new Promise((ok) => {
    const res = { headers: {}, statusCode: 200, setHeader(k, v) { this.headers[k] = v; }, getHeader(k) { return this.headers[k]; }, end(b) { ok({ status: this.statusCode, body: JSON.parse(b), headers: this.headers }); } };
    handler({ method: 'GET', url: `/api?__p=${path}`, headers: { host: 'x' } }, res);
  });
  const m = await call('mercados');
  assert.equal(m.status, 200);
  assert.ok(m.body.ativos.length >= 15);
  assert.match(m.headers['cache-control'], /s-maxage=60/);
  const h = await call('health');
  assert.equal(h.body.ok, true);
});
