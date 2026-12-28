import { BITS, GLASS, POST, PUFF, SCREENS, SKY, SLABS } from "./shaders";
import type { Shot } from "./snapshot";
import { CRACK, END, FOV, GROUND, HIT, LANDING, NEAR, camera } from "./timeline";

type GL = WebGL2RenderingContext;
type Rgb = [number, number, number];

const BEZEL = 0.045;
const GAP = 0.03;

function program(gl: GL, { vert, frag }: { vert: string; frag: string }) {
  const p = gl.createProgram()!;
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vert],
    [gl.FRAGMENT_SHADER, frag],
  ] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS))
    throw new Error(
      gl
        .getAttachedShaders(p)!
        .map((s) => gl.getShaderInfoLog(s))
        .join("\n") || gl.getProgramInfoLog(p)!,
    );

  const spots = new Map<string, WebGLUniformLocation | null>();
  const at = (name: string) => {
    if (!spots.has(name)) spots.set(name, gl.getUniformLocation(p, name));
    return spots.get(name)!;
  };
  return {
    p,
    use: () => gl.useProgram(p),
    num(name: string, ...v: number[]) {
      if (v.length === 1) gl.uniform1f(at(name), v[0]);
      else if (v.length === 2) gl.uniform2f(at(name), v[0], v[1]);
      else gl.uniform3f(at(name), v[0], v[1], v[2]);
    },
    int(name: string, ...v: number[]) {
      if (v.length === 1) gl.uniform1i(at(name), v[0]);
      else gl.uniform2i(at(name), v[0], v[1]);
    },
  };
}

/** numbers for every corner, and numbers for every copy of the shape */
function shape(
  gl: GL,
  p: WebGLProgram,
  corners: [string[], number[], number[]],
  copies?: [string[], number[], number[]],
) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  for (const [set, each] of [
    [corners, 0],
    [copies, 1],
  ] as const) {
    if (!set) continue;
    const [names, sizes, data] = set;
    const row = sizes.reduce((a, b) => a + b, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    let skip = 0;
    names.forEach((name, i) => {
      const at = gl.getAttribLocation(p, name);
      if (at >= 0) {
        gl.enableVertexAttribArray(at);
        gl.vertexAttribPointer(at, sizes[i], gl.FLOAT, false, row * 4, skip * 4);
        gl.vertexAttribDivisor(at, each);
      }
      skip += sizes[i];
    });
  }
  const count = (s: [string[], number[], number[]]) =>
    s[2].length / s[1].reduce((a, b) => a + b, 0);
  return { vao, corners: count(corners), copies: copies ? count(copies) : 1 };
}

const quad = (a: number[], b: number[], c: number[], d: number[], n: number[]) =>
  [a, b, c, a, c, d].flatMap((v) => [...v, ...n]);

// the glass at z 0, a frame around it that sticks out a bit, and the box behind
function monitor(w: number, h: number) {
  const out: number[] = [];
  const front = 0.022;
  const back = -0.36;
  out.push(...quad([-w, -h, 0], [w, -h, 0], [w, h, 0], [-w, h, 0], [0, 0, 1]));
  // once per side: x and y are along and out of the edge
  const sides: [number, number, number, number][] = [
    [1, 0, w, h],
    [-1, 0, w, h],
    [0, 1, h, w],
    [0, -1, h, w],
  ];
  for (const [nx, ny, reach, along] of sides) {
    const at = (r: number, s: number, z: number) =>
      nx ? [nx * r, s * nx, z] : [-s * ny, ny * r, z];
    const r = reach + BEZEL;
    const l = along + BEZEL;
    const lip = 0.006;
    out.push(
      ...quad(
        at(reach, -along, 0),
        at(reach, along, 0),
        at(reach + lip, along + lip, front),
        at(reach + lip, -along - lip, front),
        [-nx * 0.95, -ny * 0.95, 0.3],
      ),
      ...quad(
        at(reach + lip, -along - lip, front),
        at(reach + lip, along + lip, front),
        at(r, l, front),
        at(r, -l, front),
        [0, 0, 1],
      ),
      ...quad(at(r, -l, front), at(r, l, front), at(r, l, back), at(r, -l, back), [nx, ny, 0]),
    );
  }
  // and something behind the gaps
  const [pw, ph] = [w + BEZEL + GAP, h + BEZEL + GAP];
  out.push(...quad([-pw, -ph, back], [pw, -ph, back], [pw, ph, back], [-pw, ph, back], [0, 0, 1]));
  return out;
}

// five sides, nobody sees the bottom
const BLOCK = [
  ...quad([0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0], [0, 1, 0]),
  ...quad([0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]),
  ...quad([1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, -1]),
  ...quad([1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 0]),
  ...quad([0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0], [-1, 0, 0]),
];

interface Piece {
  /** u and v of two corners */
  rect: [number, number, number, number];
  /** width when it's 1 high */
  wide: number;
}

const SHEET = 2048;
const ROW = 50;

// all the text of the page, cut into pieces that fit on a slab
function printAtlas(texts: string[]) {
  const c = document.createElement("canvas");
  c.width = c.height = SHEET;
  const g = c.getContext("2d")!;
  g.fillStyle = "#000";
  g.fillRect(0, 0, SHEET, SHEET);
  g.fillStyle = "#fff";
  g.textBaseline = "middle";
  g.font = `32px ${getComputedStyle(document.body).fontFamily}`;

  const lines = new Set<string>();
  for (const text of texts) {
    let line = "";
    for (const word of text.replace(/\s+/g, " ").split(" ")) {
      if (line && line.length + word.length > 26) {
        lines.add(line);
        line = "";
      }
      line += (line ? " " : "") + word.slice(0, 40);
    }
    if (line.length > 1) lines.add(line);
  }
  if (!lines.size) lines.add("lucazani.com");

  const pieces: Piece[] = [];
  let x = 0;
  let y = 0;
  for (const line of lines) {
    const w = Math.ceil(g.measureText(line).width) + 28;
    if (x + w > SHEET) {
      x = 0;
      y += ROW;
    }
    if (y + ROW > SHEET) break;
    g.fillText(line, x + 14, y + ROW / 2 + 2);
    pieces.push({
      rect: [x / SHEET, (y + 2) / SHEET, (x + w) / SHEET, (y + ROW - 2) / SHEET],
      wide: w / (ROW - 4),
    });
    x += w + 2;
  }
  return { canvas: c, pieces };
}

function readTheme() {
  const c = document.createElement("canvas");
  c.width = c.height = 1;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  const look = getComputedStyle(document.documentElement);
  return (name: string): Rgb => {
    g.fillStyle = "#000";
    g.fillStyle = look.getPropertyValue(name).trim();
    g.fillRect(0, 0, 1, 1);
    const [r, gr, b] = g.getImageData(0, 0, 1, 1).data;
    return [r / 255, gr / 255, b / 255];
  };
}

const pick = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)];

function pave(pieces: Piece[], wide: number) {
  const color = readTheme();
  const [bg, fg, panel, bright, accent, ink] = [
    "--bg",
    "--fg",
    "--panel",
    "--bright",
    "--accent",
    "--accent-ink",
  ].map(color);
  const looks: [Rgb, Rgb][] = [
    [bg, fg],
    [bg, fg],
    [bg, fg],
    [panel, bright],
    [panel, fg],
    [fg, bg],
  ];
  const slabs: number[] = [];
  const halfW = wide / 2 + BEZEL + 0.02;
  const halfH = 0.5 + BEZEL + 0.02;
  let z = -2.6;
  while (z < 9.5) {
    // rows end exactly where the screen starts, so it sits in a clean hole
    let tall = pick([0.13, 0.16, 0.16, 0.2, 0.2, 0.26, 0.38]);
    for (const line of [LANDING - halfH, LANDING + halfH])
      if (z < line - 0.001 && z + tall > line - 0.07) tall = line - z;
    const beside = z + tall > LANDING - halfH + 0.01 && z < LANDING + halfH - 0.01;

    const lay = (from: number, to: number) => {
      let x = from;
      while (x < to) {
        const piece = pick(pieces);
        const w = piece.wide * tall;
        const cut = Math.min(1, (to - x) / w);
        const [u0, v0, u1, v1] = piece.rect;
        const away = Math.hypot(Math.max(0, Math.abs(x + w / 2) - halfW), z + tall / 2 - LANDING);
        const high = Math.random() ** 3 * Math.min(1.9, Math.max(0, away - 0.7) * 0.6);
        const [paper, letters] = Math.random() < 0.025 ? [accent, ink] : pick(looks);
        slabs.push(x + 0.006, z + 0.006, w * cut - 0.012, tall - 0.012);
        slabs.push(u0, v0, u0 + (u1 - u0) * cut, v1, ...paper, ...letters);
        slabs.push(-0.03 - Math.random() * 0.06 + high);
        x += w;
      }
    };
    const reach = 9 + wide;
    if (beside) {
      lay(-reach, -halfW);
      lay(halfW, reach);
    } else lay(-reach - Math.random(), reach);
    z += tall;
  }
  return slabs;
}

function scatter(pieces: Piece[]) {
  const bits: number[] = [];
  for (let i = 0; i < 420; i++) {
    const dust = i > 150;
    const piece = pick(pieces);
    const tall = dust ? 0.012 : 0.07 + Math.random() * 0.12;
    bits.push((Math.random() - 0.5) * 15, Math.random() * 18, 0.4 + Math.random() * 8.5);
    bits.push(...(dust ? [-1, 0, -1, 0] : piece.rect));
    bits.push(dust ? 0.007 : piece.wide * tall, tall, (Math.random() - 0.5) * 1.4);
  }
  return bits;
}

// cracks run out from where you hit it, with rings across them
function shatter(w: number, h: number) {
  const out: number[] = [];
  const hub = [(Math.random() - 0.5) * 0.12, (Math.random() - 0.5) * 0.1];
  const spokes = 19;
  const reach = Math.hypot(w, h) * 1.25;
  const rings = [0, 0.022, 0.06, 0.12, 0.22, 0.36, 0.56, 0.84];
  const angles = Array.from(
    { length: spokes },
    (_, i) => ((i + (Math.random() - 0.5) * 0.62) / spokes) * Math.PI * 2,
  );
  const net = rings.map((r, ri) =>
    angles.map((a) => {
      const far = r * reach * (ri ? 0.82 + Math.random() * 0.36 : 0);
      const bend = a + (Math.random() - 0.5) * 0.16;
      return [hub[0] + Math.cos(bend) * far, hub[1] + Math.sin(bend) * far];
    }),
  );

  // cut a piece along one side of the screen
  const clip = (shape: number[][], axis: number, sign: number, limit: number) => {
    const inside = (p: number[]) => p[axis] * sign <= limit;
    return shape.flatMap((b, i) => {
      const a = shape[(i + shape.length - 1) % shape.length];
      if (inside(a) === inside(b)) return inside(b) ? [b] : [];
      const k = (limit * sign - a[axis]) / (b[axis] - a[axis]);
      const cut = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
      return inside(b) ? [cut, b] : [cut];
    });
  };

  const add = (points: number[][]) => {
    let shape = points;
    for (const [axis, limit] of [
      [0, w],
      [1, h],
    ])
      for (const sign of [1, -1]) shape = clip(shape, axis, sign, limit);
    if (shape.length < 3) return;
    const mid = [0, 1].map((k) => shape.reduce((s, p) => s + p[k], 0) / shape.length);
    const rand = [Math.random(), Math.random(), Math.random()];
    shape.forEach((a, i) => {
      const b = shape[(i + 1) % shape.length];
      for (const [p, rim] of [
        [mid, 1],
        [a, 0],
        [b, 0],
      ] as [number[], number][])
        out.push(...p, ...mid, ...rand, rim);
    });
  };

  // the last ring has to cover the corners
  net.push(angles.map((a) => [hub[0] + Math.cos(a) * reach * 3, hub[1] + Math.sin(a) * reach * 3]));
  for (let r = 0; r < net.length - 1; r++)
    for (let s = 0; s < spokes; s++) {
      const n = (s + 1) % spokes;
      const [a, b, c, d] = [net[r][s], net[r + 1][s], net[r + 1][n], net[r][n]];
      if (r === 0) add([a, b, c]);
      else if (Math.random() < 0.35) {
        add([a, b, c]);
        add([a, c, d]);
      } else add([a, b, c, d]);
    }
  return out;
}

function clouds() {
  const n = 256;
  const data = new Float32Array(n * n);
  let total = 0;
  for (const [cells, weight] of [
    [4, 1],
    [8, 0.6],
    [16, 0.35],
    [32, 0.2],
    [64, 0.1],
  ]) {
    total += weight;
    const grid = Float32Array.from({ length: cells * cells }, Math.random);
    const soft = (v: number) => v * v * (3 - 2 * v);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const gx = (x / n) * cells;
        const gy = (y / n) * cells;
        const x0 = Math.floor(gx);
        const y0 = Math.floor(gy);
        const x1 = (x0 + 1) % cells;
        const y1 = (y0 + 1) % cells;
        const fx = soft(gx - x0);
        const fy = soft(gy - y0);
        const top = grid[y0 * cells + x0] * (1 - fx) + grid[y0 * cells + x1] * fx;
        const low = grid[y1 * cells + x0] * (1 - fx) + grid[y1 * cells + x1] * fx;
        data[y * n + x] += (top * (1 - fy) + low * fy) * weight;
      }
  }
  return Uint8Array.from(data, (v) => {
    // stretched, or it's all the same grey
    return Math.max(0, Math.min(1, (v / total - 0.5) * 1.9 + 0.5)) * 255;
  });
}

export interface Scene {
  draw(t: number): void;
  /** fewer pixels, for when it can't keep up */
  ease(): void;
  free(): void;
}

export function buildScene(canvas: HTMLCanvasElement, shot: Shot): Scene {
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: false, stencil: false });
  if (!gl) throw new Error("no webgl2");
  canvas.width = shot.picture.width;
  canvas.height = shot.picture.height;
  const aspect = innerWidth / innerHeight;
  const half = [aspect / 2, 0.5];
  const pitch = [aspect + 2 * BEZEL + GAP, 1 + 2 * BEZEL + GAP];
  const f = 1 / Math.tan(FOV / 2);
  const lens = [f / aspect, f];

  const texture = (source: TexImageSource | null, repeat: boolean, mips: boolean) => {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    if (source) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (mips && source) {
      gl.generateMipmap(gl.TEXTURE_2D);
      const sharp = gl.getExtension("EXT_texture_filter_anisotropic");
      if (sharp) gl.texParameteri(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    }
    return t;
  };

  const { canvas: sheet, pieces } = printAtlas(shot.texts);
  const picture = texture(shot.picture, false, true);
  const atlas = texture(sheet, false, true);
  const noise = texture(null, true, true);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 256, 0, gl.RED, gl.UNSIGNED_BYTE, clouds());
  gl.generateMipmap(gl.TEXTURE_2D);

  const screens = program(gl, SCREENS);
  const slabs = program(gl, SLABS);
  const bits = program(gl, BITS);
  const sky = program(gl, SKY);
  const post = program(gl, POST);
  const glass = program(gl, GLASS);
  const puff = program(gl, PUFF);

  const box = shape(gl, screens.p, [["point", "normal"], [3, 3], monitor(half[0], half[1])]);
  const floor = shape(
    gl,
    slabs.p,
    [["point", "normal"], [3, 3], BLOCK],
    [["place", "rect", "base", "ink", "high"], [4, 4, 3, 3, 1], pave(pieces, aspect)],
  );
  const loose = shape(
    gl,
    bits.p,
    [["corner"], [2], [-0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, -0.5, 0.5, 0.5, -0.5, 0.5]],
    [["place", "rect", "shape"], [3, 4, 3], scatter(pieces)],
  );
  const shards = shape(gl, glass.p, [
    ["point", "middle", "rand", "rim"],
    [2, 2, 3, 1],
    shatter(half[0], half[1]),
  ]);
  const nothing = gl.createVertexArray();

  // enough of them that the edges are lost in the fog
  const columns = Math.ceil(15 / pitch[0]) * 2 + 1;
  const rows = Math.ceil(17 / pitch[1]) * 2 + 1;

  let scale = 1;
  let w = 0;
  let h = 0;
  const smooth = gl.createFramebuffer();
  const flat = gl.createFramebuffer();
  const color = gl.createRenderbuffer();
  const depth = gl.createRenderbuffer();
  const image = texture(null, false, true);
  function size() {
    w = Math.round(canvas.width * scale);
    h = Math.round(canvas.height * scale);
    const samples = Math.min(4, gl!.getParameter(gl!.MAX_SAMPLES) as number);
    gl!.bindTexture(gl!.TEXTURE_2D, image);
    gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA8, w, h, 0, gl!.RGBA, gl!.UNSIGNED_BYTE, null);
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, flat);
    gl!.framebufferTexture2D(gl!.FRAMEBUFFER, gl!.COLOR_ATTACHMENT0, gl!.TEXTURE_2D, image, 0);
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, smooth);
    for (const [buffer, format, spot] of [
      [color, gl!.RGBA8, gl!.COLOR_ATTACHMENT0],
      [depth, gl!.DEPTH_COMPONENT24, gl!.DEPTH_ATTACHMENT],
    ] as const) {
      gl!.bindRenderbuffer(gl!.RENDERBUFFER, buffer);
      gl!.renderbufferStorageMultisample(gl!.RENDERBUFFER, samples, format, w, h);
      gl!.framebufferRenderbuffer(gl!.FRAMEBUFFER, spot, gl!.RENDERBUFFER, buffer);
    }
  }
  size();

  const slot = (n: number, t: WebGLTexture) => {
    gl.activeTexture(gl.TEXTURE0 + n);
    gl.bindTexture(gl.TEXTURE_2D, t);
  };

  function world(t: number) {
    const cam = camera(t);
    const [sy, cy] = [Math.sin(cam.yaw), Math.cos(cam.yaw)];
    const [sp, cp] = [Math.sin(cam.pitch), Math.cos(cam.pitch)];
    const [sr, cr] = [Math.sin(cam.roll), Math.cos(cam.roll)];
    const ahead = [-sy * cp, -sp, -cy * cp];
    const right0 = [cy, 0, -sy];
    const up0 = [-sy * sp, cp, -cy * sp];
    const right = right0.map((v, i) => v * cr + up0[i] * sr);
    const up = up0.map((v, i) => v * cr - right0[i] * sr);

    const ready = (p: ReturnType<typeof program>) => {
      p.use();
      p.num("eye", cam.x, cam.y, cam.z);
      p.num("right", ...right);
      p.num("up", ...up);
      p.num("ahead", ...ahead);
      p.num("lens", ...lens);
      p.num("away", cam.away);
      p.num("time", t);
      p.num("bottom", 0, GROUND, LANDING);
      p.int("picture", 0);
      p.int("atlas", 1);
      p.int("noise", 2);
    };

    gl!.bindFramebuffer(gl!.FRAMEBUFFER, smooth);
    gl!.viewport(0, 0, w, h);
    gl!.disable(gl!.BLEND);
    gl!.enable(gl!.DEPTH_TEST);
    gl!.depthMask(true);
    gl!.clear(gl!.DEPTH_BUFFER_BIT);
    slot(0, picture);
    slot(1, atlas);
    slot(2, noise);

    ready(sky);
    gl!.disable(gl!.DEPTH_TEST);
    gl!.bindVertexArray(nothing);
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);
    gl!.enable(gl!.DEPTH_TEST);

    ready(screens);
    screens.num("half_", ...half);
    screens.num("pitch", ...pitch);
    screens.int("grid", columns, rows);
    screens.num("middle", Math.round((cam.y - Math.sin(cam.pitch) * 6) / pitch[1]));
    screens.num("ground", 1);
    screens.num("landing", LANDING);
    gl!.bindVertexArray(box.vao);
    gl!.drawArraysInstanced(gl!.TRIANGLES, 0, box.corners, columns * rows);

    if (cam.y - GROUND < 24) {
      screens.num("ground", GROUND);
      gl!.drawArraysInstanced(gl!.TRIANGLES, 0, box.corners, 1);
      ready(slabs);
      slabs.num("ground", GROUND);
      gl!.bindVertexArray(floor.vao);
      gl!.drawArraysInstanced(gl!.TRIANGLES, 0, floor.corners, floor.copies);
    }

    if (cam.away > 0) {
      ready(bits);
      bits.num("speed", cam.speed);
      gl!.enable(gl!.BLEND);
      gl!.blendFunc(gl!.SRC_ALPHA, gl!.ONE_MINUS_SRC_ALPHA);
      gl!.depthMask(false);
      gl!.bindVertexArray(loose.vao);
      gl!.drawArraysInstanced(gl!.TRIANGLES, 0, loose.corners, loose.copies);
      gl!.depthMask(true);
      gl!.disable(gl!.BLEND);
    }

    gl!.bindFramebuffer(gl!.READ_FRAMEBUFFER, smooth);
    gl!.bindFramebuffer(gl!.DRAW_FRAMEBUFFER, flat);
    gl!.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl!.COLOR_BUFFER_BIT, gl!.NEAREST);

    gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
    gl!.viewport(0, 0, canvas.width, canvas.height);
    gl!.disable(gl!.DEPTH_TEST);
    slot(0, image);
    gl!.generateMipmap(gl!.TEXTURE_2D);
    post.use();
    post.int("scene", 0);
    post.num("away", cam.away);
    // straight down, wherever that is on the screen right now
    const z = Math.max(0.12, -ahead[1]);
    post.num("heading", 0.5 + ((-right[1] / z) * lens[0]) / 2, 0.5 + ((-up[1] / z) * lens[1]) / 2);
    post.num("smear", cam.speed ** 1.5 * 0.13 * (t < HIT ? 1 : 0));
    gl!.bindVertexArray(nothing);
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);
  }

  function crash(gone: number) {
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
    gl!.viewport(0, 0, canvas.width, canvas.height);
    gl!.disable(gl!.DEPTH_TEST);
    gl!.clearColor(0, 0, 0, 0);
    gl!.clear(gl!.COLOR_BUFFER_BIT);
    gl!.enable(gl!.BLEND);
    gl!.blendFunc(gl!.ONE, gl!.ONE_MINUS_SRC_ALPHA);
    slot(0, picture);
    slot(2, noise);

    puff.use();
    puff.int("noise", 2);
    puff.num("gone", gone);
    puff.num("wide", aspect);
    gl!.bindVertexArray(nothing);
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);

    glass.use();
    glass.int("picture", 0);
    glass.num("half_", ...half);
    glass.num("lens", ...lens);
    glass.num("near", NEAR);
    glass.num("gone", gone);
    gl!.bindVertexArray(shards.vao);
    gl!.drawArrays(gl!.TRIANGLES, 0, shards.corners);
  }

  return {
    draw(t) {
      if (t < HIT) world(t);
      else if (t < END) crash(t - HIT - CRACK);
    },
    ease() {
      if (scale < 0.5) return;
      scale *= 0.72;
      size();
    },
    free: () => gl.getExtension("WEBGL_lose_context")?.loseContext(),
  };
}
