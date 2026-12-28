// everything the graphics card runs. a screen is 1 high and `half` is half its size

const HEAD = `#version 300 es
precision highp float;
uniform vec3 eye, right, up, ahead;
uniform vec2 lens;
uniform float away, time;
`;

const VERT = `${HEAD}
out vec3 world;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void project(vec3 p) {
  world = p;
  vec3 d = p - eye;
  float z = dot(d, ahead);
  gl_Position = vec4(dot(d, right) * lens.x, dot(d, up) * lens.y, (z * 80.05 - 8.0) / 79.95, z);
}
`;

// white fog that gets thicker with distance, plus slow clouds of it hanging at a few distances
const FRAG = `${HEAD}
in vec3 world;
out vec4 paint;
uniform sampler2D noise;
uniform vec3 bottom;
const vec3 FOG = vec3(0.965, 0.972, 0.978);
vec3 fog(vec3 color, vec3 at) {
  vec3 d = at - eye;
  float far = length(d);
  vec3 ray = d / far;
  float clear = exp(-pow(far * 0.07, 1.8));
  for (int i = 0; i < 4; i++) {
    float s = 1.3 + float(i) * 2.1;
    vec3 p = eye + ray * s;
    float n = texture(noise, vec2(p.x + p.z * 0.6, p.y + p.z * 0.35) * 0.045 + time * vec2(0.004, 0.007)).r;
    clear *= 1.0 - 0.5 * smoothstep(0.55, 1.0, n) * smoothstep(s, s + 1.4, far);
  }
  // it lies on the ground too, except right where you land
  float low = exp(-max(0.0, at.y - bottom.y) * 1.3) * smoothstep(0.75, 3.6, distance(at.xz, bottom.xz));
  clear *= 1.0 - low * smoothstep(0.1, 0.75, texture(noise, at.xz * 0.06 + time * 0.012).r);
  float n = texture(noise, ray.xy * 0.22 + ray.z * 0.1 + eye.xy * 0.004).r;
  vec3 air = FOG - vec3(0.1, 0.085, 0.07) * smoothstep(0.4, 0.9, n);
  return mix(color, air, (1.0 - clear) * away);
}
`;

export const SCREENS = {
  vert: `${VERT}
in vec3 point;
in vec3 normal;
uniform vec2 half_, pitch;
uniform ivec2 grid;
uniform float middle, ground, landing;
out vec2 uv;
out vec3 facing;
flat out float mine, seed;
void main() {
  vec3 p = point;
  vec3 n = normal;
  uv = p.xy / (half_ * 2.0) + 0.5;
  if (ground < 0.0) {
    // the one lying on the ground
    mine = 1.0;
    seed = 0.5;
    facing = vec3(n.x, n.z, -n.y);
    project(vec3(p.x, ground + p.z, landing - p.y));
    return;
  }
  vec2 cell = vec2(gl_InstanceID % grid.x - grid.x / 2, gl_InstanceID / grid.x - grid.y / 2);
  cell.y += middle;
  mine = cell == vec2(0.0) ? 1.0 : 0.0;
  seed = hash(cell);
  float s2 = hash(cell + 17.0);
  float loose = 1.0 - mine;
  // nobody hung these up perfectly
  float a = (seed - 0.5) * 0.11 * loose;
  float b = (s2 - 0.5) * 0.09 * loose;
  p = vec3(p.x * cos(a) + p.z * sin(a), p.y, p.z * cos(a) - p.x * sin(a));
  p = vec3(p.x, p.y * cos(b) - p.z * sin(b), p.z * cos(b) + p.y * sin(b));
  n = vec3(n.x * cos(a) + n.z * sin(a), n.y, n.z * cos(a) - n.x * sin(a));
  facing = n;
  p.z -= (0.04 + s2 * 0.34) * loose;
  p.xy += cell * pitch;
  project(p);
}`,
  frag: `${FRAG}
in vec2 uv;
in vec3 facing;
flat in float mine, seed;
uniform sampler2D picture;
void main() {
  vec3 n = normalize(facing);
  vec3 c;
  bool glass = uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0 && facing.z + facing.y > 0.9;
  if (glass) {
    vec2 at = uv;
    float odd = (1.0 - mine) * away;
    // some of them have a bad signal
    float beat = floor(time * 9.0 + seed * 60.0);
    float bad = step(0.93, fract(seed * 91.7 + beat * 0.137)) * step(0.72, seed) * odd;
    float line = floor(at.y * 34.0);
    at.x += bad * (fract(sin(line * 12.9 + beat) * 4375.5) - 0.5) * 0.09;
    c = texture(picture, vec2(at.x, 1.0 - at.y)).rgb;
    c *= mix(1.0, 0.86 + 0.24 * seed, odd);
    vec3 look = normalize(world - eye);
    float edge = 1.0 - abs(dot(look, n));
    c += (0.03 + 0.5 * pow(edge, 3.0)) * smoothstep(0.35, 0.65, fract((uv.x + uv.y * 0.55) * 0.5 + seed)) * odd;
  } else if (world.z < -0.35 && facing.y < 0.5) {
    c = vec3(0.045, 0.05, 0.055);
  } else {
    float light = 0.55 + 0.45 * dot(n, normalize(vec3(0.35, 0.8, 0.5)));
    c = vec3(0.17, 0.18, 0.19) * light + 0.03;
  }
  paint = vec4(fog(c, world), 1.0);
}`,
};

// one slab per piece of text
export const SLABS = {
  vert: `${VERT}
in vec3 point;
in vec3 normal;
in vec4 place;
in vec4 rect;
in vec3 base, ink;
in float high;
uniform float ground;
out vec2 uv;
out vec3 facing;
flat out vec3 paper, letters;
void main() {
  facing = normal;
  paper = base;
  letters = ink;
  // the text is on top and on the side you see when you come down along the wall
  float v = normal.y > 0.5 ? point.z : 1.0 - point.y;
  uv = mix(rect.xy, rect.zw, vec2(point.x, v));
  float deep = 2.4 + high;
  project(vec3(place.x + point.x * place.z, ground + high - (1.0 - point.y) * deep, place.y + point.z * place.w));
}`,
  frag: `${FRAG}
in vec2 uv;
in vec3 facing;
flat in vec3 paper, letters;
uniform sampler2D atlas;
void main() {
  float on = facing.y > 0.5 ? texture(atlas, uv).r : 0.0;
  float light = 0.42 + 0.58 * max(0.0, dot(facing, normalize(vec3(0.3, 1.0, 0.25))));
  paint = vec4(fog(mix(paper, letters, on) * light, world), 1.0);
}`,
};

// words that came loose, and dust
export const BITS = {
  vert: `${VERT}
in vec2 corner;
in vec3 place;
in vec4 rect;
in vec3 shape;
uniform float speed;
out vec2 uv;
flat out float dust;
out float seen;
void main() {
  const float TALL = 18.0;
  uv = mix(rect.xy, rect.zw, vec2(corner.x + 0.5, 0.5 - corner.y));
  dust = rect.z < 0.0 ? 1.0 : 0.0;
  vec3 p = place;
  p.y = eye.y + mod(p.y + time * 0.12 - eye.y, TALL) - TALL * 0.5;
  float d = distance(p, eye);
  seen = smoothstep(0.7, 2.0, d) * (1.0 - smoothstep(6.0, 9.0, d)) * away;
  float a = shape.z + time * 0.15 * sign(shape.z);
  vec3 across = vec3(cos(a), 0.0, sin(a));
  float tall = shape.y;
  if (dust > 0.5) {
    across = normalize(cross(vec3(0.0, 1.0, 0.0), p - eye) + 0.0001);
    tall += speed * 1.1;
  }
  project(p + across * corner.x * shape.x + vec3(0.0, corner.y * tall, 0.0));
}`,
  frag: `${FRAG}
in vec2 uv;
flat in float dust;
in float seen;
uniform sampler2D atlas;
void main() {
  float a = dust > 0.5 ? 0.35 : texture(atlas, uv).r * 0.85;
  if (a * seen < 0.01) discard;
  paint = vec4(vec3(0.2, 0.215, 0.23), a * seen);
}`,
};

const FULL = `#version 300 es
out vec2 uv;
void main() {
  vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0;
  uv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

export const SKY = {
  vert: FULL.replace("out vec2 uv;", `out vec3 world;`)
    .replace(
      "uv = p;",
      "world = eye + ahead * 60.0 + right * (p.x * 2.0 - 1.0) * 60.0 / lens.x + up * (p.y * 2.0 - 1.0) * 60.0 / lens.y;",
    )
    .replace("#version 300 es", HEAD),
  frag: `${FRAG}
void main() { paint = vec4(fog(vec3(0.9), world), 1.0); }`,
};

// the faster it falls, the more it smears away from where it's heading
export const POST = {
  vert: FULL,
  frag: `#version 300 es
precision highp float;
in vec2 uv;
out vec4 paint;
uniform sampler2D scene;
uniform vec2 heading;
uniform float smear, away;
void main() {
  vec3 c = texture(scene, uv).rgb;
  if (smear > 0.002) {
    float jitter = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
    vec3 sum = c;
    for (int i = 1; i < 11; i++) sum += texture(scene, mix(uv, heading, smear * (float(i) - jitter) / 10.0)).rgb;
    c = sum / 11.0;
  }
  vec3 glow = textureLod(scene, uv, 4.0).rgb * 0.5 + textureLod(scene, uv, 6.0).rgb * 0.5;
  c = mix(c, 1.0 - (1.0 - c) * (1.0 - glow * 0.22), away);
  vec2 q = uv - 0.5;
  c *= 1.0 - dot(q, q) * 0.26 * away;
  paint = vec4(c, 1.0);
}`,
};

// the glass, once you're through it
export const GLASS = {
  vert: `#version 300 es
precision highp float;
in vec2 point, middle;
in vec3 rand;
in float rim;
uniform vec2 half_, lens;
uniform float gone, near;
out vec2 uv;
out float shine, edge, left;
flat out float sharp;
void main() {
  sharp = 0.25 + 0.75 * rand.y * rand.y;
  uv = point / (half_ * 2.0) + 0.5;
  edge = rim;
  vec2 from = middle;
  float lag = length(middle) * 0.22;
  float t = max(0.0, gone - lag * 0.35);
  vec3 axis = normalize(vec3(rand.xy - 0.5, 0.25 * (rand.z - 0.5)) + 0.001);
  float a = t * (2.2 + 5.0 * rand.z);
  vec3 p = vec3(point - middle, 0.0);
  p = p * cos(a) + cross(axis, p) * sin(a) + axis * dot(axis, p) * (1.0 - cos(a));
  vec3 n = vec3(0.0, 0.0, 1.0);
  n = n * cos(a) + cross(axis, n) * sin(a) + axis * dot(axis, n) * (1.0 - cos(a));
  shine = pow(abs(dot(n, normalize(vec3(0.4, 0.6, 0.7)))), 14.0) * smoothstep(0.0, 0.2, t);
  vec2 way = normalize(middle + (rand.xy - 0.5) * 0.12);
  p.xy += middle + way * t * (0.35 + 1.5 * rand.x) + vec2(0.0, -1.5 * t * t);
  p.z += t * (0.1 + 0.85 * rand.y);
  left = 1.0 - smoothstep(0.75, 1.3, t);
  float z = near - p.z;
  gl_Position = vec4(p.xy * lens, (z * 80.05 - 8.0) / 79.95, z);
}`,
  frag: `#version 300 es
precision highp float;
in vec2 uv;
in float shine, edge, left;
flat in float sharp;
out vec4 paint;
uniform sampler2D picture;
uniform float gone;
void main() {
  vec3 c = texture(picture, vec2(uv.x, 1.0 - uv.y)).rgb;
  float w = fwidth(edge);
  float line = 1.0 - smoothstep(w * 0.3, w * 1.1, edge);
  // white on dark, dark on white
  vec3 crack = mix(vec3(0.97, 0.985, 1.0), vec3(0.3, 0.34, 0.38), smoothstep(0.5, 0.75, dot(c, vec3(0.3, 0.6, 0.1))));
  c = mix(mix(c, vec3(1.0), shine * 0.6), crack, line * sharp);
  paint = vec4(c, 1.0) * left;
}`,
};

export const PUFF = {
  vert: FULL,
  frag: `#version 300 es
precision highp float;
in vec2 uv;
out vec4 paint;
uniform sampler2D noise;
uniform float gone, wide;
void main() {
  vec2 q = (uv - 0.5) * vec2(wide, 1.0);
  float n = texture(noise, q * 0.35 / (0.6 + gone) + 0.3).r;
  float a = 1.0 - smoothstep(0.0, 1.0, gone * 1.35 - 0.05 + (0.5 - n) * 0.55 + (0.35 - length(q)) * 0.35);
  if (gone <= 0.0) a = 1.0;
  paint = vec4(vec3(0.95, 0.957, 0.963), 1.0) * clamp(a, 0.0, 1.0);
}`,
};
