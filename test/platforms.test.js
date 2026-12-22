import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLATFORMS, ASSETS, platformList, getContract } from '../server/platforms.js';
import { positionSize } from '../server/engine/risk.js';
import { marketStatus, SESSIONS } from '../server/engine/sessions.js';
import { parseYahooChart, parseBrapi, aggregate } from '../server/feeds/b3.js';
import { pickProvider } from '../server/feeds/providers.js';

// ---------- registro ----------
test('cada ativo de cada plataforma existe e tem nome, classe e casas decimais', () => {
  for (const p of Object.values(PLATFORMS)) {
    for (const s of p.ativos) {
      assert.ok(ASSETS[s], `${s} sem cadastro`);
      assert.ok(ASSETS[s].nome && ASSETS[s].classe && Number.isInteger(ASSETS[s].decimals), s);
    }
  }
});

test('plataformas pedidas com os ativos e moedas certos', () => {
  assert.deepEqual(PLATFORMS.mt5.ativos, ['XAU/USD', 'EUR/USD', 'USD/BRL', 'NDX', 'BTC/USD']);
  assert.deepEqual(PLATFORMS.b3.ativos, ['WIN', 'WDO', 'IBOV', 'PETR4', 'VALE3', 'ITUB4', 'BOVA11']);
  assert.deepEqual(PLATFORMS.cripto.ativos, ['BTC/USD', 'ETH/USD', 'SOL/USD', 'BNB/USD', 'XRP/USD']);
  assert.deepEqual(PLATFORMS.nasdaq.ativos, ['NDX', 'QQQ', 'NVDA', 'AAPL', 'MSFT', 'TSLA']);
  assert.equal(PLATFORMS.nasdaq.moeda, 'USD');
  assert.equal(PLATFORMS.mt5.moeda, 'USD');
  assert.equal(PLATFORMS.b3.moeda, 'BRL');
  assert.equal(PLATFORMS.cripto.moeda, 'USD');
});

test('todo ativo negociável tem contrato; IBOV (índice) não tem', () => {
  for (const p of Object.values(PLATFORMS)) for (const s of p.ativos) if (s !== 'IBOV') assert.ok(getContract(p.id, s), `${p.id}/${s}`);
  assert.equal(getContract('b3', 'IBOV'), null);
});

test('contratos da B3: WIN R$ 0,20 por ponto, WDO R$ 10 por ponto, ações lote de 100 e fracionário de 1', () => {
  assert.equal(getContract('b3', 'WIN').valorPorPontoPorLote, 0.2);
  assert.equal(getContract('b3', 'WDO').valorPorPontoPorLote, 10);
  for (const s of ['PETR4', 'VALE3', 'ITUB4', 'BOVA11']) {
    const c = getContract('b3', s);
    assert.equal(c.lotePadrao, 100);
    assert.equal(c.loteMin, 1);
    assert.equal(c.passo, 1);
  }
});

test('WIN e WDO avisam que são referência, não o contrato futuro', () => {
  assert.match(ASSETS.WIN.referencia, /\^BVSP/);
  assert.match(ASSETS.WIN.referencia, /Não é a cotação do contrato futuro/);
  assert.match(ASSETS.WDO.referencia, /USDBRL=X/);
  assert.equal(ASSETS.WDO.escala, 1000);
});

test('platformList entrega o que o front precisa', () => {
  const l = platformList();
  assert.equal(l.length, 4);
  const b3 = l.find((p) => p.id === 'b3');
  assert.equal(b3.atrasoMin, 15);
  assert.deepEqual(b3.sessoes, ['b3futuros', 'b3acoes']);
  assert.equal(b3.ativos.find((a) => a.symbol === 'WIN').contrato.valorPorPontoPorLote, 0.2);
});

test('fonte de dados por ativo', () => {
  if (process.env.SIMULATED === '1') return;
  assert.equal(pickProvider('PETR4').id, 'b3'); // cadeia brapi → Yahoo
  assert.equal(pickProvider('ETH/USD').id, 'binance');
});

// ---------- calculadora por plataforma ----------
test('WIN: R$ 5.000, 1%, stop de 200 pontos = 1 contrato (R$ 40 de risco)', () => {
  const r = positionSize({ platform: 'b3', symbol: 'WIN', saldo: 5000, riscoPct: 1, entrada: 130000, stop: 129800, alvo: 130400 });
  assert.equal(r.lotes, 1);
  assert.equal(r.riscoReal, 40);
  assert.equal(r.moeda, 'BRL');
  assert.equal(r.rr, 2);
});

test('WDO: stop de 10 pontos com R$ 50 de risco fica abaixo do mínimo e avisa', () => {
  const r = positionSize({ platform: 'b3', symbol: 'WDO', saldo: 5000, riscoPct: 1, entrada: 5400, stop: 5390 });
  assert.equal(r.lotes, 0);
  assert.equal(r.abaixoDoMinimo, true);
  assert.match(r.aviso, /R\$\s?100,00/);
});

test('PETR4: separa lote padrão e fracionário', () => {
  const r = positionSize({ platform: 'b3', symbol: 'PETR4', saldo: 5000, riscoPct: 1, entrada: 38, stop: 37.7 });
  assert.equal(r.lotes, 166);
  assert.equal(r.lotesPadrao, 1);
  assert.equal(r.fracionario, 66);
});

test('IBOV não calcula posição e indica WIN ou BOVA11', () => {
  assert.throws(() => positionSize({ platform: 'b3', symbol: 'IBOV', saldo: 5000, riscoPct: 1, entrada: 130000, stop: 129000 }), /WIN|BOVA11/);
});

test('Cripto aceita fração de BTC', () => {
  const r = positionSize({ platform: 'cripto', symbol: 'BTC/USD', saldo: 1000, riscoPct: 1, entrada: 95000, stop: 94500 });
  assert.equal(r.lotes, 0.02);
  assert.equal(r.unidade, 'BTC');
});

test('ativo fora da plataforma é recusado', () => {
  assert.throws(() => positionSize({ platform: 'cripto', symbol: 'XAU/USD', saldo: 1000, riscoPct: 1, entrada: 4100, stop: 4095 }), /não faz parte/);
});

// ---------- sessões da B3 ----------
test('B3 ações abertas às 10h30 de Brasília num dia útil; fechadas às 18h, quando WIN/WDO seguem abertos', () => {
  const d1030 = new Date('2025-07-09T13:30:00Z'); // quarta, 10h30 em Brasília
  const d1800 = new Date('2025-07-09T21:00:00Z'); // 18h00
  assert.equal(marketStatus('b3acao', d1030).aberto, true);
  assert.equal(marketStatus('b3acao', d1800).aberto, false);
  assert.equal(marketStatus('b3futuro', d1800).aberto, true);
  assert.equal(marketStatus('b3futuro', new Date('2025-07-09T21:30:00Z')).aberto, false); // 18h30
});

test('B3 fechada no sábado e abre WIN às 9h', () => {
  assert.equal(marketStatus('b3futuro', new Date('2025-07-12T15:00:00Z')).aberto, false);
  assert.equal(marketStatus('b3futuro', new Date('2025-07-09T12:05:00Z')).aberto, true); // 9h05
  assert.equal(marketStatus('b3acao', new Date('2025-07-09T12:05:00Z')).aberto, false);
});

test('sessões da B3 existem com os horários pedidos', () => {
  const a = SESSIONS.find((s) => s.id === 'b3acoes');
  const f = SESSIONS.find((s) => s.id === 'b3futuros');
  assert.deepEqual([a.abre, a.fecha, a.tz], [600, 1075, 'America/Sao_Paulo']);
  assert.deepEqual([f.abre, f.fecha], [540, 1105]);
});

// ---------- parsers de dados da B3 ----------
const yahooSample = {
  chart: {
    result: [{
      meta: { currency: 'BRL', exchangeDataDelayedBy: 15 },
      timestamp: [1752070200, 1752070500, 1752070800],
      indicators: { quote: [{ open: [38, null, 38.2], high: [38.3, 38.4, 38.5], low: [37.9, 38, 38.1], close: [38.1, 38.2, 38.4], volume: [100, 200, 300] }] },
    }],
  },
};

test('Yahoo: descarta velas com campo nulo e lê o atraso', () => {
  const p = parseYahooChart(yahooSample);
  assert.equal(p.candles.length, 2);
  assert.equal(p.atrasoMin, 15);
  assert.equal(p.candles[1].c, 38.4);
});

test('Yahoo: escala do WDO (USDBRL × 1000)', () => {
  const p = parseYahooChart({ chart: { result: [{ meta: {}, timestamp: [1], indicators: { quote: [{ open: [5.4], high: [5.41], low: [5.39], close: [5.405], volume: [0] }] } }] } }, { escala: 1000 });
  assert.equal(Math.round(p.candles[0].c * 10) / 10, 5405);
});

test('Yahoo: resposta de erro vira exceção (cai no simulado)', () => {
  assert.throws(() => parseYahooChart({ chart: { result: null, error: { description: 'No data found' } } }), /No data found/);
});

test('brapi: lê histórico e ordena por data', () => {
  const p = parseBrapi({ results: [{ historicalDataPrice: [{ date: 20, open: 2, high: 3, low: 1, close: 2.5, volume: 9 }, { date: 10, open: 1, high: 2, low: 0.5, close: 1.5 }] }] });
  assert.deepEqual(p.candles.map((c) => c.t), [10, 20]);
});

test('agregação de 60 min para 4 h', () => {
  const h = 3600;
  const c = [0, 1, 2, 3, 4].map((i) => ({ t: 14400 * 10 + i * h, o: i, h: i + 1, l: i - 1, c: i + 0.5, v: 1 }));
  const a = aggregate(c, 14400);
  assert.equal(a.length, 2);
  assert.deepEqual([a[0].o, a[0].h, a[0].l, a[0].c, a[0].v], [0, 4, -1, 3.5, 4]);
});

test('Nasdaq: ações dos EUA só abrem no pregão regular de Nova York', async () => {
  const { marketStatus } = await import('../server/engine/sessions.js');
  const terca1030NY = new Date(Date.UTC(2026, 11, 22, 15, 30)); // 10h30 em Nova York (inverno, UTC-5)
  const terca0800NY = new Date(Date.UTC(2026, 11, 22, 13, 0));
  const sabado = new Date(Date.UTC(2026, 11, 26, 16, 0));
  assert.equal(marketStatus('usacao', terca1030NY).aberto, true);
  assert.equal(marketStatus('usacao', terca0800NY).aberto, false);
  assert.match(marketStatus('usacao', sabado).observacao, /Pregão de Nova York fechado/);
  for (const s of ['QQQ', 'AAPL', 'NVDA', 'MSFT', 'TSLA']) assert.equal(ASSETS[s].fonte, 'twelvedata');
  assert.equal(ASSETS['BNB/USD'].binance, 'BNBUSDT');
});
