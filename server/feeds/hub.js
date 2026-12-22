// Hub ao vivo: um canal por ativo+timeframe, compartilhado entre todos os navegadores conectados.
// Fluxo: provider -> ticks -> CandleSeries -> analyze() a cada vela/2s -> narrate() -> SSE para os clientes.
import { SYMBOLS, TIMEFRAMES } from '../config.js';
import { CandleSeries } from './candles.js';
import { pickProvider, simulated } from './providers.js';
import { analyze, narrate } from '../engine/analysis.js';
import { marketStatus } from '../engine/sessions.js';
import { safeSettlement, redact } from './b3.js';
import { applyRules } from '../engine/regras.js';
import { bibliotecaSync, loadBiblioteca } from '../estudos/biblioteca.js';

// Mesmo formato no modo local (SSE) e na Vercel (snapshot)
export function statusFor(provider, symbol, motivoFallback, spec, ajuste = null) {
  const simulado = provider?.id === 'simulado';
  const m = provider?.meta?.(symbol) || {};
  return {
    fonte: simulado ? 'simulado' : m.provedor || provider?.id,
    fonteNome: m.fonte || provider?.id,
    simulado,
    motivoFallback: motivoFallback || null,
    atrasoMin: simulado ? 0 : m.atrasoMin || 0,
    referencia: spec.referencia || null,
    aviso: simulado ? null : m.aviso || null,
    ajuste,
    mercado: marketStatus(spec.classe),
  };
}

const channels = new Map();

class Channel {
  constructor(symbol, tf) {
    this.symbol = symbol;
    this.tf = tf;
    this.spec = SYMBOLS[symbol];
    this.series = new CandleSeries(TIMEFRAMES[tf].sec);
    this.clients = new Set();
    this.analysis = null;
    this.lastNarration = [];
    this.provider = null;
    this.ready = this.start();
  }

  async start() {
    let provider = pickProvider(this.symbol);
    try {
      this.series.load(await provider.history(this.symbol, this.tf));
    } catch (e) {
      console.warn(`[hub] ${provider.id} falhou para ${this.symbol} ${this.tf}: ${redact(e.message)}. Usando simulado.`);
      provider = simulated;
      this.series.load(await provider.history(this.symbol, this.tf));
      this.fallbackReason = redact(e.message);
    }
    this.provider = provider;
    this.unsub = provider.subscribe(this.symbol, (p, ts, v) => this.onTick(p, ts, v), this.series.candles.at(-1)?.c);
    this.recompute(true);
    if (this.symbol === 'WIN' || this.symbol === 'WDO') {
      const loadAjuste = async () => {
        this.ajuste = await safeSettlement(this.symbol);
      };
      await loadAjuste();
      this.ajusteTimer = setInterval(loadAjuste, 30 * 60e3);
    }
    this.timer = setInterval(() => this.broadcast('tick', this.tickPayload()), 1000);
    this.statusTimer = setInterval(() => this.broadcast('status', this.statusPayload()), 30000);
  }

  onTick(price, ts, vol) {
    const closedCandle = this.series.tick(price, ts, vol);
    if (closedCandle) this.recompute(false);
  }

  recompute(first) {
    const prev = this.analysis;
    loadBiblioteca().catch(() => {}); // atualiza em segundo plano; o motor usa a última versão carregada
    const closed = this.series.closed();
    this.analysis = applyRules(analyze(closed, { decimals: this.spec.decimals, assetClass: this.spec.classe }), bibliotecaSync(), {
      candles: closed,
      assetClass: this.spec.classe,
    });
    const msgs = narrate(first ? null : prev, this.analysis, { symbol: this.symbol, tf: this.tf, decimals: this.spec.decimals });
    this.broadcast('analysis', this.analysisPayload());
    for (const m of msgs) this.say(m);
  }

  say(texto, tipo = 'mercado') {
    const msg = { t: Date.now(), texto, tipo };
    this.lastNarration.push(msg);
    if (this.lastNarration.length > 50) this.lastNarration.shift();
    this.broadcast('narration', msg);
  }

  tickPayload() {
    return { candle: this.series.candles.at(-1) };
  }

  statusPayload() {
    return statusFor(this.provider, this.symbol, this.fallbackReason, this.spec, this.ajuste);
  }

  analysisPayload() {
    const { series, ...rest } = this.analysis || {};
    // envia apenas o final das séries para o gráfico
    const n = this.series.candles.length;
    return { ...rest, series: series ? { ema20: series.ema20, ema50: series.ema50, rsi: series.rsi } : null, n };
  }

  snapshot() {
    return {
      symbol: this.symbol,
      tf: this.tf,
      spec: this.spec,
      candles: this.series.candles,
      analysis: this.analysisPayload(),
      status: this.statusPayload(),
      narration: this.lastNarration.slice(-15),
    };
  }

  broadcast(event, data) {
    const chunk = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of this.clients) res.write(chunk);
  }

  stop() {
    this.unsub?.();
    clearInterval(this.timer);
    clearInterval(this.statusTimer);
    clearInterval(this.ajusteTimer);
  }
}

export async function getChannel(symbol, tf) {
  if (!SYMBOLS[symbol]) throw new Error(`Ativo desconhecido: ${symbol}`);
  if (!TIMEFRAMES[tf]) throw new Error(`Timeframe desconhecido: ${tf}`);
  const key = `${symbol}|${tf}`;
  if (!channels.has(key)) channels.set(key, new Channel(symbol, tf));
  const ch = channels.get(key);
  await ch.ready;
  return ch;
}

export function attachClient(ch, res) {
  ch.clients.add(res);
  return () => {
    ch.clients.delete(res);
    // encerra canais sem ninguém assistindo após 2 min (economiza cota de API)
    setTimeout(() => {
      if (ch.clients.size === 0) {
        ch.stop();
        channels.delete(`${ch.symbol}|${ch.tf}`);
      }
    }, 120000);
  };
}
