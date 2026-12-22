// Testes de navegador (Playwright): Mesa, boleta, bot, login e admin.
// No CI: `npx playwright install --with-deps chromium` e `node --test test-e2e/*.test.mjs`.
// Na sandbox: PW_MODULE=<caminho do playwright-core> PW_CHROMIUM=<binário do chromium>.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const pw = process.env.PW_MODULE ? require(process.env.PW_MODULE) : await import('playwright');
const { chromium } = pw.chromium ? pw : pw.default;

const tmp = mkdtempSync(join(tmpdir(), 'npt-e2e-'));
const servidores = [];
function subir(porta, env = {}) {
  const p = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, env: { ...process.env, PORT: String(porta), SIMULATED: '1', STORE_FILE: join(tmp, `store-${porta}.json`), ...env }, stdio: 'ignore' });
  servidores.push(p);
  return (async () => {
    for (let i = 0; i < 60; i++) {
      try {
        if ((await fetch(`http://localhost:${porta}/api/health`)).ok) return;
      } catch {}
      await new Promise((r) => setTimeout(r, 150));
    }
    throw new Error(`servidor ${porta} não subiu`);
  })();
}
const ABERTO = Number(process.env.E2E_PORTA || 8301); // outra porta permite rodar partes da suíte ao mesmo tempo
const LOGIN = ABERTO + 1;
let browser;
before(async () => {
  await Promise.all([subir(ABERTO), subir(LOGIN, { SESSION_SECRET: 'segredo-de-teste-com-mais-de-32-caracteres-123', ADMIN_PASSWORD: 'senha-admin-teste-123', ADMIN_USER: 'admin' })]);
  browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined, args: ['--no-sandbox', '--disable-gpu'] });
});
after(async () => {
  // fecha as interceptações em andamento antes de fechar o navegador (senão uma resposta atrasada vira erro solto)
  for (const c of browser?.contexts() || []) for (const pg of c.pages()) await pg.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {});
  await browser?.close();
  for (const p of servidores) p.kill();
});

// interceptação que não derruba o teste se a página fechar com a requisição no meio
const seguro = (fn) => async (r) => {
  try {
    await fn(r);
  } catch {
    await r.continue().catch(() => {});
  }
};

async function nova(porta, { real = false, w = 1440, h = 900, conta = true } = {}) {
  // bypassCSP: o waitForFunction do Playwright avalia código e o CSP do site (script-src 'self') bloquearia
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, bypassCSP: true });
  const p = await ctx.newPage();
  p.erros = [];
  p.on('pageerror', (e) => p.erros.push(e.message));
  await p.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  if (real) {
    // a conta demo só opera com cotação real: no teste, o snapshot simulado é marcado como real
    await p.route(/\/api\/config$/, seguro(async (r) => { const res = await r.fetch(); const j = await res.json(); j.modo = 'polling'; await r.fulfill({ response: res, json: j }); }));
    await p.route(/\/api\/snapshot\?/, seguro(async (r) => { const res = await r.fetch(); const j = await res.json(); if (j.status) j.status.simulado = false; j.pollMs = 5000; await r.fulfill({ response: res, json: j }); }));
  }
  await p.addInitScript((c) => { sessionStorage.setItem('npt-intro', '1'); if (c) localStorage.setItem('npt-mod-conta', '1'); }, conta);
  return p;
}
const pronto = (p) => p.waitForFunction(() => /\d/.test(document.getElementById('price')?.textContent || ''), null, { timeout: 20000 });

test('Mesa é a tela inicial, com lista de ativos, gráfico, boleta, painel do bot e gaveta', async () => {
  const p = await nova(ABERTO);
  await p.goto(`http://localhost:${ABERTO}/`);
  await pronto(p);
  assert.equal(await p.evaluate(() => document.body.dataset.view), 'mesa');
  await p.waitForFunction(() => document.querySelectorAll('#mesaLista .ml-item').length >= 3);
  assert.ok((await p.locator('#chart').boundingBox()).height >= 400);
  await p.waitForSelector('.semaforo');
  assert.match(await p.textContent('.semaforo'), /Operar agora: (sim|esperar|não operar)/);
  assert.match(await p.textContent('.semaforo'), /simulados/, 'com dados simulados o semáforo manda não operar');
  assert.equal(await p.locator('#drawerTabs [role=tab]').count(), 6);
  assert.deepEqual(p.erros, []);
  await p.context().close();
});

test('boleta: prévia, confirmação com B, Esc cancela, posição aberta registra se seguiu o bot, zero a zero e fechar', async () => {
  const p = await nova(ABERTO, { real: true });
  await p.goto(`http://localhost:${ABERTO}/#/mesa`);
  await pronto(p);
  await p.waitForFunction(() => /lotes|lote/.test(document.getElementById('boletaPrevia')?.textContent || ''));
  assert.match(await p.textContent('#boletaPrevia'), /Risco \(1 R\)/);
  await p.evaluate(() => document.activeElement?.blur());
  await p.keyboard.press('b');
  assert.ok(await p.isVisible('#boletaConf'));
  await p.keyboard.press('Escape');
  assert.ok(!(await p.isVisible('#boletaConf')));
  await p.keyboard.press('b');
  await p.click('#confOk');
  await p.waitForSelector('#drawerBody [data-act="fechar"]');
  assert.match(await p.textContent('#drawerBody'), /Seguiu o bot|Contrariou o bot|Bot sem sinal/);
  await p.waitForSelector('#posAcoes .pos-acao', { timeout: 5000 }); // Zero a zero e Fechar na linha da posição
  await p.click('#posAcoes [data-pa="be"]');
  await p.click('#drawerBody [data-act="fechar"]');
  await p.click('#tab-historico');
  assert.match(await p.textContent('#drawerBody'), /fechada manualmente/);
  // ordem limite (preço entre o stop e o atual): a gaveta abre em Ordens, não em Posições
  await p.selectOption('#boletaForm [name=tipo]', 'limite');
  const [preco, stop] = await p.$eval('#boletaForm', (f) => [f.preco.value, f.stop.value].map(Number));
  await p.fill('#boletaForm [name=preco]', ((preco + stop) / 2).toFixed(2));
  await p.evaluate(() => document.activeElement?.blur());
  await p.keyboard.press('b');
  await p.click('#confOk');
  await p.waitForSelector('#tab-ordens[aria-selected="true"]', { timeout: 5000 });
  assert.deepEqual(p.erros, []);
  await p.context().close();
});

test('bot automático liga pela Mesa (só demo) e a paleta Ctrl+K navega', async () => {
  const p = await nova(ABERTO, { conta: false });
  await p.goto(`http://localhost:${ABERTO}/#/mesa`);
  await pronto(p);
  await p.waitForSelector('#botSwitchMesa');
  await p.click('#botSwitchMesa');
  assert.equal(await p.getAttribute('#botSwitchMesa', 'aria-pressed'), 'true');
  assert.equal(await p.evaluate(() => localStorage.getItem('npt-mod-bot')), '1');
  assert.equal(await p.evaluate(() => localStorage.getItem('npt-mod-conta')), '1', 'ligar o bot liga a conta demo');
  await p.keyboard.press('Control+k');
  await p.fill('#paletteInput', 'noticias');
  await p.keyboard.press('Enter');
  await p.waitForFunction(() => document.body.dataset.view === 'noticias');
  await p.context().close();
});

test('login: pedido de acesso, aprovação no admin e entrada do usuário', async () => {
  const base = `http://localhost:${LOGIN}`;
  const u = await nova(LOGIN);
  await u.goto(base);
  await u.waitForSelector('#authScreen:not([hidden])');
  await u.click('#tabSignup');
  const f = u.locator('#panelSignup');
  await f.locator('[name=nome]').fill('trader_e2e');
  await f.locator('[name=senha]').fill('senha-forte-123');
  await f.locator('[name=confirmacao]').fill('senha-forte-123');
  await f.locator('[name=aceite]').check();
  await f.locator('button[type=submit]').click();
  await u.waitForFunction(() => /administrador aprovar|Pedido enviado/.test(document.querySelector('#panelSignup .auth-msg')?.textContent || document.body.textContent));
  // admin aprova
  const a = await nova(LOGIN);
  await a.goto(`${base}/admin`);
  await a.waitForSelector('#admLoginForm');
  await a.fill('#admLoginForm [name=nome]', 'admin');
  await a.fill('#admLoginForm [name=senha]', 'senha-admin-teste-123');
  await a.click('#admLoginForm button[type=submit]');
  await a.waitForSelector('#admApp:not([hidden])');
  await a.goto(`${base}/admin#/acessos`);
  await a.waitForSelector('[data-act="aprovar"]', { timeout: 10000 });
  await a.click('[data-act="aprovar"]');
  await a.waitForTimeout(500);
  // usuário entra
  await u.reload();
  await u.waitForSelector('#authScreen:not([hidden])');
  await u.fill('#panelLogin [name=nome]', 'trader_e2e');
  await u.fill('#panelLogin [name=senha]', 'senha-forte-123');
  await u.click('#panelLogin button[type=submit]');
  await u.waitForFunction(() => !document.body.classList.contains('gate'), null, { timeout: 15000 });
  await pronto(u);
  assert.equal(await u.evaluate(() => document.body.dataset.view), 'mesa');
  assert.match(await u.textContent('#profileText'), /trader_e2e/);
  // senha errada recebe mensagem genérica
  const x = await nova(LOGIN);
  await x.goto(base);
  await x.waitForSelector('#authScreen:not([hidden])');
  await x.fill('#panelLogin [name=nome]', 'trader_e2e');
  await x.fill('#panelLogin [name=senha]', 'errada-123456');
  await x.click('#panelLogin button[type=submit]');
  await x.waitForFunction(() => (document.querySelector('#panelLogin .auth-msg')?.textContent || '').length > 5);
  assert.ok(await x.evaluate(() => document.body.classList.contains('gate')));
  for (const p of [u, a, x]) await p.context().close();
});

test('admin: Motores mostra a voz e o uso do dia, Estudos carrega com o link da Mesa', async () => {
  const base = `http://localhost:${LOGIN}`;
  const a = await nova(LOGIN);
  await a.goto(`${base}/admin`);
  await a.waitForSelector('#admLoginForm');
  await a.fill('#admLoginForm [name=nome]', 'admin');
  await a.fill('#admLoginForm [name=senha]', 'senha-admin-teste-123');
  await a.click('#admLoginForm button[type=submit]');
  await a.waitForSelector('#admApp:not([hidden])');
  await a.goto(`${base}/admin#/motores`);
  await a.waitForSelector('[name="voz-modelo"]');
  assert.match(await a.textContent('#admView'), /Uso de hoje/);
  assert.doesNotMatch(await a.content(), /ELEVENLABS_API_KEY=|xi-api-key/);
  await a.goto(`${base}/admin#/estudos?q=rsi-sobrecomprado`);
  await a.waitForFunction(() => /Regras|regra/.test(document.getElementById('admView')?.textContent || ''), null, { timeout: 10000 });
  // backtest das regras
  await a.waitForFunction(() => document.querySelectorAll('#btSym option').length > 3);
  await a.click('#btForm button[type=submit]');
  await a.waitForFunction(() => /Expectativa \(R\)/.test(document.getElementById('btOut')?.textContent || ''), null, { timeout: 30000 });
  assert.match(await a.textContent('#btOut'), /Dados simulados/);
  assert.match(await a.textContent('#estudos, #admView'), /passado não garante resultado futuro/);
  assert.deepEqual(a.erros, []);
  await a.context().close();
});

test('replay: um dia passado vela a vela, conta de replay separada e volta ao ao vivo', async () => {
  const p = await nova(ABERTO, { conta: false });
  await p.route(/\/api\/replay\?/, seguro(async (r) => { const res = await r.fetch(); const j = await res.json(); j.simulado = false; await r.fulfill({ response: res, json: j }); }));
  await p.goto(`http://localhost:${ABERTO}/#/mesa?tf=M15`);
  await pronto(p);
  await p.click('#replayBtn');
  await p.click('#replayForm button[value=ok]');
  await p.waitForSelector('#replayBar:not([hidden])');
  assert.match(await p.textContent('#rpPos'), /^Vela 1 de \d+/);
  await p.click('#rpStep');
  assert.match(await p.textContent('#rpPos'), /^Vela 2 de/);
  await p.evaluate(() => document.activeElement?.blur());
  await p.keyboard.press('b');
  await p.click('#confOk');
  await p.waitForSelector('#drawerBody [data-act="fechar"]');
  await p.click('#rpBack');
  await p.waitForSelector('#replayBar', { state: 'hidden' });
  await p.click('#tab-posicoes');
  assert.match(await p.textContent('#drawerBody'), /Nenhuma posição aberta/, 'a conta demo não recebe as operações do replay');
  assert.deepEqual(p.erros, []);
  await p.context().close();
});

test('desempenho: LCP < 2,5 s, CLS < 0,1 e INP < 200 ms na Mesa e no Painel (CPU 4x mais lenta)', async () => {
  for (const [hash, w, h] of [['#/mesa', 1440, 900], ['#/mesa', 390, 844], ['#/painel', 1440, 900]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, bypassCSP: true });
    const p = await ctx.newPage();
    const cdp = await ctx.newCDPSession(p);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await p.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await p.addInitScript(() => {
      sessionStorage.setItem('npt-intro', '1');
      window.__v = { lcp: 0, cls: 0, inp: 0 };
      new PerformanceObserver((l) => l.getEntries().forEach((e) => (window.__v.lcp = e.startTime))).observe({ type: 'largest-contentful-paint', buffered: true });
      window.__v.fontes = [];
      new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (!e.hadRecentInput) { window.__v.cls += e.value; if (e.value > 0.005) window.__v.fontes.push(`${e.value.toFixed(3)}@${Math.round(e.startTime)}: ${(e.sources || []).slice(0, 3).map((x) => (x.node ? `${x.node.nodeName}#${x.node.id || ''}.${String(x.node.className || '').slice(0, 24)} ${Math.round(x.previousRect.y)}→${Math.round(x.currentRect.y)} h${Math.round(x.previousRect.height)}→${Math.round(x.currentRect.height)}` : '?')).join(' | ')}`); } })).observe({ type: 'layout-shift', buffered: true });
      new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (e.interactionId) window.__v.inp = Math.max(window.__v.inp, e.duration); })).observe({ type: 'event', durationThreshold: 16, buffered: true });
    });
    await p.goto(`http://localhost:${ABERTO}/${hash}`);
    await pronto(p);
    await p.waitForTimeout(2500);
    if (hash === '#/mesa') {
      for (const sel of ['#tab-historico', '#tab-ordens', '[data-blado="venda"]', '[data-blado="compra"]', '#drawerToggle']) await p.click(sel).catch(() => {});
    } else {
      for (const sel of ['#tfs [data-tf="H1"]', '#clockToggle', '.bias-top .info-btn']) await p.click(sel).catch(() => {});
    }
    await p.waitForTimeout(800);
    const v = await p.evaluate(() => window.__v);
    assert.ok(v.lcp > 0 && v.lcp < 2500, `${hash} ${w}: LCP ${Math.round(v.lcp)} ms`);
    assert.ok(v.cls < 0.1, `${hash} ${w}: CLS ${v.cls.toFixed(3)} · ${v.fontes.join(' ; ')}`);
    assert.ok(v.inp < 200, `${hash} ${w}: INP ${Math.round(v.inp)} ms`);
    await ctx.close();
  }
});

// ---------- acessibilidade WCAG 2.2 AA (axe-core) em todas as telas ----------
const AXE = readFileSync(process.env.AXE_PATH || require.resolve('axe-core/axe.min.js'), 'utf8');
async function violacoes(p) {
  await p.addScriptTag({ content: AXE });
  return p.evaluate(async () => (await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }, resultTypes: ['violations'] })).violations.map((v) => `${v.id} (${v.nodes.length}): ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`));
}

test('acessibilidade: nenhuma violação WCAG 2.2 AA (axe) nas telas do site, em 1440 e 390 px', async () => {
  const telas = ['mesa', 'painel', 'mercado', 'noticias', 'projecoes', 'conta', 'bot', 'cerebro', 'diario', 'relatorio', 'personalizar'];
  const falhas = [];
  for (const w of [1440, 390]) {
    const p = await nova(ABERTO, { w, h: w > 500 ? 900 : 844 });
    await p.goto(`http://localhost:${ABERTO}/#/mesa`);
    await pronto(p);
    for (const t of telas) {
      await p.goto(`http://localhost:${ABERTO}/#/${t}`);
      await p.waitForTimeout(t === 'noticias' ? 2000 : 900);
      for (const v of await violacoes(p)) falhas.push(`${t}@${w}: ${v}`);
    }
    await p.context().close();
  }
  assert.deepEqual(falhas, []);
});

test('acessibilidade: acesso, admin e diálogos sem violação WCAG 2.2 AA', async () => {
  const base = `http://localhost:${LOGIN}`;
  const falhas = [];
  const p = await nova(LOGIN, { w: 390, h: 844 });
  await p.goto(base);
  await p.waitForSelector('#authScreen:not([hidden])');
  for (const v of await violacoes(p)) falhas.push(`acesso: ${v}`);
  await p.goto(`${base}/admin`);
  await p.waitForSelector('#admLoginForm');
  await p.fill('#admLoginForm [name=nome]', 'admin');
  await p.fill('#admLoginForm [name=senha]', 'senha-admin-teste-123');
  await p.click('#admLoginForm button[type=submit]');
  await p.waitForSelector('#admApp:not([hidden])');
  for (const s of ['visao', 'acessos', 'video', 'dashboard', 'motores', 'agentes', 'auditoria', 'estudos']) {
    await p.goto(`${base}/admin#/${s}`);
    await p.waitForTimeout(700);
    for (const v of await violacoes(p)) falhas.push(`admin ${s}: ${v}`);
  }
  const q = await nova(ABERTO);
  await q.goto(`http://localhost:${ABERTO}/#/mesa`);
  await pronto(q);
  await q.keyboard.press('Control+k');
  for (const v of await violacoes(q)) falhas.push(`paleta: ${v}`);
  await q.keyboard.press('Escape');
  await q.click('#replayBtn');
  for (const v of await violacoes(q)) falhas.push(`replay: ${v}`);
  assert.deepEqual(falhas, []);
  for (const x of [p, q]) await x.context().close();
});

test('escritório: o edifício troca de andar, a recepção liga e desliga e nada viola WCAG 2.2 AA', async () => {
  const falhas = [];
  for (const w of [1440, 390]) {
    const p = await nova(ABERTO, { w, h: w > 500 ? 900 : 844 });
    await p.goto(`http://localhost:${ABERTO}/escritorio`);
    // na entrada aparece o prédio inteiro: os andares são as placas (o elevador aparece dentro do andar)
    await p.waitForSelector('.esc-tag-andar', { timeout: 20000 });
    await p.waitForTimeout(1500);
    for (const v of await violacoes(p)) falhas.push(`escritório@${w}: ${v}`);
    // clique direto no elemento: sem placa de vídeo a cena 3D deixa o navegador do CI lento para a checagem de estabilidade
    await p.$eval('#predioLista [data-piso="recepcao"]', (b) => b.click());
    await p.waitForSelector('#recepcao:not([hidden])');
    for (const v of await violacoes(p)) falhas.push(`recepção@${w}: ${v}`);
    // desligar o escritório inteiro: o elevador avisa e a escolha fica salva
    await p.$eval('#recTudo', (b) => b.click());
    await p.waitForFunction(() => /desligado/.test(document.getElementById('predioLista').textContent));
    assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('npt-esc-recepcao')).desligado), true);
    await p.$eval('#recTudo', (b) => b.click());
    await p.$eval('#btnHead', (b) => b.click());
    await p.waitForSelector('#caixa:not([hidden])');
    for (const v of await violacoes(p)) falhas.push(`caixa@${w}: ${v}`);
    assert.deepEqual(p.erros, [], `erros na página: ${p.erros.join(' | ')}`);
    await p.context().close();
  }
  assert.deepEqual(falhas, []);
});

// operação feita pelo próprio motor do escritório, com o cenário do gráfico (o snapshot simulado é marcado como real em nova())
const operarNoEscritorio = (p) =>
  p.evaluate(async () => {
    const e = window.__escritorio;
    const { executarIdeia } = await import('/js/escritorio/turno.js');
    const { closePosition } = await import('/js/conta/demo.js');
    const { render } = await import('/js/escritorio/tela/index.js');
    const a = e.andares.mt5[0];
    const snap = e.snaps.get(`${a.symbol}|${a.tf}`).snap;
    const px = snap.candles.at(-1).c;
    const contrato = e.cfg.plataformas.find((x) => x.id === 'mt5').ativos.find((x) => x.symbol === a.symbol).contrato;
    a.conta.posicoes.length = 0;
    a.conta.ordens.length = 0;
    for (const [n, fechar] of [[1, true], [2, false]]) {
      const ideia = { id: `e2e${n}`, t: Date.now(), traderId: a.id, symbol: a.symbol, tf: a.tf, lado: 'compra', entrada: px, stop: px - 5, alvo: px + 10, rr: 2, forca: 60, titulo: 'Reteste do suporte', riscoPct: 0.5, vies: 'comprador', tese: ['Técnico: rejeição no suporte'], pareceres: ['Risco: exposição ok.'], status: 'proposta', velaT: snap.candles.at(-2).t, contexto: 'londres|comprador|forte', debate: { altista: { conviccao: 70, args: [{ texto: 'Tendência de alta' }] }, baixista: { conviccao: 30, args: [{ texto: 'RSI alto' }] } } };
      executarIdeia(ideia, a, px, Date.now(), contrato);
      if (fechar) closePosition(a.conta, a.conta.posicoes.at(-1).id, px + 10, Math.floor(Date.now() / 1000), 'alvo');
    }
    render();
    return a.id;
  });

test('escritório: começa no prédio, o andar abre, e o computador do funcionário mostra o histórico com o porquê', async () => {
  const falhas = [];
  for (const w of [1440, 390]) {
    const p = await nova(ABERTO, { real: true, w, h: w > 500 ? 900 : 844 });
    await p.goto(`http://localhost:${ABERTO}/escritorio`);
    await p.waitForFunction(() => window.__escritorio?.snaps.size > 1, null, { timeout: 20000 });
    assert.equal(await p.evaluate(() => window.__escritorio.piso), 'predio');
    assert.equal(await p.locator('.esc-tag-andar').count(), 6, 'uma placa por andar');
    await p.$eval('.esc-tag-andar:nth-of-type(2)', (b) => b.click());
    await p.waitForFunction(() => window.__escritorio.piso !== 'predio', null, { timeout: 15000 });
    await p.$eval('#btnPredio', (b) => b.click());
    await p.waitForFunction(() => window.__escritorio.piso === 'predio', null, { timeout: 15000 });

    const id = await operarNoEscritorio(p);
    // botão direito no funcionário → abrir o computador
    await p.evaluate(async () => (await import('/js/escritorio/tela/predio.js')).abrirEquipe());
    await p.$eval(`#escLista [data-ag="${id}"]`, (b) => b.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 60, clientY: 200 })));
    await p.waitForSelector('.ctx-menu');
    for (const v of await violacoes(p)) falhas.push(`menu@${w}: ${v}`);
    assert.equal(await p.evaluate(() => document.activeElement.textContent), 'Abrir o computador');
    await p.keyboard.press('Enter');
    await p.waitForSelector('#computador[open] #pcCorpo details');
    const texto = await p.textContent('#pcCorpo');
    assert.match(texto, /Por que comprou.*rejeição no suporte/s);
    assert.match(texto, /A favor 70%.*Contra 30%/s);
    assert.match(texto, /Quem conferiu.*exposição ok/s);
    assert.match(texto, /Como terminou.*Alvo atingido/s);
    for (const v of await violacoes(p)) falhas.push(`computador@${w}: ${v}`);
    await p.keyboard.press('Escape');
    assert.equal(await p.evaluate(() => document.getElementById('computador').open), false);
    assert.equal(await p.evaluate(() => window.__escritorio.piso), 'predio', 'Esc fecha só a janela');
    assert.deepEqual(p.erros, []);
    await p.context().close();
  }
  assert.deepEqual(falhas, []);
});

test('botão direito no site: ordem no preço clicado, alerta, teclado e menu do bloco', async () => {
  const p = await nova(ABERTO, { real: true });
  await p.goto(`http://localhost:${ABERTO}/#/mesa`);
  await pronto(p);
  await p.waitForFunction(() => /lote/.test(document.getElementById('boletaPrevia')?.textContent || ''));
  const meio = { x: 200, y: 400 };
  await p.click('#chart', { button: 'right', position: meio });
  await p.waitForSelector('.ctx-menu');
  assert.deepEqual(await violacoes(p), []);
  // perder o foco ou a barra do celular recolher (só a altura muda) não fecha o menu
  await p.evaluate(() => window.dispatchEvent(new Event('blur')));
  await p.setViewportSize({ width: 1440, height: 860 });
  assert.equal(await p.locator('.ctx-menu').count(), 1);
  await p.setViewportSize({ width: 1440, height: 900 });
  await p.click('.ctx-menu button:has-text("Comprar em")');
  assert.match(await p.$eval('#boletaForm', (f) => f.tipo.value), /limite|stop/);
  assert.ok((await p.$eval('#boletaForm', (f) => Number(f.preco.value))) > 0);
  assert.equal(await p.isVisible('#boletaConf'), false, 'o menu só preenche: quem envia é a pessoa');
  await p.click('#chart', { button: 'right', position: meio });
  await p.click('.ctx-menu button:has-text("Avisar quando")');
  assert.equal(await p.locator('#alertList .al').count(), 1);
  // teclado: setas andam, Esc fecha e o foco volta
  await p.focus('#mesaLista .ml-item');
  await p.$eval('#mesaLista .ml-item', (b) => b.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })));
  await p.keyboard.press('ArrowDown');
  assert.equal(await p.evaluate(() => document.activeElement.textContent), 'Ver notícias');
  await p.keyboard.press('Escape');
  assert.equal(await p.locator('.ctx-menu').count(), 0);
  assert.ok(await p.evaluate(() => document.activeElement.classList.contains('ml-item')));
  await p.goto(`http://localhost:${ABERTO}/#/painel`);
  await p.click('#painelGrid [data-block="termometro"] h2', { button: 'right' });
  await p.click('.ctx-menu button:has-text("Esconder este bloco")');
  assert.equal(await p.locator('#painelGrid [data-block="termometro"]').count(), 0);
  assert.deepEqual(p.erros, []);
  await p.context().close();
});

test('ensinar a equipe: lê PDF e texto no navegador, mostra as lições, guarda só elas e esquece quando pedido', async () => {
  const falhas = [];
  const frase = 'Compre no suporte e venda na resistencia. Nunca arrisque mais de 0,5% do capital por operacao.';
  const conteudo = `BT /F1 8 Tf 20 100 Td (${frase}) Tj 0 -20 Td (${'Estude o grafico com calma todos os dias. '.repeat(6)}) Tj ET`;
  const pdf = `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 900 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n4 0 obj<</Length ${conteudo.length}>>stream\n${conteudo}\nendstream endobj\n5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>`;
  for (const w of [1440, 390]) {
    const p = await nova(ABERTO, { w, h: w > 500 ? 900 : 844 });
    const enviados = [];
    p.on('request', (r) => r.method() === 'POST' && enviados.push(r.postData() || ''));
    await p.goto(`http://localhost:${ABERTO}/escritorio`);
    await p.waitForFunction(() => window.__escritorio?.snaps.size > 0, null, { timeout: 20000 });
    await p.$eval('#btnMais', (b) => b.click());
    await p.click('.ctx-menu button:has-text("Ensinar a equipe")');
    await p.setInputFiles('#estArquivo', [
      { name: 'Livro_teste.pdf', mimeType: 'application/pdf', buffer: Buffer.from(pdf, 'latin1') },
      { name: 'aula.mp4', mimeType: 'video/mp4', buffer: Buffer.from('x') },
      { name: 'foto.png', mimeType: 'image/png', buffer: Buffer.from('x') },
    ]);
    await p.waitForSelector('#estFila .up', { timeout: 15000 });
    assert.match(await p.textContent('#estFila'), /2 lições.*descartado.*leitura de vídeo ainda não está ligada.*Formato não aceito/s);
    assert.match(await p.textContent('#estLicoes'), /Comprar no suporte.*até 0,5% do saldo/s);
    for (const v of await violacoes(p)) falhas.push(`estudo@${w}: ${v}`);
    const guardado = await p.evaluate(() => JSON.stringify(localStorage));
    assert.doesNotMatch(guardado + enviados.join(), /Estude o grafico|Nunca arrisque/, 'o texto do livro não fica guardado nem é enviado');
    p.on('dialog', (d) => d.accept());
    await p.click('[data-est-esquecer]');
    assert.equal(await p.evaluate(() => window.__escritorio.conhecimento.materiais.length), 0);
    assert.deepEqual(p.erros, []);
    await p.context().close();
  }
  assert.deepEqual(falhas, []);
});
