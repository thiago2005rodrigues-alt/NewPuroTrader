// Agrega ticks em velas por timeframe.
export class CandleSeries {
  constructor(tfSec, max = 600) {
    this.tfSec = tfSec;
    this.max = max;
    this.candles = [];
  }

  load(candles) {
    this.candles = candles.slice(-this.max);
  }

  // retorna true quando uma vela fecha (nova vela aberta)
  tick(price, tsMs, volume = 0) {
    const t = Math.floor(tsMs / 1000 / this.tfSec) * this.tfSec;
    const lastC = this.candles.at(-1);
    if (lastC && t < lastC.t) return false; // tick atrasado
    if (lastC && lastC.t === t) {
      lastC.h = Math.max(lastC.h, price);
      lastC.l = Math.min(lastC.l, price);
      lastC.c = price;
      lastC.v += volume;
      return false;
    }
    this.candles.push({ t, o: price, h: price, l: price, c: price, v: volume });
    if (this.candles.length > this.max) this.candles.shift();
    return Boolean(lastC);
  }

  // velas fechadas (sem a vela em formação), usadas pela análise
  closed() {
    return this.candles.slice(0, -1);
  }
}
