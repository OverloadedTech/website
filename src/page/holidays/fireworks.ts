import { GLYPHS } from "../../os/fight/font";
import { today } from "../today";
import { PIXEL, pixelCanvas } from "./pixels";

// one every now and then on both days, a countdown for the last ten seconds, and everything at
// once at midnight. a click sends one up to where you clicked

const COLORS = ["#facb3c", "#f2803a", "#ff5a5f", "#6fc3ff", "#7be08a", "#c792ff"];

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  left: number;
  color: string;
  /** part of a letter: stays where it is for this long, then falls like the rest */
  hold: number;
  tx: number;
  ty: number;
}

interface Rocket {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** height it goes off at */
  top: number;
  color: string;
  letter?: string;
  size?: number;
}

const pick = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)];
const rows = (letter: string) =>
  Array.from({ length: 7 }, (_, y) => parseInt(GLYPHS[letter].slice(y * 2, y * 2 + 2), 16));

/** how long until the next year starts, below zero in the first days of a new one */
export function untilNewYear() {
  const now = today();
  const year = now.getMonth() === 0 ? now.getFullYear() : now.getFullYear() + 1;
  return { year, ms: new Date(year, 0, 1).getTime() - now.getTime() };
}

const LIFT = 0.022;

export function startFireworks() {
  const rockets: Rocket[] = [];
  let sparks: Spark[] = [];
  let clock = 0;
  let next = 90;
  // steps since the show started, or null when there's none
  let show: number | null = untilNewYear().ms < 0 ? 0 : null;
  let long = false;
  let before = untilNewYear().ms;
  let empty = true;
  const size = { w: innerWidth / PIXEL, h: innerHeight / PIXEL };

  // fast enough to run out of speed exactly up there
  function launch(x: number, top: number, extra: Partial<Rocket> = {}) {
    const y = size.h + 2;
    const vy = -Math.sqrt(2 * LIFT * Math.max(10, y - top));
    const from = x + (extra.letter ? 0 : (Math.random() - 0.5) * 24);
    rockets.push({
      x: from,
      y,
      vx: (x - from) / (-vy / LIFT),
      vy,
      top,
      color: pick(COLORS),
      ...extra,
    });
  }

  function burst(r: Rocket) {
    const spark = (vx: number, vy: number, extra: Partial<Spark> = {}) =>
      sparks.push({
        x: r.x,
        y: r.y,
        vx,
        vy,
        left: 45 + Math.random() * 45,
        color: r.color,
        hold: 0,
        tx: 0,
        ty: 0,
        ...extra,
      });
    if (r.letter) {
      const s = r.size!;
      rows(r.letter).forEach((row, y) => {
        for (let x = 0; x < 5; x++)
          if (row & (16 >> x))
            for (let i = 0; i < s * s; i++) {
              // solid letters would hide the page
              if (Math.random() < 0.55) continue;
              spark(0, 0, {
                hold: 210 + Math.random() * 40,
                left: 330,
                tx: r.x + (x - 2.5) * s + (i % s),
                ty: r.y + (y - 3.5) * s + Math.floor(i / s),
              });
            }
      });
      return;
    }
    const kind = Math.random();
    const n = 70 + Math.random() * 60;
    const second = pick(COLORS);
    const big = 1.3 + Math.random() * 0.9;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      // a ring, a ball, or a ball inside a ring
      const v =
        big *
        (kind < 0.3 ? 0.9 : kind < 0.75 ? Math.sqrt(Math.random()) * 1.1 : i % 2 ? 1.1 : 0.55);
      spark(Math.cos(a) * v, Math.sin(a) * v, kind >= 0.75 && i % 2 ? { color: second } : {});
    }
  }

  const random = () =>
    launch(size.w * (0.08 + Math.random() * 0.84), size.h * (0.1 + Math.random() * 0.35));

  function party() {
    const t = show!++;
    if (t === (long ? 40 : 20)) {
      const digits = String(untilNewYear().year);
      const s = Math.max(2, Math.floor(Math.min(size.w / 28, size.h / 18)));
      [...digits].forEach((letter, i) =>
        launch(size.w / 2 + (i - (digits.length - 1) / 2) * 6 * s, size.h * 0.36, {
          letter,
          size: s,
        }),
      );
    }
    if (t % (long ? 11 : 26) === 0) random();
    if (long && t % 160 > 140 && t % 4 === 0) random();
    if (t > (long ? 1100 : 480)) show = null;
  }

  function step() {
    clock++;
    const { ms } = untilNewYear();
    if (before > 0 && ms <= 0 && before < 5000) {
      show = 0;
      long = true;
    }
    before = ms;

    if (show !== null) party();
    else if (ms > 11_000 || ms < 0) {
      if (--next < 0) {
        random();
        next = 260 + Math.random() * 520;
      }
    }

    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      r.vy += LIFT;
      r.x += r.vx;
      r.y += r.vy;
      if (r.vy < -0.05) continue;
      rockets.splice(i, 1);
      burst(r);
    }
    sparks = sparks.filter((s) => {
      if (s.hold > 0) {
        s.hold--;
        s.x += (s.tx - s.x) * 0.13;
        s.y += (s.ty - s.y) * 0.13;
        if (s.hold <= 0) {
          s.left = 40 + Math.random() * 40;
          s.vx = (Math.random() - 0.5) * 0.3;
          s.vy = 0;
        }
        return true;
      }
      s.vx *= 0.975;
      s.vy = s.vy * 0.975 + 0.012;
      s.x += s.vx;
      s.y += s.vy;
      return --s.left > 0;
    });
  }

  function draw(g: CanvasRenderingContext2D, w: number, h: number) {
    Object.assign(size, { w, h });
    const { ms } = untilNewYear();
    const counting = ms > 0 && ms <= 10_000;
    // in front of the page for the moments that matter, behind it the rest of the time
    pixels.canvas.classList.toggle(
      "front",
      counting || show !== null || sparks.some((s) => s.tx > 0),
    );

    // what's already there fades instead of disappearing, that's the trails
    if (rockets.length || sparks.length) {
      g.globalCompositeOperation = "destination-out";
      g.fillStyle = "rgb(0 0 0 / 0.17)";
      g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = "source-over";
      empty = false;
    } else if (!empty || counting) {
      g.clearRect(0, 0, w, h);
      empty = true;
    }

    for (const r of rockets) {
      g.fillStyle = r.color;
      g.fillRect(Math.round(r.x), Math.round(r.y), 1, 2);
    }
    for (const s of sparks) {
      // they flicker before they go out
      if (s.left < 26 && !s.hold && (clock + s.left) % 6 < 3) continue;
      if (s.hold && Math.random() < 0.12) continue;
      g.fillStyle = s.color;
      g.fillRect(Math.round(s.x), Math.round(s.y), 1, 1);
    }
    if (counting) {
      const n = String(Math.ceil(ms / 1000));
      const s = Math.floor(Math.min(w / 16, h / 12));
      g.clearRect(0, 0, w, h);
      g.globalAlpha = Math.min(1, (((ms - 1) % 1000) / 1000) * 1.8);
      g.fillStyle = COLORS[0];
      [...n].forEach((letter, i) =>
        rows(letter).forEach((row, y) => {
          for (let x = 0; x < 5; x++)
            if (row & (16 >> x))
              g.fillRect(
                Math.round(w / 2 + (i - n.length / 2) * 6 * s + x * s + s / 2),
                Math.round(h / 2 + (y - 3.5) * s),
                s,
                s,
              );
        }),
      );
      g.globalAlpha = 1;
      empty = false;
    }
  }

  const pixels = pixelCanvas("fireworks", step, draw);
  const onClick = (e: PointerEvent) => {
    if (rockets.length < 12) launch(e.clientX / PIXEL, e.clientY / PIXEL);
  };
  addEventListener("pointerdown", onClick);
  return () => {
    removeEventListener("pointerdown", onClick);
    pixels.stop();
  };
}
