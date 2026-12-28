import { CRACK, DETACH, FALL, HIT, HUSH, SLAM } from "./timeline";

// like the fight, all of it is made on the spot

export function startSound() {
  const audio = new AudioContext();
  void audio.resume();

  const out = audio.createGain();
  out.gain.value = 0.5;
  const squeeze = audio.createDynamicsCompressor();
  out.connect(squeeze).connect(audio.destination);

  const noise = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate);
  noise.getChannelData(0).forEach((_, i, a) => (a[i] = Math.random() * 2 - 1));

  // a room the size of a cathedral
  const long = audio.sampleRate * 3.6;
  const echo = audio.createBuffer(2, long, audio.sampleRate);
  for (const side of [0, 1])
    echo
      .getChannelData(side)
      .forEach((_, i, a) => (a[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / long, 3.2)));
  const room = audio.createConvolver();
  room.buffer = echo;
  const wet = audio.createGain();
  wet.gain.value = 0.7;
  room.connect(wet).connect(out);
  const both = audio.createGain();
  both.connect(out);
  both.connect(room);

  const loops: AudioScheduledSourceNode[] = [];
  const gain = (into: AudioNode | AudioParam, points: [number, number][]) => {
    const g = audio.createGain();
    g.gain.setValueAtTime(points[0][1], zero);
    for (const [t, v] of points) g.gain.linearRampToValueAtTime(v, zero + t);
    g.connect(into as AudioNode);
    return g;
  };
  const osc = (type: OscillatorType, hz: number, from: number, to: number, into: AudioNode) => {
    const o = audio.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(hz, zero + from);
    o.connect(into);
    o.start(zero + from);
    o.stop(zero + to);
    loops.push(o);
    return o;
  };
  const hiss = (from: number, to: number, into: AudioNode) => {
    const n = audio.createBufferSource();
    n.buffer = noise;
    n.loop = true;
    n.connect(into);
    n.start(zero + from, Math.random());
    n.stop(zero + to);
    loops.push(n);
  };
  const filter = (type: BiquadFilterType, hz: number, q: number, into: AudioNode) => {
    const f = audio.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(hz, zero);
    f.Q.value = q;
    f.connect(into);
    return f;
  };

  let zero = 0;

  function thump(at: number, loud: number, hz: number, length: number) {
    const g = gain(both, [
      [0, 0],
      [at, 0],
      [at + 0.008, loud],
      [at + length * 0.35, loud * 0.35],
      [at + length, 0],
    ]);
    osc("sine", hz, at, at + length, g).frequency.exponentialRampToValueAtTime(
      hz * 0.36,
      zero + at + length * 0.6,
    );
  }

  return {
    /** the moment everything is ready and the picture starts moving */
    begin() {
      zero = audio.currentTime + 0.02;

      // the screen coming loose
      thump(0.12, 0.9, 150, 0.35);
      hiss(
        0.12,
        0.2,
        filter(
          "highpass",
          1800,
          0.7,
          gain(both, [
            [0, 0],
            [0.12, 0.35],
            [0.2, 0],
          ]),
        ),
      );

      // two chords, one for the wall and a lower one for the fall
      for (const [notes, from, to, loud] of [
        [[55, 82.4, 110, 164.8, 246.9, 329.6], DETACH, FALL + 0.9, 0.055],
        [[43.7, 65.4, 87.3, 130.8, 207.7, 261.6], FALL - 0.2, HUSH + 0.15, 0.075],
      ] as [number[], number, number, number][]) {
        const g = gain(both, [
          [0, 0],
          [from, 0],
          [to - 1.2, loud],
          [to, 0],
        ]);
        const f = filter("lowpass", 180, 0.8, g);
        f.frequency.setValueAtTime(180, zero + from);
        f.frequency.exponentialRampToValueAtTime(2600, zero + to - 0.6);
        for (const hz of notes)
          for (const off of [-5, 4]) osc("sawtooth", hz, from, to + 0.1, f).detune.value = off;
      }

      // wind, and the rows of screens chopping it up as they go past
      const chop = gain(both, [[0, 1]]);
      const depth = gain(chop.gain, [
        [0, 0],
        [FALL + 1, 0],
        [FALL + 3, 0.5],
        [HUSH - 0.7, 0.5],
        [HUSH, 0],
      ]);
      const rate = osc("sine", 0.5, FALL, HUSH, depth);
      rate.frequency.setValueAtTime(1, zero + FALL);
      rate.frequency.linearRampToValueAtTime(13.6, zero + FALL + 3.2);
      rate.frequency.linearRampToValueAtTime(1, zero + HUSH);
      const wind = gain(chop, [
        [0, 0],
        [DETACH, 0],
        [FALL, 0.05],
        [FALL + 3.2, 0.42],
        [HUSH - 0.75, 0.46],
        [HUSH, 0.012],
        [SLAM, 0.012],
        [HIT, 0.6],
        [HIT + 0.02, 0],
      ]);
      const air = filter("bandpass", 260, 0.8, wind);
      air.frequency.setValueAtTime(260, zero + FALL - 0.5);
      air.frequency.linearRampToValueAtTime(1500, zero + FALL + 3.2);
      air.frequency.setValueAtTime(1500, zero + HUSH - 0.75);
      air.frequency.linearRampToValueAtTime(320, zero + HUSH);
      air.frequency.setValueAtTime(320, zero + SLAM);
      air.frequency.exponentialRampToValueAtTime(3800, zero + HIT);
      hiss(0, HIT + 0.05, air);

      // a tone that keeps falling and never gets there: every voice drops an octave and hands over
      const drop = gain(both, [
        [0, 0],
        [FALL, 0],
        [FALL + 2.2, 0.075],
        [HUSH - 0.6, 0.085],
        [HUSH - 0.1, 0],
      ]);
      const voices = 6;
      const lap = 9;
      for (let v = 0; v < voices; v++) {
        const o = osc("sine", 1, FALL, HUSH, drop);
        const g = audio.createGain();
        o.disconnect();
        o.connect(g).connect(drop);
        const steps = 60;
        const hz = new Float32Array(steps);
        const loud = new Float32Array(steps);
        for (let i = 0; i < steps; i++) {
          const where = (v + ((i / (steps - 1)) * (HUSH - FALL)) / (lap / voices)) % voices;
          hz[i] = 1760 * 2 ** -where;
          loud[i] = Math.sin((where / voices) * Math.PI) ** 2;
        }
        // jumping back up happens while it's silent
        o.frequency.setValueCurveAtTime(hz, zero + FALL, HUSH - FALL);
        g.gain.setValueCurveAtTime(loud, zero + FALL, HUSH - FALL);
      }

      // almost nothing, and a heart
      const ring = gain(both, [
        [0, 0],
        [HUSH - 0.1, 0],
        [HUSH + 0.3, 0.018],
        [SLAM, 0.03],
        [HIT, 0],
      ]);
      osc("sine", 1244.5, HUSH - 0.1, HIT, ring);
      for (const t of [HUSH + 0.28, HUSH + 0.5, HUSH + 1.08, HUSH + 1.3]) thump(t, 0.5, 78, 0.3);

      // the floor
      thump(HIT, 1.5, 120, 1.6);
      thump(HIT + 0.01, 0.9, 320, 0.3);
      hiss(
        HIT,
        HIT + 0.9,
        filter(
          "lowpass",
          1400,
          0.5,
          gain(both, [
            [0, 0],
            [HIT, 0],
            [HIT + 0.005, 0.8],
            [HIT + 0.12, 0.22],
            [HIT + 0.9, 0],
          ]),
        ),
      );
      const splinter = HIT + CRACK;
      hiss(
        HIT,
        HIT + 0.7,
        filter(
          "highpass",
          4200,
          0.6,
          gain(both, [
            [0, 0],
            [HIT, 0.5],
            [HIT + 0.05, 0.1],
            [splinter, 0.1],
            [splinter + 0.01, 0.6],
            [HIT + 0.7, 0],
          ]),
        ),
      );
      for (let i = 0; i < 46; i++) {
        const at = splinter + Math.random() ** 1.8 * 1.25;
        const length = 0.06 + Math.random() * 0.22;
        const g = gain(both, [
          [0, 0],
          [at, 0],
          [at + 0.002, 0.03 + Math.random() * 0.07],
          [at + length, 0],
        ]);
        osc(i % 3 ? "sine" : "triangle", 2200 + Math.random() * 7000, at, at + length, g);
      }
    },
    /** `now` for when somebody skips it */
    stop(now: boolean) {
      out.gain.setTargetAtTime(0, audio.currentTime + (now ? 0 : 0.8), now ? 0.05 : 0.5);
      setTimeout(() => void audio.close(), now ? 400 : 3500);
    },
  };
}
