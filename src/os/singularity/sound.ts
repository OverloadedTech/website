import { CRACK, DETACH, END, FALL, HIT, HUSH, SLAM } from "./timeline";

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

      // the hit
      thump(HIT, 1.5, 120, 1.9);
      thump(HIT + 0.01, 0.9, 320, 0.3);
      hiss(
        HIT,
        HIT + 0.5,
        filter(
          "lowpass",
          1100,
          0.5,
          gain(both, [
            [0, 0],
            [HIT, 0],
            [HIT + 0.005, 0.8],
            [HIT + 0.1, 0.2],
            [HIT + 0.5, 0],
          ]),
        ),
      );

      // cracks running to the edges, closer and closer together
      const broken = HIT + CRACK;
      const snap = (at: number, loud: number, hz: number) => {
        const g = gain(both, [
          [0, 0],
          [at, 0],
          [at + 0.001, loud],
          [at + 0.014, 0],
        ]);
        hiss(at, at + 0.02, filter("bandpass", hz, 1.2, g));
      };
      for (let i = 0; i < 16; i++)
        snap(HIT + 0.012 + CRACK * Math.sqrt(i / 16), 0.5 + Math.random(), 2200 + i * 260);

      // it gives way
      hiss(
        broken,
        broken + 0.5,
        filter(
          "highpass",
          3600,
          0.6,
          gain(both, [
            [0, 0],
            [broken, 0],
            [broken + 0.004, 0.7],
            [broken + 0.09, 0.16],
            [broken + 0.5, 0],
          ]),
        ),
      );
      thump(broken, 0.8, 90, 1.1);

      // slow motion: pieces of glass that ring, lower and longer than they should
      const rush = broken + 0.62;
      for (let i = 0; i < 40; i++) {
        const slow = i < 26;
        const at = slow ? broken + 0.03 + Math.random() * 0.62 : rush + Math.random() * 0.8;
        const length = slow ? 0.3 + Math.random() * 0.5 : 0.05 + Math.random() * 0.12;
        const hz = (slow ? 900 : 2600) + Math.random() ** 1.5 * (slow ? 3200 : 6500);
        const g = gain(both, [
          [0, 0],
          [at, 0],
          [at + 0.003, 0.02 + Math.random() * 0.05],
          [at + length * 0.3, 0.012],
          [at + length, 0],
        ]);
        const ring = osc(i % 3 ? "sine" : "triangle", hz, at, at + length, g);
        if (slow) ring.frequency.linearRampToValueAtTime(hz * 0.94, zero + at + length);
      }

      // and through, with the air rushing past until the page is there
      const past = gain(both, [
        [0, 0],
        [broken + 0.3, 0],
        [rush + 0.45, 0.5],
        [END - 0.32, 0.3],
        [END - 0.04, 0],
      ]);
      const air2 = filter("bandpass", 300, 0.7, past);
      air2.frequency.setValueAtTime(300, zero + broken + 0.3);
      air2.frequency.exponentialRampToValueAtTime(2600, zero + rush + 0.45);
      air2.frequency.exponentialRampToValueAtTime(260, zero + END - 0.04);
      hiss(broken + 0.3, END, air2);
      thump(END - 0.12, 0.6, 72, 0.5);
    },
    /** `now` for when somebody skips it */
    stop(now: boolean) {
      out.gain.setTargetAtTime(0, audio.currentTime + (now ? 0 : 0.8), now ? 0.05 : 0.5);
      setTimeout(() => void audio.close(), now ? 400 : 3500);
    },
  };
}
