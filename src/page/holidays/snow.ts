import { get } from "../../os/state";
import { PIXEL, calm, pixelCanvas } from "./pixels";

// snow that lands on things: the line under the menu, the current tab, windows, the ground. it
// piles up, slides off the edges, and the mouse sweeps it away. everything in here is in big pixels

interface Flake {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** how fast it falls when nobody bothers it */
  weight: number;
  /** too far away to land on anything */
  far: boolean;
  sway: number;
}

interface Pile {
  heights: Uint8Array;
  most: number;
  x: number;
  y: number;
  /** which window it's on, 0 is the page */
  z: number;
  gone: boolean;
}

interface Edge {
  key: Element;
  left: number;
  right: number;
  y: number;
  most: number;
  z: number;
}

function* edges(): Generator<Edge> {
  const desktop = document.querySelector(".desktop");
  const bar = desktop && document.querySelector(".taskbar");
  const ground = bar?.getBoundingClientRect().top ?? innerHeight;
  yield { key: document.body, left: 0, right: innerWidth, y: ground, most: 9, z: 0 };

  if (!desktop) {
    const line = document.querySelector("header.top");
    if (line) {
      const r = line.getBoundingClientRect();
      yield { key: line, left: r.left, right: r.right, y: r.bottom - 3, most: 3, z: 0 };
    }
    for (const el of document.querySelectorAll("header.top [aria-current], #site pre")) {
      const r = el.getBoundingClientRect();
      yield { key: el, left: r.left, right: r.right, y: r.top, most: 3, z: 0 };
    }
  }

  for (const win of document.querySelectorAll<HTMLElement>(".win:not(.max):not([hidden])")) {
    const z = Number(win.style.zIndex);
    const title = win.querySelector(".bar")!;
    const body = win.querySelector(".body")!;
    const t = title.getBoundingClientRect();
    const b = body.getBoundingClientRect();
    yield { key: title, left: t.left, right: t.right, y: t.top, most: 4, z };
    // the part the title doesn't stand on
    yield { key: body, left: t.right, right: b.right, y: b.top, most: 4, z };
  }
}

export function startSnow() {
  const still = calm();
  const piles = new Map<Element, Pile>();
  let flakes: Flake[] = [];
  let covers: { z: number; r: DOMRect }[] = [];
  let colors = ["#fff", "#ccc"];
  let clock = 0;
  let w = 0;
  let h = 0;

  const mouse = { x: -99, y: -99, vx: 0, vy: 0 };
  const onMove = (e: PointerEvent) => {
    const x = e.clientX / PIXEL;
    const y = e.clientY / PIXEL;
    if (mouse.x > -99) {
      mouse.vx += x - mouse.x;
      mouse.vy += y - mouse.y;
    }
    mouse.x = x;
    mouse.y = y;
  };

  const falling = (y: number): Flake => {
    const far = Math.random() < 0.4;
    return {
      x: Math.random() * (w + 40) - 20,
      y,
      vx: 0,
      vy: 0,
      weight: far ? 0.12 + Math.random() * 0.12 : 0.22 + Math.random() * 0.3,
      far,
      sway: Math.random() * 7,
    };
  };
  const kick = (x: number, y: number, vx: number, vy: number) => {
    if (flakes.length < 900)
      flakes.push({ x, y, vx, vy, weight: 0.5, far: false, sway: Math.random() * 7 });
  };

  // is there a window in front of this spot
  const hidden = (x: number, y: number, z: number) =>
    covers.some((c) => c.z > z && x >= c.r.left && x < c.r.right && y >= c.r.top && y < c.r.bottom);

  function look() {
    covers = [...document.querySelectorAll<HTMLElement>(".win:not([hidden])")].flatMap((win) =>
      [win.querySelector(".bar")!, win.querySelector(".body")!].map((el) => ({
        z: Number(win.style.zIndex),
        r: el.getBoundingClientRect(),
      })),
    );
    for (const p of piles.values()) p.gone = true;
    for (const e of edges()) {
      const size = Math.max(0, Math.round((e.right - e.left) / PIXEL));
      const x = e.left / PIXEL;
      const y = e.y / PIXEL;
      let p = piles.get(e.key);
      if (!p || p.heights.length !== size) {
        // it's been snowing for a while already
        const old = p?.heights;
        const heights = Uint8Array.from({ length: size }, (_, i) => old?.[i] ?? 0);
        p = { heights, most: e.most, x, y, z: e.z, gone: false };
        if (!old)
          for (let i = 0; i < size * (e.most / (still ? 2 : 3.4)); i++)
            land(p, Math.random() * size);
        piles.set(e.key, p);
      }
      // it falls off when a window gets dragged around
      const moved = Math.abs(x - p.x) + Math.abs(y - p.y);
      if (moved > 2.5 && e.z)
        p.heights.forEach((tall, i) => {
          if (!tall || Math.random() > 0.05 + moved * 0.012) return;
          p.heights[i]--;
          kick(x + i, y - tall, (p.x - x) * 0.12 + Math.random() - 0.5, -Math.random() * 0.6);
        });
      Object.assign(p, { x, y, z: e.z, gone: false });
    }
    for (const [key, p] of piles) if (p.gone && !key.isConnected) piles.delete(key);
  }

  function land(p: Pile, at: number) {
    const { heights } = p;
    let i = Math.max(0, Math.min(heights.length - 1, Math.floor(at)));
    // roll down until it's not steep anymore
    for (let n = 0; n < 12; n++) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const lower = [side, -side].find((s) => (heights[i + s] ?? 0) < heights[i]);
      if (!lower) break;
      i += lower;
      if (i < 0 || i >= heights.length) return;
    }
    if (heights[i] < p.most) heights[i]++;
  }

  function step() {
    clock++;
    const speed = Math.hypot(mouse.vx, mouse.vy);
    const wind = Math.sin(clock / 410) * 0.12 + Math.sin(clock / 1130) * 0.1;

    if (speed > 0.25)
      for (const p of piles.values()) {
        if (p.gone) continue;
        const from = Math.max(0, Math.floor(mouse.x - p.x - 7));
        const to = Math.min(p.heights.length, Math.ceil(mouse.x - p.x + 7));
        for (let i = from; i < to; i++) {
          const tall = p.heights[i];
          const dx = p.x + i - mouse.x;
          const dy = p.y - tall / 2 - mouse.y;
          if (!tall || dx * dx + dy * dy > 49 || Math.random() > 0.55) continue;
          if (hidden(mouse.x * PIXEL, mouse.y * PIXEL, p.z)) continue;
          p.heights[i]--;
          kick(
            p.x + i,
            p.y - tall,
            Math.max(-2.4, Math.min(2.4, mouse.vx * 0.3)) + (Math.random() - 0.5) * 0.9,
            -0.3 - Math.random() * 0.9 + Math.max(-1, Math.min(0.4, mouse.vy * 0.2)),
          );
        }
      }

    flakes = flakes.filter((f) => {
      f.vx += (wind + Math.sin(clock / 60 + f.sway) * 0.1 - f.vx) * 0.03;
      f.vy += f.vy < f.weight ? Math.min(0.05, f.weight - f.vy) : (f.weight - f.vy) * 0.05;
      const dx = f.x - mouse.x;
      const dy = f.y - mouse.y;
      const near = dx * dx + dy * dy;
      if (!f.far && near < 120 && speed > 0.1) {
        const push = Math.min(0.5, speed * 0.06) / (Math.sqrt(near) + 1);
        f.vx += dx * push * 0.4 + mouse.vx * 0.03;
        f.vy += dy * push * 0.4;
      }
      const before = f.y;
      f.x += f.vx;
      f.y += f.vy;
      if (f.y > h + 2) return false;
      if (f.far || f.vy <= 0) return true;
      for (const p of piles.values()) {
        const i = Math.floor(f.x - p.x);
        if (p.gone || i < 0 || i >= p.heights.length) continue;
        const top = p.y - p.heights[i];
        if (before > top + 0.5 || f.y < top) continue;
        if (hidden(f.x * PIXEL, p.y * PIXEL - 1, p.z)) continue;
        land(p, i);
        return false;
      }
      return true;
    });
    mouse.vx *= 0.6;
    mouse.vy *= 0.6;

    const enough = Math.min(320, (w * h) / 480);
    if (!still && flakes.length < enough) flakes.push(falling(-2));
  }

  function draw(g: CanvasRenderingContext2D, width: number, height: number) {
    g.clearRect(0, 0, width, height);
    // the fight and the others cover everything anyway
    if (get().overlay && get().overlay !== "mobile" && get().overlay !== "singularity") return;
    if (width !== w || height !== h) {
      w = width;
      h = height;
      if (!still)
        flakes = Array.from({ length: Math.min(320, (w * h) / 480) }, () =>
          falling(Math.random() * h),
        );
    }
    if (clock % 30 < 2) {
      const look = getComputedStyle(document.documentElement);
      colors = ["--snow", "--snow-shade"].map((name) => look.getPropertyValue(name).trim());
    }
    look();

    const [white, shade] = colors;
    for (const p of piles.values()) {
      if (p.gone) continue;
      const x0 = Math.round(p.x);
      const y0 = Math.ceil(p.y);
      if (y0 < 0 || y0 - p.most > h) continue;
      p.heights.forEach((tall, i) => {
        if (!tall || hidden((x0 + i) * PIXEL + 1, p.y * PIXEL - 1, p.z)) return;
        g.fillStyle = white;
        g.fillRect(x0 + i, y0 - tall, 1, tall);
        if (tall < 2) return;
        g.fillStyle = shade;
        g.fillRect(x0 + i, y0 - 1, 1, 1);
      });
    }
    for (const f of flakes) {
      g.fillStyle = f.far ? shade : white;
      g.fillRect(Math.round(f.x), Math.round(f.y), 1, 1);
    }
  }

  const pixels = pixelCanvas("snow", step, draw);
  if (!still) addEventListener("pointermove", onMove, { passive: true });
  return () => {
    removeEventListener("pointermove", onMove);
    pixels.stop();
  };
}

// every duck is the same drawing, so one hat is enough
export function startHats() {
  const hat = document.createElementNS("http://www.w3.org/2000/svg", "g");
  hat.innerHTML =
    '<path fill="#d3322f" d="M6-2h3v1H6zM5-1h6v1H5zM4 0h6v1H4z"/><path fill="#fff" d="M11-1h2v2h-2zM3 1h7v1H3z"/>';
  document.getElementById("duck")!.append(hat);
  document.documentElement.classList.add("hats");
  return () => {
    hat.remove();
    document.documentElement.classList.remove("hats");
  };
}
