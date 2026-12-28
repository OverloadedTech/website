// where the camera is at every moment. one screen is 1 high, and at NEAR it fills the view exactly,
// which is why you can't tell where the page ends and this begins

export const FOV = (50 * Math.PI) / 180;
export const NEAR = 0.5 / Math.tan(FOV / 2);

export const DETACH = 0.45;
export const FALL = 5.2;
export const HUSH = 10.4;
export const SLAM = 11.9;
/** how long the cracks take to get everywhere */
export const CRACK = 0.17;
export const SHATTER = 1.7;

const FAR = 7.6;
const TOP_SPEED = 15;
const SLOW = 1.1;

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const between = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
export const smooth = (t: number, a: number, b: number) => {
  const x = between(t, a, b);
  return x * x * x * (x * (x * 6 - 15) + 10);
};

function speed(t: number) {
  if (t < FALL) return 0;
  if (t < SLAM) {
    const fast = TOP_SPEED * Math.pow(between(t, FALL, FALL + 3.2), 1.6);
    return fast + (SLOW - fast) * smooth(t, HUSH - 0.75, HUSH);
  }
  return SLOW + Math.pow((t - SLAM) * 9, 2.2);
}

// how far down it has gone by then, added up in small steps
const STEP = 1 / 240;
const fallen: number[] = [0];
for (let i = 1; i * STEP <= SLAM + 2; i++) fallen.push(fallen[i - 1] + speed(i * STEP) * STEP);
const depth = (t: number) => {
  const i = Math.max(0, Math.min(fallen.length - 2, Math.floor(t / STEP)));
  return fallen[i] + (fallen[i + 1] - fallen[i]) * (t / STEP - i);
};

const RISE = 0.9;
/** the ground, 2.7 below where everything goes quiet and slow for the last time */
export const GROUND = RISE - depth(SLAM) - 2.7;
/** in front of the wall, where the screen in the ground is */
export const LANDING = 2.9;
export const HIT = (() => {
  let i = Math.floor(SLAM / STEP);
  while (RISE - fallen[i] > GROUND + NEAR && i < fallen.length - 1) i++;
  return i * STEP;
})();
export const END = HIT + CRACK + SHATTER;

// time after the glass gives way: a hit, slow motion to look at it, and then through
const pace = (t: number) =>
  1.5 + (0.17 - 1.5) * smooth(t, 0.02, 0.16) + 1.55 * smooth(t, 0.62, 1.12);
const passed: number[] = [0];
for (let i = 1; i * STEP <= SHATTER + 0.1; i++) passed.push(passed[i - 1] + pace(i * STEP) * STEP);

/** `since` it hit the screen */
export function crash(since: number) {
  const t = Math.max(0, since - CRACK);
  const gone = passed[Math.min(passed.length - 1, Math.floor(t / STEP))];
  const way = clamp(gone / passed[Math.floor((SHATTER - 0.06) / STEP)]);
  const hurt = Math.exp(-since * 11);
  return {
    gone,
    /** how far the cracks are from where it hit */
    front: since < CRACK ? 0.03 + 2.2 * (since / CRACK) ** 1.4 : 99,
    /** how much further in the page still is */
    deep: 2.6 * (1 - way) ** 2.4,
    bright: 0.4 + 0.6 * way ** 1.5,
    away: 1 - smooth(way, 0.55, 1),
    smear: 0.035 * clamp((pace(t) - 0.4) / 1.2) * clamp(t * 20) * (1 - way),
    /** the hit pushes everything a bit closer, that also hides the edges while it shakes */
    near: NEAR * (1 - 0.04 * hurt),
    shake: [Math.sin(since * 97) * 0.014 * hurt, Math.cos(since * 83) * 0.014 * hurt],
  };
}

export function camera(t: number) {
  const back = smooth(t, DETACH, 4.9);
  const level = smooth(t, HUSH - 1.5, HUSH);
  const down = Math.min(t, HIT);
  const jolt = t > 0.12 ? Math.exp(-(t - 0.12) * 14) * 0.012 : 0;
  const v = speed(down);
  const wobble = clamp(v / TOP_SPEED) * (1 - level) + (t > SLAM ? (t - SLAM) * 0.6 : 0);
  const near = smooth(t, FALL - 0.6, FALL + 1.8);
  const closest = 1.9 + (LANDING - 1.9) * level;
  return {
    x: Math.sin(t * 0.7) * 0.5 * back * (1 - level) + Math.sin(t * 41) * 0.012 * wobble,
    y: down >= HIT ? GROUND + NEAR : RISE * smooth(t, 1.5, 4.9) - depth(down),
    z:
      NEAR +
      jolt +
      (FAR - NEAR) * back * (1 - near) +
      (closest - NEAR) * near +
      Math.sin(t * 37) * 0.012 * wobble,
    // 0 looks at the wall, a quarter turn looks straight down
    pitch: 1.12 * smooth(t, FALL - 0.5, FALL + 1.7) + (Math.PI / 2 - 1.12) * level,
    roll: Math.PI * 2 * smooth(t, FALL + 1.2, HUSH) + Math.sin(t * 0.5) * 0.05 * back * (1 - near),
    yaw: Math.sin(t * 0.55) * 0.13 * back * (1 - near),
    speed: clamp(v / TOP_SPEED),
    away: smooth(t, DETACH, 2.2) * (1 - smooth(t, SLAM, HIT - 0.02)),
  };
}
