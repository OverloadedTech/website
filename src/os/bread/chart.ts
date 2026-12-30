import { bollinger, ema, heikin, macd, rsi, sma, stochastic } from "./indicators";
import type { Candle, Interval } from "./market";

export const KINDS = ["candles", "heikin", "bars", "line", "mountain", "baseline"] as const;
export type Kind = (typeof KINDS)[number];

export const STUDIES = ["sma", "ema", "boll", "vol", "rsi", "macd", "stoch"] as const;
export type Study = (typeof STUDIES)[number];

// these don't go up and down with the price, so they get a strip of their own below it
const STRIPS = ["rsi", "macd", "stoch"] as const;

export interface Look {
  interval: Interval;
  kind: Kind;
  studies: Study[];
  price: (n: number) => string;
  /** where the mouse is, if it's over the chart */
  mouse: { x: number; y: number } | null;
}

const AMBER = "#ffa62b";
const UP = "#5fcf6b";
const DOWN = "#ff5b4d";
const GRID = "#2b2114";
const TEXT = "#a98a5c";
const BLUE = "#2e86ff";
const WHITE = "#e7e3da";

const STEP = 7;
const DATES = 18;
const LINE = 15;

type Part = [text: string, color: string];
/** the colour, and dashes for the slower one of two */
type Pen = [color: string, dash?: number[]];

// 1, 2 or 5 times a power of ten, whichever gives about this many lines
function nice(range: number, lines: number) {
  const rough = range / lines;
  const power = 10 ** Math.floor(Math.log10(rough));
  return ([1, 2, 5, 10].find((n) => n * power >= rough) ?? 10) * power;
}

const two = (n: number) => String(n).padStart(2, "0");
const month = (d: Date) => d.toLocaleString("en", { month: "short" });
const day = (d: Date) => `${d.getDate()} ${month(d)}`;
const time = (d: Date) => `${two(d.getHours())}:${two(d.getMinutes())}`;

const label = (at: number, interval: Interval) => {
  const d = new Date(at);
  if (interval >= 10080) return `${month(d)} ${d.getFullYear()}`;
  return interval >= 60 ? day(d) : time(d);
};
const moment = (at: number, interval: Interval) => {
  const d = new Date(at);
  return interval >= 1440 ? `${day(d)} ${d.getFullYear()}` : `${day(d)} ${time(d)}`;
};

const short = (n: number) =>
  Number.isFinite(n)
    ? n.toLocaleString("en-US", { notation: "compact", maximumSignificantDigits: 3 })
    : "-";

export function drawChart(canvas: HTMLCanvasElement, candles: Candle[], look: Look) {
  const { interval, kind, studies, price, mouse } = look;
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

  // everything is worked out over all the candles there are, and then only the end is shown
  const count = Math.floor((w - 70) / STEP);
  const seen = <T>(list: T[]) => list.slice(-count);
  const real = seen(candles);
  if (!real.length) return;
  const shown = kind === "heikin" ? seen(heikin(candles)) : real;
  const closes = candles.map((c) => c.close);
  const last = real[real.length - 1];
  const on = (s: Study) => studies.includes(s);

  const lines: { name: string; list: number[]; pen: Pen }[] = [];
  if (on("sma"))
    for (const [n, dash] of [[20], [50, [4, 3]]] as [number, number[]?][])
      lines.push({ name: `sma ${n}`, list: seen(sma(closes, n)), pen: [BLUE, dash] });
  if (on("ema"))
    for (const [n, dash] of [[9], [21, [4, 3]]] as [number, number[]?][])
      lines.push({ name: `ema ${n}`, list: seen(ema(closes, n)), pen: [WHITE, dash] });
  const bands = on("boll") ? bollinger(closes, 20) : null;
  const top = seen(bands?.top ?? []);
  const low = seen(bands?.low ?? []);

  const strips = STRIPS.filter(on);
  const floor = h - DATES;
  const tall = strips.length ? Math.min(84, (floor * 0.55) / strips.length) : 0;
  const bottom = floor - tall * strips.length;
  // room for what's written at the top, so it's never on top of a candle
  const head = 4 + LINE * (lines.length || bands ? 2 : 1);

  const flat = kind === "line" || kind === "mountain" || kind === "baseline";
  const all = [
    last.close,
    ...shown.flatMap((c) => (flat ? [c.close] : [c.high, c.low])),
    ...lines.flatMap((l) => l.list),
    ...top,
    ...low,
  ].filter(Number.isFinite);
  const highest = Math.max(...all);
  const lowest = Math.min(...all);
  const pad = (highest - lowest) * 0.06 || highest * 0.001;
  const max = highest + pad;
  const min = lowest - pad;
  const side = Math.ceil(Math.max(...[max, min].map((v) => g.measureText(price(v)).width))) + 14;
  const right = w - side;
  const x0 = Math.max(0, right - shown.length * STEP);
  const middle = (i: number) => x0 + i * STEP + 2.5;
  const at = (v: number) => ((max - v) / (max - min)) * (bottom - head) + head;
  const y = (v: number) => Math.round(at(v));

  const trace = (list: number[], where: (v: number) => number) => {
    let pen = false;
    list.forEach((v, i) => {
      if (Number.isFinite(v)) g[pen ? "lineTo" : "moveTo"](middle(i), where(v));
      pen = Number.isFinite(v);
    });
  };
  const line = (list: number[], where: (v: number) => number, [color, dash]: Pen, wide = 1.5) => {
    g.beginPath();
    trace(list, where);
    g.strokeStyle = color;
    g.lineWidth = wide;
    g.lineJoin = "round";
    g.setLineDash(dash ?? []);
    g.stroke();
    g.setLineDash([]);
  };
  const dots = (at: number, color: string, from = 0, to = right) => {
    g.fillStyle = color;
    for (let x = from; x < to; x += 6) g.fillRect(x, Math.round(at), 3, 1);
  };
  const tag = (text: string, at: number, color: string, ink: string) => {
    const mid = Math.max(9, Math.min(h - 9, Math.round(at)));
    g.fillStyle = color;
    g.fillRect(right, mid - 8, side, 17);
    g.fillStyle = ink;
    g.fillText(text, right + 8, mid + 1);
  };
  const inside = (x: number, y: number, w: number, h: number, paint: () => void) => {
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    paint();
    g.restore();
  };
  /** words next to each other, as many as fit. a pen in between is the line they're about */
  const write = (at: number, parts: (Part | Pen)[], from = 0) => {
    let x = from;
    for (const part of parts) {
      const pen = part[0][0] === "#";
      const wide = pen ? 12 : g.measureText(part[0]).width;
      if (x + wide > right) return;
      if (pen) {
        g.beginPath();
        g.moveTo(x, at);
        g.lineTo(x + wide, at);
        g.strokeStyle = part[0];
        g.lineWidth = 2;
        g.setLineDash((part[1] as number[]) ?? []);
        g.stroke();
        g.setLineDash([]);
      } else {
        g.fillStyle = part[1] as string;
        g.fillText(part[0], x, at);
      }
      x += wide + 6;
    }
  };

  const gap = nice(max - min, Math.max(2, (bottom - head) / 34));
  for (let v = Math.ceil(min / gap) * gap; v < max; v += gap) {
    g.fillStyle = GRID;
    g.fillRect(0, y(v), right, 1);
    if (Math.abs(y(v) - y(last.close)) < 14 || y(v) > bottom - 6) continue;
    g.fillStyle = TEXT;
    g.fillText(price(v), right + 8, y(v));
  }
  const every = Math.ceil(84 / STEP);
  g.textAlign = "center";
  shown.forEach((c, i) => {
    const x = Math.floor(middle(i));
    if ((shown.length - 1 - i) % every === Math.floor(every / 2) && x > 30) {
      g.fillStyle = GRID;
      g.fillRect(x, head, 1, floor - head);
      g.fillStyle = TEXT;
      g.fillText(label(c.begin, interval), x, h - 8);
    }
  });
  g.textAlign = "left";

  if (on("vol")) {
    const most = Math.max(...real.map((c) => c.volume)) || 1;
    g.globalAlpha = 0.4;
    real.forEach((c, i) => {
      const high = Math.round((c.volume / most) * (bottom - head) * 0.22);
      g.fillStyle = c.close >= c.open ? UP : DOWN;
      g.fillRect(x0 + i * STEP, bottom - high, 5, high);
    });
    g.globalAlpha = 1;
  }

  if (bands) {
    const first = top.findIndex(Number.isFinite);
    if (first >= 0) {
      g.beginPath();
      trace(top, at);
      for (let i = low.length - 1; i >= first; i--) g.lineTo(middle(i), at(low[i]));
      g.globalAlpha = 0.12;
      g.fillStyle = TEXT;
      g.fill();
      g.globalAlpha = 1;
    }
    line(top, at, [TEXT], 1);
    line(low, at, [TEXT], 1);
  }

  const path = shown.map((c) => c.close);
  /** the line, and what's between it and `ground` */
  const hill = (ground: number, color: string, fill: string | CanvasGradient) => {
    g.beginPath();
    trace(path, at);
    g.lineTo(middle(path.length - 1), ground);
    g.lineTo(middle(0), ground);
    g.fillStyle = fill;
    g.fill();
    line(path, at, [color], 2);
  };
  if (kind === "line") line(path, at, [AMBER], 2);
  else if (kind === "mountain") {
    const fade = g.createLinearGradient(0, y(highest), 0, bottom);
    fade.addColorStop(0, "#ffa62b80");
    fade.addColorStop(1, "#ffa62b08");
    hill(bottom, AMBER, fade);
  } else if (kind === "baseline") {
    // green over where it started, red under it
    const base = at(shown[0].open);
    inside(0, 0, right, base, () => hill(base, UP, UP + "33"));
    inside(0, base, right, bottom - base, () => hill(base, DOWN, DOWN + "33"));
    dots(base, TEXT);
  } else
    shown.forEach((c, i) => {
      const x = x0 + i * STEP;
      g.fillStyle = c.close >= c.open ? UP : DOWN;
      g.fillRect(x + 2, y(c.high), 1, Math.max(1, y(c.low) - y(c.high)));
      if (kind === "bars") {
        g.fillRect(x, y(c.open), 2, 1);
        g.fillRect(x + 3, y(c.close), 2, 1);
        return;
      }
      const a = y(Math.max(c.open, c.close));
      g.fillRect(x, a, 5, Math.max(1, y(Math.min(c.open, c.close)) - a));
    });
  for (const { list, pen } of lines) line(list, at, pen);

  // the price right now
  dots(y(last.close), AMBER);
  tag(price(last.close), y(last.close), AMBER, "#000");

  const over = mouse && mouse.x < right && mouse.x >= x0 && mouse.y < h;
  const here = over
    ? Math.min(shown.length - 1, Math.floor((mouse.x - x0) / STEP))
    : shown.length - 1;

  strips.forEach((strip, n) => {
    const from = bottom + n * tall;
    const [a, b] = [from + LINE + 3, from + tall - 5];
    g.fillStyle = "#3a2c17";
    g.fillRect(0, Math.round(from), w, 1);
    const title = Math.round(from) + 10;

    if (strip === "macd") {
      const m = macd(closes, 12, 26, 9);
      const [fast, signal] = [seen(m.line), seen(m.signal)];
      const rest = fast.map((v, i) => v - signal[i]);
      const most = Math.max(...[...fast, ...signal, ...rest].filter(Number.isFinite).map(Math.abs));
      const where = (v: number) => (a + b) / 2 - ((v / (most || 1)) * (b - a)) / 2;
      const zero = Math.round(where(0));
      g.fillStyle = GRID;
      g.fillRect(0, zero, right, 1);
      g.fillStyle = TEXT;
      g.fillText("0", right + 8, zero);
      g.globalAlpha = 0.6;
      rest.forEach((v, i) => {
        if (!Number.isFinite(v)) return;
        g.fillStyle = v >= 0 ? UP : DOWN;
        const to = Math.round(where(v));
        g.fillRect(x0 + i * STEP, Math.min(zero, to), 5, Math.max(1, Math.abs(to - zero)));
      });
      g.globalAlpha = 1;
      line(fast, where, [BLUE]);
      line(signal, where, [WHITE]);
      write(title, [
        ["macd 12 26 9", TEXT],
        [BLUE],
        [short(fast[here]), "#fff"],
        [WHITE],
        [short(signal[here]), "#fff"],
      ]);
      return;
    }

    // the other two go from 0 to 100, and the dots are where people start saying it's too much.
    // rsi is almost never near the ends, so those are only there when it needs them
    const strength = seen(rsi(closes, 14));
    const known = strip === "rsi" ? [20, 80, ...strength.filter(Number.isFinite)] : [0, 100];
    const [least, most] = [Math.min(...known), Math.max(...known)];
    const where = (v: number) => b - ((v - least) / (most - least)) * (b - a);
    const edge = strip === "rsi" ? 30 : 20;
    for (const v of [edge, 100 - edge]) {
      dots(where(v), TEXT);
      g.fillStyle = TEXT;
      g.fillText(String(v), right + 8, Math.round(where(v)));
    }
    if (strip === "rsi") {
      line(strength, where, [BLUE]);
      write(title, [["rsi 14", TEXT], [BLUE], [short(strength[here]), "#fff"]]);
    } else {
      const s = stochastic(candles, 14, 3);
      const [k, d] = [seen(s.k), seen(s.d)];
      line(k, where, [BLUE]);
      line(d, where, [WHITE]);
      write(title, [
        ["stoch 14 3 3", TEXT],
        [BLUE],
        [short(k[here]), "#fff"],
        [WHITE],
        [short(d[here]), "#fff"],
      ]);
    }
  });

  if (over) {
    g.fillStyle = TEXT;
    const x = Math.floor(middle(here));
    for (let y = head; y < floor; y += 6) g.fillRect(x, y, 1, 3);
    if (mouse.y > head && mouse.y < bottom) {
      dots(mouse.y, TEXT);
      tag(price(max - ((mouse.y - head) / (bottom - head)) * (max - min)), mouse.y, TEXT, "#000");
    }
    const text = moment(shown[here].begin, interval);
    const wide = g.measureText(text).width + 12;
    const left = Math.max(0, Math.min(right - wide, x - wide / 2));
    g.fillStyle = TEXT;
    g.fillRect(left, floor + 1, wide, DATES - 1);
    g.fillStyle = "#000";
    g.fillText(text, left + 6, h - 8);
  }

  const c = shown[here];
  const words = (list: [string, string][]) =>
    list.flatMap(([name, value]): Part[] => [
      [name, TEXT],
      [value, "#fff"],
    ]);
  write(10, [
    [moment(c.begin, interval), TEXT],
    ...words([
      ["open", price(c.open)],
      ["high", price(c.high)],
      ["low", price(c.low)],
      ["close", price(c.close)],
      ["vol", short(c.volume)],
    ]),
  ]);
  write(10 + LINE, [
    ...lines.flatMap((l) => [l.pen, ...words([[l.name, price(l.list[here])]])]),
    ...(bands ? words([["boll 20 2", `${price(low[here])} ${price(top[here])}`]]) : []),
  ]);
}
