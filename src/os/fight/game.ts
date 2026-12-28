import { GLYPHS } from "./font";
import { ANGRY, BREAD, CONE, DUCK, EVIL } from "./sprites";
import { BEAT, type Techno } from "./techno";

// the server room, the duck and everything flying between you and her. drawn pixel by pixel at
// about 170 rows, you stand at z 0 and look at the fire in the back wall at z BACK

const SIDE = 2;
const FLOOR = 0.62;
const TOP = 0.95;
const BACK = 6;

export const WEAPONS = [
  { cmd: "kill -9 1", damage: 7, wait: 0.2, log: "sending SIGKILL to PID 1" },
  { cmd: "systemctl stop", damage: 18, wait: 0.55, log: "requesting unit stop via dbus" },
  { cmd: "rm -rf /duck", damage: 26, wait: 0.8, log: "unlinking duck.service" },
  { cmd: "unplug the rack", damage: 45, wait: 6, log: "cutting power to rack A3" },
];

const TAUNTS = [
  "duck.service: respawned as PID 1 (again)",
  "duck.service: start request repeated too quickly, ignoring",
  "duck.service: quacked at the scheduler, priority raised",
  "duck.service: still running",
];

const INTRO = ["systemctl", "stop", "duck", "no"];

export interface Hud {
  health: number;
  duck: number;
  phase: number;
  weapon: number;
  deaths: number;
  stops: number;
  hurt: boolean;
  log: { id: number; text: string }[];
}

type RGB = [number, number, number];
const rgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB;
const pack = ([r, g, b]: RGB) => (255 << 24) | (b << 16) | (g << 8) | r;
const flat = (hex: string) => pack(rgb(hex));

const LIGHTS = 32;
// a colour in 32 steps from almost black to itself, which is all the light there is
const ramp = (hex: string, dark = "#0a0304") => {
  const a = rgb(dark);
  const b = rgb(hex);
  return Uint32Array.from({ length: LIGHTS }, (_, i) =>
    pack(a.map((v, k) => Math.round(v + ((b[k] - v) * i) / (LIGHTS - 1))) as RGB),
  );
};

const STEEL = ramp("#8d9296");
const STEEL_DARK = ramp("#4d5256");
const TILE_A = ramp("#7d6a58");
const TILE_B = ramp("#675444");
const GROUT = ramp("#2c211b");
const CEILING = ramp("#5b4a44");
const TUBE = ramp("#ffe9c0", "#2a1410");
const RING = ramp("#ffb14a");
const ORANGE = ramp("#ff7a1a", "#1c0802");
const STRIPE = ramp("#f6f1e6", "#1a1512");
// bottom to top, like every level meter ever
const METER = ["#4fd04a", "#4fd04a", "#8fd83a", "#facb3c", "#f2803a", "#ff3b22"].map((c) =>
  ramp(c),
);

// prettier-ignore
const HEAT = [
  "#0d0403", "#2b0a05", "#4f1407", "#77210a", "#9f320c", "#c4480e",
  "#df6312", "#f2803a", "#f7a035", "#facb3c", "#fde58a", "#fff6d8",
].map(flat);

const WHITE = flat("#ffffff");
const YELLOW = "#facb3c";
const BEAK = "#f2803a";
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(
  (v) => (v / 16 - 0.5) / 1.4,
);

const INK: Record<string, string> = {
  y: YELLOW,
  o: BEAK,
  k: "#140506",
  w: "#ffffff",
  d: "#d9560a",
  h: "#ffb02e",
  b: "#f3d49b",
  c: "#8a4b1c",
  e: "#d9a45f",
};
interface Sprite {
  w: number;
  h: number;
  px: (Uint32Array | null)[];
}
const sprite = (rows: string[], ink: Record<string, string> = {}): Sprite => ({
  w: rows[0].length,
  h: rows.length,
  px: [...rows.join("")].map((c) => (c === "." ? null : inked({ ...INK, ...ink }[c]!))),
});
const inks = new Map<string, Uint32Array>();
function inked(hex: string) {
  if (!inks.has(hex)) inks.set(hex, ramp(hex, "#1c0a06"));
  return inks.get(hex)!;
}

const DUCKS = [sprite(DUCK), sprite(ANGRY), sprite(EVIL, { y: "#ff4a2a", o: "#ffb02e" })];
// in the cone, o is the plastic and not a beak
const CONES = sprite(CONE, { o: "#ff7a1a" });
const TOAST = sprite(BREAD, { d: "#c98a45" });

interface Bit {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  age: number;
  size: number;
  colour: number | null; // null burns through HEAT
}
interface Flying {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  spin: number;
}

const FW = 96;
const FH = 44;

export function startFight(
  canvas: HTMLCanvasElement,
  stage: HTMLElement,
  techno: Techno,
  still: boolean,
  onHud: (hud: Hud) => void,
  onFed: () => void,
) {
  const g = canvas.getContext("2d")!;
  let W = 0;
  let H = 0;
  let PX = 4;
  let f = 0;
  let horizon = 0;
  let image: ImageData;
  let px: Uint32Array;

  const fit = () => {
    const box = stage.getBoundingClientRect();
    PX = Math.max(2, Math.round(box.height / 170));
    W = canvas.width = Math.ceil(box.width / PX);
    H = canvas.height = Math.ceil(box.height / PX);
    canvas.style.width = `${W * PX}px`;
    canvas.style.height = `${H * PX}px`;
    f = H * 0.92;
    horizon = Math.round(H * 0.45);
    image = g.createImageData(W, H);
    px = new Uint32Array(image.data.buffer);
  };
  fit();

  const heat = new Float32Array(FW * FH);
  const burn = (kick: number) => {
    heat.fill(HEAT.length - 1, FW * (FH - 1));
    const cooling = ((HEAT.length - 1) * (3.1 - kick * 1.7)) / FH;
    for (let y = 0; y < FH - 1; y++)
      for (let x = 0; x < FW; x++) {
        const from = (x + Math.floor(Math.random() * 3) - 1 + FW) % FW;
        heat[y * FW + x] = Math.max(0, heat[(y + 1) * FW + from] - Math.random() * cooling);
      }
  };
  for (let i = 0; i < FH; i++) burn(0.3);

  // 12 bands, remembered for a while so the racks further away can show them earlier
  const BANDS = 12;
  const past = Array.from({ length: 40 }, () => new Float32Array(BANDS));

  const duck = { x: 0, z: 4.5, tx: 0, tz: 4, hp: 100, phase: 0, flash: 0, rest: 0, dir: 1, big: 0 };
  const me = { x: 0, vx: 0, hp: 100, deaths: 0 };
  const aim = { x: 0, y: 0, auto: true };
  const keys = { left: false, right: false };
  let cones: Flying[] = [];
  let bits: Bit[] = [];
  // cones on their way to her. they're only for show, the hit counts right away
  let shots: { from: number; t: number; x: number; y: number; size: number }[] = [];
  let rockets: { from: number; t: number; x: number; y: number }[] = [];
  let bread: { t: number } | null = null;
  let weapon = 0;
  // when each of them can be used again
  const ready = [0, 0, 0, 0];
  let wanted = 0;
  let told = -1;
  let flashed = 0;
  let recoil = 0;
  let muzzleX = 0;
  let muzzle = 0;
  let shake = 0;
  let red = 0;
  let dark = 0;
  let arcs = 0;
  let stops = 0;
  let trigger = false;
  let lastBeat = -1;
  let time = 0;
  let logId = 0;
  let log: Hud["log"] = [];
  let old = "";

  const say = (text: string) => {
    log = [...log, { id: ++logId, text }].slice(-4);
    const id = logId;
    setTimeout(() => (log = log.filter((l) => l.id !== id)), 5000);
  };
  const hud = () => {
    const next: Hud = {
      health: Math.max(0, Math.ceil(me.hp)),
      duck: Math.max(1, Math.ceil(duck.hp)),
      phase: duck.phase,
      weapon,
      deaths: me.deaths,
      stops,
      hurt: duck.flash > 0,
      log,
    };
    const key = JSON.stringify(next);
    if (key !== old) onHud(next);
    old = key;
  };

  // where something in the room ends up on the screen
  const sx = (x: number, z: number) => W / 2 + ((x - me.x) / z) * f;
  const sy = (y: number, z: number) => horizon - (y / z) * f;

  const boom = (x: number, y: number, z: number, n: number, power: number, colour?: string) => {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const p = power * (0.3 + Math.random());
      bits.push({
        x,
        y,
        z,
        vx: Math.cos(a) * p,
        vy: Math.sin(a) * p + power * 0.4,
        vz: (Math.random() - 0.5) * p,
        life: 0.35 + Math.random() * 0.5,
        age: 0,
        size: colour ? 0.035 : 0.05 + Math.random() * 0.08,
        colour: colour ? flat(colour) : null,
      });
    }
  };

  const scale = () => 1.15 + duck.big * 0.35;
  const hop = () => (still ? 0 : Math.abs(Math.sin(techno.beat() * Math.PI)) * 0.16);
  const heart = () => -FLOOR + hop() + scale() * 0.5;

  const hurt = (damage: number, x: number, y: number) => {
    if (duck.rest > 0 || bread) return;
    duck.hp -= damage;
    // never more than 3 a second, flashing can give people seizures
    if (time - flashed > 0.36) {
      flashed = time;
      duck.flash = 0.09;
    }
    shake = Math.max(shake, 1.5 + damage / 8);
    boom(x, y, duck.z - 0.1, 4 + damage / 3, 1.3, duck.phase === 2 ? "#ff4a2a" : YELLOW);
    boom(x, y, duck.z - 0.1, 3 + damage / 4, 1);
    if (duck.hp > 1) return;

    // that's as dead as she gets
    stops++;
    duck.hp = 1;
    duck.rest = 1.6;
    duck.phase = Math.min(2, duck.phase + 1);
    say(TAUNTS[(stops - 1) % TAUNTS.length]);
    techno.quack(duck.phase === 2);
    techno.cut(2);
    techno.intensity = 2 + stops;
    shake = 9;
    cones = [];
    boom(duck.x, heart(), duck.z, 90, 3);
    boom(duck.x, heart(), duck.z, 40, 2.4, YELLOW);
  };

  // what's under the crosshair: a cone if there is one, otherwise maybe her
  const target = () => {
    const tx = aim.auto ? sx(duck.x, duck.z) : aim.x;
    const ty = aim.auto ? sy(heart(), duck.z) : aim.y;
    const cone = [...cones]
      .sort((a, b) => a.z - b.z)
      .find((c) => {
        const r = Math.max(7, (0.33 / c.z) * f);
        const cx = sx(c.x, c.z);
        const cy = sy(c.y, c.z);
        // without a mouse, shoot whatever is about to hit you
        return aim.auto ? c.z < 2.2 : Math.abs(cx - tx) < r && Math.abs(cy - ty) < r;
      });
    if (cone) return { cone, x: sx(cone.x, cone.z), y: sy(cone.y, cone.z), hit: false };
    const half = ((scale() * 0.5) / duck.z) * f;
    const hit =
      Math.abs(tx - sx(duck.x, duck.z)) < half && Math.abs(ty - sy(heart(), duck.z)) < half;
    return { cone: undefined, x: tx, y: ty, hit };
  };

  const at = (x: number, y: number, z: number) => ({
    x: me.x + ((x - W / 2) / f) * z,
    y: Math.max(-FLOOR, ((horizon - y) / f) * z),
  });

  function fire() {
    if (bread || time < ready[weapon] || techno.beat() < INTRO.length) return;
    const w = WEAPONS[weapon];
    ready[weapon] = time + w.wait;
    wanted = 0;
    recoil = 1;
    muzzle = 0.07;
    if (told !== weapon) say(`$ ${w.cmd}: ${w.log}`);
    told = weapon;
    techno.shot(weapon);
    const t = target();
    if (t.cone) {
      boom(t.cone.x, t.cone.y, t.cone.z, 16, 1.6, "#ff7a1a");
      boom(t.cone.x, t.cone.y, t.cone.z, 14, 1.4);
      cones = cones.filter((c) => c !== t.cone);
      if (weapon !== 3) return;
    }
    if (weapon === 1) {
      rockets.push({ from: muzzleX, t: 0, x: t.x, y: t.y });
      return;
    }
    if (weapon === 3) {
      // lights out, and everything comes back at once
      dark = 4 * BEAT;
      arcs = 0.5;
      techno.cut(4);
      shake = 7;
      hurt(w.damage, duck.x, heart());
      cones = [];
      return;
    }
    const n = weapon === 2 ? 9 : 1;
    for (let i = 0; i < n; i++) {
      const spread = weapon === 2 ? 26 : 4;
      const x = t.x + (Math.random() - 0.5) * spread;
      const y = t.y + (Math.random() - 0.5) * spread;
      const z = t.hit ? duck.z - 0.1 : 6;
      const p = at(x, y, z);
      shots.push({ from: muzzleX, t: 0, x, y, size: weapon === 2 ? 0.6 : 1 });
      if (t.hit) hurt(w.damage / n, p.x, p.y);
      else boom(p.x, p.y, z, 5, 0.8);
    }
  }

  function onBeat(n: number) {
    if (n < INTRO.length) {
      shake = Math.max(shake, 5);
      return;
    }
    if (n === INTRO.length) {
      techno.quack(false);
      say("duck.service: active (running) since boot");
      shake = 9;
    }
    if (!still) shake = Math.max(shake, 1.2 + duck.phase * 0.9);
    if (bread || duck.rest > 0) return;

    if (n % 2 === 0) {
      const room = Math.min(SIDE - 0.7, (W / 2 / f) * duck.z * 0.8);
      duck.tx = (Math.random() * 2 - 1) * room;
      duck.tz = 3.2 + Math.random() * 2.4 - duck.phase * 0.3;
    }
    if (n > 8 && n % [6, 4, 2][duck.phase] === 0) {
      const flight = 3 * BEAT;
      const from = duck.z - 0.2;
      cones.push({
        x: duck.x,
        y: heart(),
        z: from,
        // aimed at where you are now, so move
        vx: (me.x + (Math.random() - 0.5) * 0.3 - duck.x) / flight,
        vz: -(from - 0.3) / flight,
        spin: Math.random() * 4,
      });
      if (n % 8 === 0) techno.quack(duck.phase === 2);
    }
  }

  function update(dt: number) {
    time += dt;
    const beat = techno.beat();
    if (Math.floor(beat) !== lastBeat && beat >= 0) onBeat((lastBeat = Math.floor(beat)));

    const push = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    me.vx += (push * 3.4 - me.vx) * Math.min(1, dt * 12);
    me.x = Math.max(-1.25, Math.min(1.25, me.x + me.vx * dt));

    const speed = 1.6 + duck.phase * 0.8;
    const dx = duck.tx - duck.x;
    if (Math.abs(dx) > 0.05) duck.dir = dx > 0 ? -1 : 1;
    duck.x += dx * Math.min(1, dt * speed);
    duck.z += (duck.tz - duck.z) * Math.min(1, dt * speed);
    duck.big += (duck.phase - duck.big) * Math.min(1, dt * 4);
    duck.flash -= dt;
    if (duck.rest > 0) {
      duck.rest -= dt;
      duck.hp = Math.min(100, 1 + (1 - Math.max(0, duck.rest) / 1.6) * 99);
    } else duck.hp = Math.min(100, duck.hp + dt * 5);

    // a short press still counts if it came a moment too early
    if (trigger || time < wanted) fire();
    recoil = Math.max(0, recoil - dt * 7);
    muzzle -= dt;
    red = Math.max(0, red - dt * 2.2);
    dark -= dt;
    arcs -= dt;
    shake = Math.max(0, shake - dt * 22);

    for (const r of rockets) {
      r.t += dt / 0.28;
      if (r.t < 1) continue;
      const half = ((scale() * 0.6) / duck.z) * f;
      const hit =
        Math.abs(r.x - sx(duck.x, duck.z)) < half && Math.abs(r.y - sy(heart(), duck.z)) < half;
      const p = at(r.x, r.y, duck.z);
      boom(p.x, p.y, duck.z - 0.1, 34, 2);
      shake = Math.max(shake, 5);
      if (hit) hurt(WEAPONS[1].damage, p.x, p.y);
    }
    rockets = rockets.filter((r) => r.t < 1);
    for (const s of shots) s.t += dt / 0.15;
    shots = shots.filter((s) => s.t < 1);

    for (const c of cones) {
      c.x += c.vx * dt;
      c.z += c.vz * dt;
      c.y += (-0.05 - c.y) * dt * 0.8;
      c.spin += dt * 9;
      if (c.z > 0.35) continue;
      if (Math.abs(c.x - me.x) < 0.42) {
        me.hp -= 14;
        red = 1;
        shake = 8;
        techno.thud();
        if (me.hp <= 0) {
          me.hp = 100;
          me.deaths++;
          say("guest.service: died, restarting");
        } else say("cone. -14");
      }
    }
    cones = cones.filter((c) => c.z > 0.35);

    for (const b of bits) {
      b.age += dt;
      b.vy -= dt * (b.colour === null ? 1.5 : 4);
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z = Math.max(0.4, b.z + b.vz * dt);
      if (b.y < -FLOOR) {
        b.y = -FLOOR;
        b.vy *= -0.4;
      }
    }
    bits = bits.filter((b) => b.age < b.life);

    if (bread) {
      bread.t += dt / 1.1;
      if (bread.t >= 1.35) {
        over = true;
        onFed();
      }
    }
  }

  const rect = (x: number, y: number, w: number, h: number, colour: number) => {
    x = Math.round(x);
    y = Math.round(y);
    const x1 = Math.min(W, x + Math.round(w));
    const y1 = Math.min(H, y + Math.round(h));
    for (let yy = Math.max(0, y); yy < y1; yy++)
      px.fill(colour, yy * W + Math.max(0, x), yy * W + Math.max(0, x1));
  };

  const stamp = (
    s: Sprite,
    cx: number,
    bottom: number,
    w: number,
    h: number,
    light: number,
    flip = false,
    white = false,
  ) => {
    const x0 = Math.round(cx - w / 2);
    const y0 = Math.round(bottom - h);
    const l = Math.max(0, Math.min(LIGHTS - 1, Math.round(light * (LIGHTS - 1))));
    for (let y = Math.max(0, y0); y < Math.min(H, y0 + h); y++) {
      const v = Math.floor(((y - y0) / h) * s.h) * s.w;
      for (let x = Math.max(0, x0); x < Math.min(W, x0 + w); x++) {
        let u = Math.floor(((x - x0) / w) * s.w);
        if (flip) u = s.w - 1 - u;
        const ink = s.px[v + u];
        if (ink) px[y * W + x] = white ? WHITE : ink[l];
      }
    }
  };

  const write = (text: string, x: number, y: number, size: number, colour: number) => {
    [...text.toUpperCase()].forEach((c, i) => {
      const glyph = GLYPHS[c];
      for (let r = 0; glyph && r < 7; r++) {
        const row = parseInt(glyph.slice(r * 2, r * 2 + 2), 16);
        for (let b = 0; b < 5; b++)
          if (row & (16 >> b)) rect(x + (i * 6 + b) * size, y + r * size, size, size, colour);
      }
    });
  };

  function room(kick: number) {
    const lit = dark > 0 ? 0.12 : 1;
    const ringAt = (techno.beat() % 1) * BEAT * 13;
    const ringing = kick > 0.02 && dark <= 0;
    for (let x = 0; x < W; x++) {
      const dx = (x + 0.5 - W / 2) / f;
      const wall = dx > 0 ? (SIDE - me.x) / dx : (SIDE + me.x) / -dx;
      const z = Math.min(wall, BACK);
      const yTop = horizon - (TOP / z) * f;
      const yBottom = horizon + (FLOOR / z) * f;
      const back = wall > BACK;

      // things that are the same for the whole column of a rack
      const inRack = (z % 1) * 1;
      const band = Math.floor(inRack * 14) - 1;
      const seen = past[Math.min(past.length - 1, Math.floor((BACK - z) * 2.2))];
      const level = band >= 0 && band < BANDS ? seen[band] : -1;
      const frame = level < 0;
      const gap = (inRack * 14) % 1 > 0.78;
      const wallLight = (1.2 - z * 0.1 + kick * 0.2) * lit;
      const wx = me.x + dx * z;

      for (let y = 0; y < H; y++) {
        const i = y * W + x;
        const dither = BAYER[(y & 3) * 4 + (x & 3)];
        if (y >= yTop && y < yBottom) {
          const h = (yBottom - y) / (yBottom - yTop);
          if (back) {
            const u = Math.floor(((wx + SIDE) / (SIDE * 2)) * FW);
            const v = Math.floor((1 - h) * FH);
            px[i] =
              HEAT[Math.round(heat[Math.min(FH - 1, v) * FW + Math.max(0, Math.min(FW - 1, u))])];
            continue;
          }
          const unit = h * 22;
          const l = wallLight * 14 + dither * 2;
          if (frame || unit < 1.5 || unit > 20.5) {
            px[i] = STEEL[l < 0 ? 0 : l > 31 ? 31 : l | 0];
          } else if (unit % 1 < 0.3 || gap) {
            px[i] = STEEL_DARK[Math.max(0, Math.min(31, (l * 0.5) | 0))];
          } else {
            const n = Math.floor(unit) - 1;
            const on = n < level * 20 && lit === 1;
            const colour = METER[Math.min(5, Math.floor((n / 19) * 6))];
            px[i] = colour[on ? Math.max(12, Math.min(31, (30 - z * 1.6) | 0)) : 5];
          }
          continue;
        }

        const below = y >= yBottom;
        const d = ((below ? FLOOR : TOP) / Math.abs(y + 0.5 - horizon)) * f;
        const px3 = me.x + dx * d;
        // brighter towards the fire
        const glow = Math.max(0, d / BACK - 0.35) * (0.7 + kick * 0.5);
        let l = ((1.1 - d * 0.1 + kick * 0.12) * 0.62 + glow) * lit;
        if (!below) {
          const tube = Math.abs(px3) < 0.16 && d % 1.6 < 1;
          if (tube) {
            const k = past[Math.max(0, Math.min(past.length - 1, Math.floor((BACK - d) * 2.2)))][0];
            px[i] = TUBE[Math.max(0, Math.min(31, ((0.25 + k * 0.75) * lit * 31) | 0))];
            continue;
          }
          l = l * 31 * 0.8 + dither * 2;
          px[i] = CEILING[l < 0 ? 0 : l > 31 ? 31 : l | 0];
          continue;
        }
        const tx = px3 * 2 + 100;
        const tz = d * 2;
        let colours = (Math.floor(tx) + Math.floor(tz)) & 1 ? TILE_A : TILE_B;
        if (tx % 1 < 0.06 || tz % 1 < 0.06) colours = GROUT;
        if (ringing) {
          // every kick runs across the floor from under her feet
          const r = Math.hypot(px3 - duck.x, d - duck.z);
          const edge = 1 - Math.abs(r - ringAt) / 0.32;
          if (edge > 0) {
            colours = RING;
            l += edge * (0.35 + kick * 0.6);
          }
        }
        l = l * 31 + dither * 2;
        px[i] = colours[l < 0 ? 0 : l > 31 ? 31 : l | 0];
      }
    }
  }

  function stopSign(x: number, y: number, s: number) {
    const c = flat("#e0301e");
    rect(x - s / 2, y - s, s, s * 2, c);
    rect(x - s, y - s / 2, s * 2, s, c);
    rect(x - s * 0.75, y - s * 0.75, s * 1.5, s * 1.5, c);
    rect(x - s * 0.6, y - s * 0.15, s * 1.2, Math.max(1, s * 0.3), WHITE);
  }

  // she throws cones, so you get to throw them back: a tube in the colours of a traffic cone, with
  // the next one sticking out of it
  function gun() {
    const u = H / 118;
    const swing = still ? 0 : Math.round(Math.sin(techno.beat() * Math.PI) * 2 * u);
    const lean = aim.auto ? 0 : ((aim.x - W / 2) / W) * 22 * u;
    const cx = Math.round(W / 2 + lean + swing - me.vx * 3);
    const top = Math.round(H - 42 * u + recoil * 9 * u);
    const lit = dark > 0 ? 0.25 : 1;
    const s = (v: number) => STEEL[Math.max(2, Math.round(lit * v))];
    muzzleX = cx;

    if (muzzle > 0) {
      for (let i = 0; i < 26; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() * (weapon === 2 ? 28 : 19) * u;
        const c = HEAT[Math.max(6, 11 - Math.floor(r / (4 * u)))];
        rect(cx + Math.cos(a) * r - 2 * u, top - 3 * u + Math.sin(a) * r * 0.8, 4 * u, 4 * u, c);
      }
    }

    const wide = (y: number) => (12 + ((y - top) / (42 * u)) * 5) * u;
    // the far side of the opening
    for (let y = Math.round(top - 3 * u); y < top; y++) {
      const half = 12 * u * Math.sqrt(Math.max(0, 1 - ((y - top) / (3.4 * u)) ** 2));
      rect(cx - half, y, half * 2, 1, s(12));
      rect(cx - half + 1.5 * u, y + u, half * 2 - 3 * u, 1, flat("#0a0405"));
    }

    // what's loaded slides up while it gets ready again
    const left = Math.max(0, ready[weapon] - time) / WEAPONS[weapon].wait;
    const sink = Math.min(1, left * 1.4) * 17 * u;
    if (weapon === 1) stopSign(cx, top - 5 * u + sink, 8 * u);
    else if (weapon === 3) {
      rect(cx - 4 * u, top - 14 * u + sink, 2 * u, 6 * u, s(26));
      rect(cx + 2 * u, top - 14 * u + sink, 2 * u, 6 * u, s(26));
      rect(cx - 6 * u, top - 8 * u + sink, 12 * u, 12 * u, flat("#17191b"));
      rect(cx - 6 * u, top - 8 * u + sink, 12 * u, u, flat("#4a4f54"));
    } else stamp(CONES, cx, top + 4 * u + sink, 19 * u, 19 * u, lit);

    // the tube, darker towards its sides, with the white bands going around it
    for (let y = top; y < H; y++) {
      const half = wide(y);
      for (let x = Math.max(0, Math.round(cx - half)); x < Math.min(W, cx + half); x++) {
        const k = (x + 0.5 - cx) / half;
        const round = Math.sqrt(Math.max(0, 1 - k * k));
        const row = (y - top) / u - round * 3;
        if (row < -3 + (1 - round) * 3) continue;
        const band = (row > 5 && row < 11) || (row > 33 && row < 39);
        const light = (0.24 + 0.76 * Math.max(0, round * 0.82 - k * 0.42)) * lit;
        const edge = row < 0.6;
        const colours = edge ? STEEL : band ? STRIPE : ORANGE;
        px[y * W + x] = colours[Math.max(2, Math.min(31, Math.round(light * (edge ? 40 : 31))))];
      }
    }

    // more of them stacked up on the side, and a handle on the other one
    for (let i = 3; i >= 0; i--)
      stamp(CONES, cx + 25 * u, top + (17 + i * 5) * u + 9 * u, 15 * u, 15 * u, lit * 0.85);
    rect(cx + 14 * u, top + 38 * u, 22 * u, 8 * u, s(9));
    rect(cx + 14 * u, top + 38 * u, 22 * u, u, s(20));
    rect(cx - 24 * u, top + 20 * u, 5 * u, 24 * u, s(8));
    rect(cx - 24 * u, top + 20 * u, 11 * u, 4 * u, s(12));
    rect(cx - 24 * u, top + 20 * u, 11 * u, u, s(22));

    // and the terminal bolted on top
    rect(cx - 16 * u, top + 15 * u, 32 * u, 13 * u, s(13));
    rect(cx - 16 * u, top + 15 * u, 32 * u, u, s(24));
    rect(cx - 15 * u, top + 16 * u, 30 * u, 11 * u, flat("#06170a"));
    const label = ["-9", "stop", "rm", "off"][weapon];
    const wait = time < ready[weapon] && WEAPONS[weapon].wait > 1;
    const green = flat(wait ? "#1d5a2a" : "#6bf28a");
    const size = Math.max(1, Math.round(u));
    const x = cx - Math.floor(((label.length * 6 - 1) * size) / 2);
    write(label, x, Math.round(top + 21.5 * u - 3.5 * size), size, green);
  }

  function draw() {
    const { kick, mid, high } = dark > 0 ? { kick: 0, mid: 0, high: 0 } : techno.levels();
    const now = past.pop()!;
    for (let b = 0; b < BANDS; b++) {
      const low = b < 4 ? kick * (1 - b * 0.09) : 0;
      const middle = b >= 3 && b < 8 ? mid * (0.85 - Math.abs(b - 5) * 0.12) : 0;
      const top = b >= 7 ? high * (0.75 - Math.abs(b - 9) * 0.1) : 0;
      now[b] = Math.min(1, Math.max(low, middle, top, 0.06) * (0.85 + Math.random() * 0.2));
    }
    past.unshift(now);
    if (!still) burn(kick);
    room(kick);

    // far to near
    const lit = dark > 0 ? 0.3 : 1;
    const things: { z: number; draw: () => void }[] = [];
    things.push({
      z: duck.z,
      draw() {
        const size = (scale() / duck.z) * f;
        const cx = sx(duck.x, duck.z);
        const ground = sy(-FLOOR, duck.z);
        const s = DUCKS[duck.phase];
        // a shadow, every other pixel
        const r = size * 0.4;
        for (let y = -r * 0.22; y < r * 0.22; y++)
          for (let x = -r; x < r; x++) {
            const X = Math.round(cx + x);
            const Y = Math.round(ground + y);
            if ((X + Y) & 1 || (x / r) ** 2 + (y / (r * 0.22)) ** 2 > 1) continue;
            if (X >= 0 && X < W && Y >= 0 && Y < H) px[Y * W + X] = GROUT[2];
          }
        const squash = still ? 0 : kick * 0.13;
        const h = size * (s.h / 16) * (1 - squash);
        const feet = ground - (hop() / duck.z) * f + size * (2 / 16) * (1 - squash);
        const blink = duck.rest > 0 && Math.floor(time * 5) % 2 === 0;
        stamp(s, cx, feet, size * (1 + squash), h, lit, duck.dir < 0, duck.flash > 0 || blink);
      },
    });
    for (const c of cones)
      things.push({
        z: c.z,
        draw() {
          const size = (0.6 / c.z) * f;
          const upside = Math.floor(c.spin) % 2 === 0;
          stamp(
            CONES,
            sx(c.x, c.z),
            sy(c.y, c.z) + size / 2,
            size * (upside ? 1 : 0.7),
            size,
            lit,
            upside,
          );
        },
      });
    for (const b of bits)
      things.push({
        z: b.z,
        draw() {
          const size = Math.max(1, (b.size / b.z) * f);
          const left = 1 - b.age / b.life;
          rect(
            sx(b.x, b.z) - size / 2,
            sy(b.y, b.z) - size / 2,
            size,
            size,
            b.colour ?? HEAT[Math.ceil(left * 11)],
          );
        },
      });
    things.sort((a, b) => b.z - a.z).forEach((t) => t.draw());

    for (const r of rockets)
      stopSign(
        r.from + (r.x - r.from) * r.t,
        H * 0.8 + (r.y - H * 0.8) * r.t,
        Math.max(4, 20 * (1 - r.t)),
      );
    for (const s of shots) {
      const y = H * 0.72 + (s.y - H * 0.72) * s.t;
      const size = Math.max(4, (H / 118) * 24 * s.size * (1 - s.t * 0.8));
      const spin = Math.floor(s.t * 5) % 2 === 0;
      stamp(CONES, s.from + (s.x - s.from) * s.t, y + size / 2, size * (spin ? 1 : 0.7), size, 1);
    }

    if (arcs > 0) {
      const tx = sx(duck.x, duck.z);
      const ty = sy(heart(), duck.z);
      for (let n = 0; n < 5; n++) {
        let x = Math.random() * W;
        let y = 0;
        while (y < ty) {
          const nx = x + (tx - x) * 0.18 + (Math.random() - 0.5) * 14;
          rect(Math.min(x, nx), y, Math.abs(nx - x) + 1, 2, n % 2 ? WHITE : flat("#9dcdf7"));
          x = nx;
          rect(x, y, 2, 6, n % 2 ? WHITE : flat("#9dcdf7"));
          y += 5;
        }
      }
    }

    if (bread && bread.t < 1) {
      const t = bread.t;
      const z = 0.7 + (duck.z - 0.7) * t;
      const x = me.x + (duck.x - me.x) * t;
      const y = -0.3 + (heart() + 0.3) * t + Math.sin(t * Math.PI) * 0.5;
      const size = (0.45 / z) * f;
      stamp(TOAST, sx(x, z), sy(y, z) + size / 2, size, size, 1);
    }
    if (!bread) gun();

    if (red > 0) {
      const a = red * 0.45;
      for (let i = 0; i < px.length; i++) {
        const c = px[i];
        const r = c & 255;
        px[i] =
          (255 << 24) |
          ((((c >> 16) & 255) * (1 - a)) << 16) |
          ((((c >> 8) & 255) * (1 - a)) << 8) |
          (r + (200 - r) * a);
      }
    }

    const beat = techno.beat();
    if (beat < INTRO.length) {
      const word = INTRO[Math.max(0, Math.floor(beat))];
      const size = Math.max(
        1,
        Math.min(Math.floor((W * 0.86) / (word.length * 6)), Math.floor(H / 14)),
      );
      const grow = still ? 0 : Math.round(Math.exp(-(beat % 1) * 9) * 2);
      const s = Math.max(1, size - 1 + grow);
      const x = Math.round(W / 2 - ((word.length * 6 - 1) * s) / 2);
      const y = Math.round(H * 0.4 - 3.5 * s);
      write(word, x + s, y + s, s, flat("#140506"));
      write(word, x, y, s, flat(word === "no" ? "#ff3b22" : "#ffe3b8"));
    } else if (!bread && !aim.auto) {
      const c = WHITE;
      rect(aim.x - 5, aim.y, 3, 1, c);
      rect(aim.x + 3, aim.y, 3, 1, c);
      rect(aim.x, aim.y - 5, 1, 3, c);
      rect(aim.x, aim.y + 3, 1, 3, c);
    }
    g.putImageData(image, 0, 0);

    if (still) return;
    // shaking and zooming in whole pixels of the game
    const n = () => Math.round((Math.random() - 0.5) * shake) * PX;
    const zoom = 1 + kick * (0.02 + duck.phase * 0.012) + 0.03;
    canvas.style.transform = `translate(${n()}px, ${n()}px) scale(${zoom.toFixed(3)})`;
  }

  let over = false;
  let raf = 0;
  let last = performance.now();
  const frame = (now: number) => {
    if (over) return;
    raf = requestAnimationFrame(frame);
    // 40 pictures a second are plenty for something this chunky
    if (now - last < 24) return;
    update(Math.min(0.06, (now - last) / 1000));
    last = now;
    if (over) return;
    draw();
    hud();
  };
  raf = requestAnimationFrame(frame);

  return {
    fit,
    select(n: number, shoot = false) {
      weapon = n;
      if (shoot) wanted = time + 0.3;
      hud();
    },
    trigger(on: boolean) {
      if (on && !trigger) wanted = time + 0.3;
      trigger = on;
    },
    aim(clientX: number, clientY: number) {
      const box = stage.getBoundingClientRect();
      aim.x = Math.round((clientX - box.left) / PX);
      aim.y = Math.round((clientY - box.top) / PX);
      aim.auto = false;
    },
    // back to looking at her by itself, for keyboards
    autoAim() {
      aim.auto = true;
    },
    move(side: "left" | "right", on: boolean) {
      keys[side] = on;
    },
    feed() {
      if (bread) return;
      bread = { t: 0 };
      cones = [];
      rockets = [];
      trigger = false;
      duck.phase = 0;
      duck.rest = 0;
      duck.tx = 0;
      duck.tz = 2.6;
      say("$ give it bread");
      techno.stop();
    },
    stop() {
      over = true;
      cancelAnimationFrame(raf);
    },
  };
}
