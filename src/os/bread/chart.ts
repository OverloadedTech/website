import type { Candle, Interval } from "./market";

const AMBER = "#ffa62b";
const UP = "#5fcf6b";
const DOWN = "#ff5b4d";
const GRID = "#2b2114";
const TEXT = "#a98a5c";

// 1, 2 or 5 times a power of ten, whichever gives about this many lines
function nice(range: number, lines: number) {
  const rough = range / lines;
  const power = 10 ** Math.floor(Math.log10(rough));
  return ([1, 2, 5, 10].find((n) => n * power >= rough) ?? 10) * power;
}

const two = (n: number) => String(n).padStart(2, "0");
const label = (at: number, interval: Interval) => {
  const d = new Date(at);
  return interval >= 60
    ? `${d.getDate()} ${d.toLocaleString("en", { month: "short" })}`
    : `${two(d.getHours())}:${two(d.getMinutes())}`;
};

export function drawChart(
  canvas: HTMLCanvasElement,
  candles: Candle[],
  interval: Interval,
  price: (n: number) => string,
) {
  const scale = devicePixelRatio || 1;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!w || !h) return;
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const g = canvas.getContext("2d")!;
  g.scale(scale, scale);
  g.font = `11px ${getComputedStyle(canvas).fontFamily}`;
  g.textBaseline = "middle";

  const step = 7;
  const bottom = h - 18;
  const shown = candles.slice(-Math.floor((w - 70) / step));
  if (!shown.length) return;
  const last = shown[shown.length - 1];
  const top = Math.max(...shown.map((c) => c.high));
  const low = Math.min(...shown.map((c) => c.low));
  const pad = (top - low) * 0.08 || top * 0.001;
  const max = top + pad;
  const min = low - pad;
  const side =
    Math.ceil(Math.max(g.measureText(price(max)).width, g.measureText(price(min)).width)) + 14;
  const right = w - side;
  const y = (v: number) => Math.round(((max - v) / (max - min)) * (bottom - 6)) + 6;

  const gap = nice(max - min, Math.max(2, bottom / 44));
  for (let v = Math.ceil(min / gap) * gap; v < max; v += gap) {
    g.fillStyle = GRID;
    g.fillRect(0, y(v), right, 1);
    if (Math.abs(y(v) - y(last.close)) < 14) continue;
    g.fillStyle = TEXT;
    g.fillText(price(v), right + 8, y(v));
  }

  const x0 = Math.max(0, right - shown.length * step);
  const every = Math.ceil(84 / step);
  g.textAlign = "center";
  shown.forEach((c, i) => {
    const x = x0 + i * step;
    if ((shown.length - 1 - i) % every === Math.floor(every / 2) && x > 30) {
      g.fillStyle = GRID;
      g.fillRect(x + 2, 0, 1, bottom);
      g.fillStyle = TEXT;
      g.fillText(label(c.begin, interval), x + 2, h - 8);
    }
  });
  g.textAlign = "left";
  shown.forEach((c, i) => {
    const x = x0 + i * step;
    g.fillStyle = c.close >= c.open ? UP : DOWN;
    g.fillRect(x + 2, y(c.high), 1, Math.max(1, y(c.low) - y(c.high)));
    const a = y(Math.max(c.open, c.close));
    g.fillRect(x, a, 5, Math.max(1, y(Math.min(c.open, c.close)) - a));
  });

  // the price right now
  g.fillStyle = AMBER;
  for (let x = 0; x < right; x += 6) g.fillRect(x, y(last.close), 3, 1);
  g.fillRect(right, y(last.close) - 8, side, 17);
  g.fillStyle = "#000";
  g.fillText(price(last.close), right + 8, y(last.close) + 1);
}
