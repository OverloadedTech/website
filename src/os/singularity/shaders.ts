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

// the room is black, and so is the fog in it: it swallows things with distance, and there are clouds
// of it hanging around. the only light comes from the screens
const FRAG = `${HEAD}
in vec3 world;
out vec4 paint;
uniform sampler2D picture, noise;
uniform vec3 bottom;
vec3 fog(vec3 color, vec3 at) {
  vec3 d = at - eye;
  float far = length(d);
  vec3 ray = d / far;
  float clear = exp(-pow(far * 0.066, 1.7));
  for (int i = 0; i < 4; i++) {
    float s = 1.3 + float(i) * 2.1;
    vec3 p = eye + ray * s;
    float n = texture(noise, vec2(p.x + p.z * 0.6, p.y + p.z * 0.35) * 0.045 + time * vec2(0.004, 0.007)).r;
    clear *= 1.0 - 0.55 * smoothstep(0.5, 1.0, n) * smoothstep(s, s + 1.4, far);
  }
  // it lies on the ground too, except right where you land
  float low = exp(-max(0.0, at.y - bottom.y) * 1.3) * smoothstep(0.9, 4.6, distance(at.xz, bottom.xz));
  clear *= 1.0 - low * smoothstep(0.1, 0.8, texture(noise, at.xz * 0.06 + time * 0.012).r);
  // a trace of the screens' colour in it, or it looks like nothing's there
  vec3 light = textureLod(picture, vec2(0.5), 12.0).rgb + 0.02;
  light /= max(light.r, max(light.g, light.b));
  float n = texture(noise, ray.xy * 0.22 + ray.z * 0.1 + eye.xy * 0.004).r;
  vec3 air = light * 0.05 * smoothstep(0.42, 1.0, n);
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
    // brighter than on the page, unless the page is white already
    float white = dot(textureLod(picture, vec2(0.5), 12.0).rgb, vec3(0.3, 0.6, 0.1));
    c *= 1.0 + (facing.y > 0.5 ? 0.6 : 0.3) * max(0.0, 1.0 - white * 1.6) * away;
    c *= 1.0 - 0.22 * smoothstep(0.5, 0.9, white) * away;
    c *= mix(1.0, 0.8 + 0.3 * seed, odd);
    // a reflection of the others across from it
    float edge = 1.0 - abs(dot(normalize(world - eye), n));
    c += c * (0.1 + 1.2 * pow(edge, 3.0)) * smoothstep(0.35, 0.65, fract((uv.x + uv.y * 0.55) * 0.5 + seed)) * odd;
  } else if (world.z < -0.35 && facing.y < 0.5) {
    c = vec3(0.004);
  } else {
    // black plastic, lit by the glass it's around
    vec2 near = clamp(uv, 0.02, 0.98);
    vec3 spill = textureLod(picture, vec2(near.x, 1.0 - near.y), 5.0).rgb;
    float inward = 1.0 - max(n.z, n.y * step(0.5, facing.y));
    float close = exp(-length((uv - clamp(uv, 0.0, 1.0)) * vec2(1.6, 1.0)) * 34.0);
    c = vec3(0.022, 0.024, 0.027) * (0.6 + 0.4 * n.y) + spill * close * (0.16 + 0.5 * inward);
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
  // the screen down there is the lamp
  vec3 lamp = vec3(bottom.x, bottom.y + 0.8, bottom.z) - world;
  float far = length(world.xz - bottom.xz);
  float pool = 1.0 / (1.0 + far * far * 0.42);
  float light = 0.06 + 1.05 * pool * (0.35 + 0.65 * max(0.0, dot(facing, normalize(lamp)))) + 0.1 * facing.y;
  vec3 c = mix(paper, letters, on) * light + letters * on * 0.22;
  paint = vec4(fog(c, world), 1.0);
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
uniform vec3 pale;
void main() {
  float a = dust > 0.5 ? 0.3 : texture(atlas, uv).r * 0.6;
  if (a * seen < 0.01) discard;
  paint = vec4(pale, a * seen);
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
void main() { paint = vec4(fog(vec3(0.0), world), 1.0); }`,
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
  // light bleeds in the dark
  vec3 glow = textureLod(scene, uv, 3.0).rgb * 0.3 + textureLod(scene, uv, 5.0).rgb * 0.4 + textureLod(scene, uv, 7.0).rgb * 0.3;
  c = 1.0 - (1.0 - c) * (1.0 - glow * 0.5 * (1.0 - 0.7 * glow) * away);
  vec2 q = uv - 0.5;
  c *= 1.0 - dot(q, q) * 0.7 * away;
  paint = vec4(c, 1.0);
}`,
};

// the page further in, which is where you end up
export const INSIDE = {
  vert: `#version 300 es
precision highp float;
uniform vec2 half_, lens, shake;
uniform float near, deep;
out vec2 uv;
void main() {
  uv = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  float z = near + deep;
  gl_Position = vec4(((uv * 2.0 - 1.0) * half_ + shake) * lens, (z * 80.05 - 8.0) / 79.95, z);
}`,
  frag: `#version 300 es
precision highp float;
in vec2 uv;
out vec4 paint;
uniform sampler2D picture;
uniform float bright;
void main() { paint = vec4(texture(picture, vec2(uv.x, 1.0 - uv.y)).rgb * bright, 1.0); }`,
};

// the glass. every piece has a front, a back and sides, and turns around its own middle
export const GLASS = {
  vert: `#version 300 es
precision highp float;
in vec3 point, normal;
in vec2 middle, side;
in vec3 rand;
in float rim;
uniform vec2 half_, lens, shake, hub;
uniform float gone, near;
out vec2 uv, from;
out vec3 n, at;
out float edge;
flat out vec2 lie;
flat out vec3 dice;
flat out float loose, kind;
void main() {
  uv = point.xy / (half_ * 2.0) + 0.5;
  from = point.xy - hub;
  edge = rim;
  lie = side;
  dice = rand;
  // front, side, back, and splinters
  kind = rim < 0.0 ? 3.0 : normal.z > 0.5 ? 0.0 : normal.z < -0.5 ? 2.0 : 1.0;

  float far = length(middle - hub);
  float t = max(0.0, gone - far * 0.2 - rand.z * 0.025);
  loose = t;
  vec2 way = normalize(middle - hub + (rand.xy - 0.5) * 0.05);
  // the middle gets punched in first, so everything tips towards it
  vec3 axis = normalize(vec3(-way.y, way.x, 0.0) + (rand - 0.5) * 1.1);
  float a = t * (1.0 + 6.5 * rand.z * rand.z) * (kind > 2.5 ? 4.0 : 1.0);
  float c = cos(a), s = sin(a);
  vec3 p = vec3(point.xy - middle, point.z);
  p = p * c + cross(axis, p) * s + axis * dot(axis, p) * (1.0 - c);
  n = normal * c + cross(axis, normal) * s + axis * dot(axis, normal) * (1.0 - c);
  p.xy += middle + way * t * (0.22 + 0.95 * rand.x);
  // and then you go past it
  p.z += t * 0.2 + t * t * (0.7 + 1.7 * rand.y) * (kind > 2.5 ? 0.7 : 1.0) - 0.9 * t * exp(-t * 7.0 - far * 5.0);
  at = p;
  p.xy += shake;
  float z = near - p.z;
  gl_Position = vec4(p.xy * lens, (z * 80.05 - 8.0) / 79.95, z);
}`,
  frag: `#version 300 es
precision highp float;
in vec2 uv, from;
in vec3 n, at;
in float edge;
flat in vec2 lie;
flat in vec3 dice;
flat in float loose, kind;
out vec4 paint;
uniform sampler2D picture;
uniform float front, near;
vec3 image(vec2 p, float blur) { return textureLod(picture, vec2(p.x, 1.0 - p.y), blur).rgb; }
void main() {
  vec3 look = normalize(vec3(0.0, 0.0, near) - at);
  vec3 m = normalize(n);
  if (dot(m, look) < 0.0) m = -m;
  float glint = pow(max(0.0, dot(m, normalize(look + normalize(vec3(-0.5, 0.75, 0.5))))), 60.0)
    + 0.6 * pow(max(0.0, dot(m, normalize(look + normalize(vec3(0.8, -0.2, 0.45))))), 90.0);
  float rimlight = pow(1.0 - max(0.0, dot(m, look)), 3.0);
  float free = smoothstep(0.0, 0.06, loose);
  vec3 c;
  if (kind > 2.5) {
    c = vec3(0.5, 0.56, 0.6) * (0.12 + 1.5 * glint + 0.5 * rimlight) + image(uv, 4.0) * 0.6;
    if (loose <= 0.0) discard;
  } else if (kind > 1.5) {
    c = image(uv, 3.0) * 0.16 + vec3(0.7, 0.78, 0.82) * glint * 0.7;
  } else if (kind > 0.5) {
    // you look into the glass from the side
    c = image(uv, 3.0) * 0.75 + vec3(0.1, 0.13, 0.14) + vec3(0.7, 0.8, 0.84) * (glint + 0.25 * rimlight);
  } else {
    // the cracks haven't arrived everywhere yet
    float open = 1.0 - smoothstep(front - 0.05, front, length(from));
    // a piece that sits a bit crooked shows a bit of something else
    vec2 bend = (dice.xy - 0.5) * 0.013 * open + m.xy * 0.03 * free;
    float w = fwidth(edge);
    c = textureGrad(picture, vec2(uv.x + bend.x, 1.0 - uv.y - bend.y), dFdx(uv), dFdy(uv)).rgb;
    c *= 1.0 + (dice.z - 0.5) * 0.3 * open;
    // the screen loses power
    c *= mix(1.0, 0.62, smoothstep(0.0, 0.45, loose));
    // the punch leaves a bruise
    c *= 1.0 - 0.55 * open * exp(-dot(from, from) * 160.0);
    // a crack has a lit side and a side in the shade
    float wide = 0.0007 + 0.0022 * dice.y * dice.y;
    float line = (1.0 - smoothstep(wide, wide + w * 1.2, edge)) * open;
    float lit = dot(lie, vec2(-0.55, 0.83));
    vec3 crack = lit > 0.0 ? c * 0.6 + vec3(0.62, 0.7, 0.74) * (0.25 + 0.75 * lit) : c * 0.12;
    c = mix(c, crack, line * (0.45 + 0.55 * dice.x));
    c += vec3(0.75, 0.84, 0.88) * (glint * 0.85 + rimlight * 0.2) * free;
  }
  paint = vec4(c, 1.0);
}`,
};
