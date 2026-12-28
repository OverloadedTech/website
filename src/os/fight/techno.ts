// 150 BPM, made from oscillators and noise as it goes, no samples

export const BEAT = 60 / 150;
const STEP = BEAT / 4;
const LOUD = 0.42;

// semitones above F, 16 steps, null is a rest
const RIFF = [0, null, 0, null, 0, null, 3, null, 0, null, 0, 1, null, 0, null, 12];

export interface Techno {
  /** beats since it started, with decimals */
  beat(): number;
  /** how hard each part is hitting right now, 0 to 1 */
  levels(): { kick: number; mid: number; high: number };
  /** 1 to 4, more of it every time */
  intensity: number;
  /** nothing for this many beats, then everything again */
  cut(beats: number): void;
  shot(weapon: number): void;
  quack(evil: boolean): void;
  thud(): void;
  mute(on: boolean): void;
  stop(): void;
}

export function startTechno(): Techno {
  const audio = new AudioContext();
  void audio.resume();
  const now = () => performance.now() / 1000;
  const start = now() + 0.15;
  let step = 0;
  let silentUntil = 0;
  let intensity = 1;
  let over = false;

  const out = audio.createGain();
  out.gain.value = LOUD;
  const tone = audio.createBiquadFilter();
  tone.type = "lowpass";
  tone.frequency.value = 20000;
  const squeeze = audio.createDynamicsCompressor();
  out.connect(tone).connect(squeeze).connect(audio.destination);

  // everything but the kick goes through here and makes room for it
  const pump = audio.createGain();
  pump.connect(out);

  const drive = (amount: number) => {
    const shaper = audio.createWaveShaper();
    shaper.curve = Float32Array.from({ length: 1024 }, (_, i) => Math.tanh((i / 512 - 1) * amount));
    return shaper;
  };
  const dirt = drive(5);
  dirt.connect(out);

  const noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
  noise.getChannelData(0).forEach((_, i, a) => (a[i] = Math.random() * 2 - 1));

  const hit = (at: number, peak: number, length: number) => {
    const g = audio.createGain();
    g.gain.setValueAtTime(peak, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + length);
    return g;
  };

  function osc(
    type: OscillatorType,
    at: number,
    from: number,
    to: number,
    slide: number,
    peak: number,
    length: number,
    into: AudioNode,
  ) {
    const o = audio.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, at);
    o.frequency.exponentialRampToValueAtTime(to, at + slide);
    o.connect(hit(at, peak, length)).connect(into);
    o.start(at);
    o.stop(at + length + 0.02);
  }

  function hiss(
    at: number,
    type: BiquadFilterType,
    hz: number,
    peak: number,
    length: number,
    into: AudioNode,
  ) {
    const n = audio.createBufferSource();
    n.buffer = noise;
    const f = audio.createBiquadFilter();
    f.type = type;
    f.frequency.value = hz;
    n.connect(f)
      .connect(hit(at, peak, length))
      .connect(into);
    n.start(at, Math.random() * 0.5);
    n.stop(at + length + 0.02);
  }

  function kick(at: number) {
    osc("sine", at, 210, 47, 0.075, 0.9, 0.34, dirt);
    hiss(at, "highpass", 2500, 0.6, 0.012, out);
    pump.gain.setValueAtTime(0.15, at);
    pump.gain.linearRampToValueAtTime(1, at + BEAT * 0.7);
  }

  function stab(at: number, semitone: number) {
    const hz = 87.3 * 2 ** (semitone / 12);
    const f = audio.createBiquadFilter();
    f.type = "lowpass";
    f.Q.value = 14;
    f.frequency.setValueAtTime(500 + intensity * 900, at);
    f.frequency.exponentialRampToValueAtTime(160, at + 0.16);
    f.connect(pump);
    osc("sawtooth", at, hz, hz, 0.01, 0.6, 0.17, f);
    osc("sawtooth", at, hz * 1.008, hz * 1.008, 0.01, 0.6, 0.17, f);
  }

  function play(n: number, at: number) {
    const s = n % 4;
    if (s === 0) kick(at);
    // the rumble between two kicks
    else osc("sine", at, 52, 44, 0.08, 0.34, 0.1, pump);
    if (n < 16) return;
    if (s === 2) hiss(at, "highpass", 7500, 1, 0.07, pump);
    if (intensity >= 2 && RIFF[n % 16] !== null) stab(at, RIFF[n % 16]!);
    if (intensity >= 3 && n % 8 === 4) hiss(at, "bandpass", 1700, 1.4, 0.14, out);
    if (intensity >= 4) hiss(at, "highpass", 9500, s === 0 ? 0.15 : 0.5, 0.035, pump);
  }

  const timer = setInterval(() => {
    const t = now();
    // after a background tab wakes up
    while (start + step * STEP < t - 0.05) step++;
    while (start + step * STEP < t + 0.12) {
      const at = audio.currentTime + Math.max(0, start + step * STEP - t);
      if (audio.state === "running" && step >= silentUntil) play(step, at);
      step++;
    }
  }, 25);

  const soon = () => audio.currentTime + 0.005;
  const beat = () => (now() - start) / BEAT;

  return {
    beat,
    levels() {
      const b = beat();
      if (over || b < 0 || b * 4 < silentUntil) return { kick: 0, mid: 0, high: 0 };
      const s = Math.floor(b * 4);
      const inStep = (b * 4) % 1;
      const loud = b >= 4;
      return {
        kick: Math.exp(-(b % 1) * 5),
        mid: loud && intensity >= 2 && RIFF[s % 16] !== null ? Math.exp(-inStep * 1.6) : 0.08,
        high: loud && (s % 4 === 2 || intensity >= 4) ? Math.exp(-inStep * 3) : 0.05,
      };
    },
    get intensity() {
      return intensity;
    },
    set intensity(n) {
      intensity = Math.min(4, n);
    },
    cut(beats) {
      silentUntil = Math.ceil(beat() + beats) * 4;
    },
    shot(weapon) {
      const at = soon();
      if (weapon === 0) osc("square", at, 900, 90, 0.09, 0.22, 0.12, dirt);
      if (weapon === 1) osc("sawtooth", at, 220, 60, 0.25, 0.3, 0.3, dirt);
      if (weapon === 2) hiss(at, "lowpass", 2600, 0.9, 0.3, dirt);
      if (weapon === 3) osc("sawtooth", at, 1200, 30, 0.7, 0.35, 0.8, dirt);
      hiss(at, "bandpass", 1200, 0.4, 0.08, out);
    },
    quack(evil) {
      const at = soon();
      const hz = evil ? 150 : 330;
      for (const formant of [950, 1900]) {
        const f = audio.createBiquadFilter();
        f.type = "bandpass";
        f.Q.value = 5;
        f.frequency.value = formant * (evil ? 0.7 : 1);
        f.connect(out);
        osc("sawtooth", at, hz * 1.15, hz * 0.8, 0.16, 1.1, 0.2, f);
      }
    },
    thud() {
      osc("sine", soon(), 130, 38, 0.15, 0.9, 0.3, dirt);
      hiss(soon(), "lowpass", 900, 0.7, 0.18, out);
    },
    mute(on) {
      out.gain.setTargetAtTime(on ? 0 : LOUD, audio.currentTime, 0.02);
    },
    // like closing the door of the club
    stop() {
      if (over) return;
      over = true;
      tone.frequency.setTargetAtTime(90, audio.currentTime, 0.25);
      out.gain.setTargetAtTime(0, audio.currentTime + 0.5, 0.25);
      setTimeout(() => {
        clearInterval(timer);
        void audio.close();
      }, 1800);
    },
  };
}
