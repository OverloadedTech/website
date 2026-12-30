import type { Candle } from "./market";

// the maths behind the lines on the chart. what comes out is as long as what goes in, with NaN
// where there isn't enough before it yet

export const sma = (list: number[], n: number) =>
  list.map((_, i) =>
    i < n - 1 ? NaN : list.slice(i - n + 1, i + 1).reduce((sum, v) => sum + v, 0) / n,
  );

// starts with the average of the first n, then every new one counts for this much
function trail(list: number[], n: number, weight: number) {
  const from = list.findIndex((v) => !Number.isNaN(v));
  if (from < 0) return list;
  let now = NaN;
  return list.map((v, i) => {
    if (i < from + n - 1) return NaN;
    if (i === from + n - 1) now = list.slice(from, i + 1).reduce((sum, v) => sum + v, 0) / n;
    else now += (v - now) * weight;
    return now;
  });
}

export const ema = (list: number[], n: number) => trail(list, n, 2 / (n + 1));

export function rsi(list: number[], n: number) {
  const moves = list.map((v, i) => (i ? v - list[i - 1] : NaN));
  const side = (sign: number) =>
    trail(
      moves.map((m) => (m * sign > 0 ? Math.abs(m) : m * 0)),
      n,
      1 / n,
    );
  const down = side(-1);
  return side(1).map((up, i) => (up + down[i] === 0 ? 50 : (100 * up) / (up + down[i])));
}

/** two standard deviations up and down from the average */
export function bollinger(list: number[], n: number) {
  const middle = sma(list, n);
  const wide = middle.map((m, i) =>
    i < n - 1
      ? NaN
      : 2 * Math.sqrt(list.slice(i - n + 1, i + 1).reduce((s, v) => s + (v - m) ** 2, 0) / n),
  );
  return { top: middle.map((m, i) => m + wide[i]), low: middle.map((m, i) => m - wide[i]) };
}

export function macd(list: number[], fast: number, slow: number, n: number) {
  const slower = ema(list, slow);
  const line = ema(list, fast).map((v, i) => v - slower[i]);
  return { line, signal: ema(line, n) };
}

export function stochastic(candles: Candle[], n: number, smooth: number) {
  const raw = candles.map((c, i) => {
    if (i < n - 1) return NaN;
    const last = candles.slice(i - n + 1, i + 1);
    const top = Math.max(...last.map((c) => c.high));
    const low = Math.min(...last.map((c) => c.low));
    return top === low ? 50 : (100 * (c.close - low)) / (top - low);
  });
  const k = sma(raw, smooth);
  return { k, d: sma(k, smooth) };
}

/** candles that are half the one before, so a trend stays one colour */
export function heikin(candles: Candle[]) {
  let open = 0;
  let close = 0;
  return candles.map((c, i): Candle => {
    open = i ? (open + close) / 2 : (c.open + c.close) / 2;
    close = (c.open + c.high + c.low + c.close) / 4;
    return { ...c, open, close, high: Math.max(c.high, open), low: Math.min(c.low, open) };
  });
}
