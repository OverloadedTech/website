import { useEffect, useRef, useState } from "preact/hooks";
import { closeWindow, front, useOs, type Win } from "../state";

// DOOM compiled to WebAssembly, see doom/ for how. the engine and the shareware episode are both
// in public/doom, nothing comes from anywhere else

interface Engine {
  memory: WebAssembly.Memory;
  _initialize(): void;
  wad(size: number): number;
  start(rate: number): void;
  restore(slot: number, size: number): number;
  tic(): number;
  mix(frames: number): number;
  key(code: number, down: number): void;
}

const W = 320;
const H = 200;
const TIC = 1000 / 35;

const KEYS: Record<string, number> = {
  ArrowUp: 0xad,
  ArrowDown: 0xaf,
  ArrowLeft: 0xac,
  ArrowRight: 0xae,
  Comma: 0xa0,
  Period: 0xa1,
  ControlLeft: 0xa3,
  ControlRight: 0xa3,
  KeyF: 0xa3,
  Space: 0xa2,
  ShiftLeft: 0xb6,
  ShiftRight: 0xb6,
  AltLeft: 0xb8,
  AltRight: 0xb8,
  Escape: 27,
  Enter: 13,
  Tab: 9,
  Backspace: 0x7f,
  // the browser keeps F5, F11 and F12
  ...Object.fromEntries([1, 2, 3, 4, 6, 7, 8, 9, 10].map((n) => [`F${n}`, 0xba + n])),
};

// saved games survive closing the window, but not a reload. like everything else in here
const saves = new Map<number, Uint8Array>();

async function load(rate: number, quit: (message: string) => void) {
  const [wasm, wad] = await Promise.all(
    ["doom.wasm", "doom1.wad"].map(async (file) => {
      const r = await fetch(`/doom/${file}`);
      if (!r.ok) throw new Error(`couldn't load ${file} (${r.status})`);
      return r.arrayBuffer();
    }),
  );

  let game: Engine;
  // the memory moves when it grows, so always look it up again
  const bytes = (at: number, length: number) => new Uint8Array(game.memory.buffer, at, length);
  const { instance } = await WebAssembly.instantiate(wasm, {
    page: {
      quit: (at: number, length: number) => quit(new TextDecoder().decode(bytes(at, length))),
      saved: (slot: number, at: number, length: number) =>
        saves.set(slot, bytes(at, length).slice()),
    },
    // it asks for a terminal and a disk, the answer is always "bad file descriptor"
    wasi_snapshot_preview1: new Proxy({}, { get: () => () => 8 }),
  });
  game = instance.exports as unknown as Engine;
  game._initialize();
  const at = game.wad(wad.byteLength);
  bytes(at, wad.byteLength).set(new Uint8Array(wad));
  game.start(rate);
  for (const [slot, data] of saves) {
    const at = game.restore(slot, data.length);
    bytes(at, data.length).set(data);
  }
  return game;
}

function Game({ win, audio }: { win: Win; audio: AudioContext }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const game = useRef<Engine | null>(null);
  const held = useRef(new Map<string, number[]>());
  const [note, setNote] = useState("loading, it's about 5 MB");
  const inFront = useOs((s) => front(s) === win.id);

  useEffect(() => {
    if (inFront) canvas.current?.focus();
  }, [inFront]);

  useEffect(() => {
    let raf = 0;
    let over = false;
    const stop = (message: string) => {
      over = true;
      if (message) setNote(message);
      else closeWindow(win.id);
    };

    load(audio.sampleRate, stop)
      .then((engine) => {
        if (over) return;
        game.current = engine;
        setNote("");
        const g = canvas.current!.getContext("2d")!;
        const image = g.createImageData(W, H);
        let last = performance.now();
        let due = 0;
        let queued = 0;

        const sound = () => {
          if (audio.state !== "running") return;
          const n = 512;
          if (queued < audio.currentTime) queued = audio.currentTime + 0.03;
          while (queued < audio.currentTime + 0.09) {
            const at = engine.mix(n);
            const samples = new Float32Array(engine.memory.buffer, at, n * 2).slice();
            const buffer = audio.createBuffer(2, n, audio.sampleRate);
            buffer.copyToChannel(samples.subarray(0, n), 0);
            buffer.copyToChannel(samples.subarray(n), 1);
            const source = audio.createBufferSource();
            source.buffer = buffer;
            source.connect(audio.destination);
            source.start(queued);
            queued += n / audio.sampleRate;
          }
        };

        const frame = (now: number) => {
          if (over) return;
          due += Math.min(now - last, 100);
          last = now;
          try {
            let at = 0;
            for (; due >= TIC; due -= TIC) at = engine.tic();
            if (at) {
              image.data.set(new Uint8Array(engine.memory.buffer, at, W * H * 4));
              g.putImageData(image, 0, 0);
            }
            sound();
          } catch (e) {
            // quitting also ends up here, stop() has already dealt with it
            if (!over) stop(`it crashed: ${e}`);
            return;
          }
          raf = requestAnimationFrame(frame);
        };
        raf = requestAnimationFrame(frame);
      })
      .catch((e) => {
        if (!over) stop(e instanceof Error ? e.message : String(e));
      });

    return () => {
      over = true;
      cancelAnimationFrame(raf);
      void audio.close();
    };
  }, []);

  const press = (e: KeyboardEvent) => {
    if (e.metaKey || !game.current) return;
    const codes = [];
    if (KEYS[e.code]) codes.push(KEYS[e.code]);
    // cheats, y/n and names for saved games
    if (/^[ -~]$/.test(e.key)) codes.push(e.key.toLowerCase().charCodeAt(0));
    if (!codes.length) return;
    e.preventDefault();
    if (held.current.has(e.code)) return;
    held.current.set(e.code, codes);
    for (const code of codes) game.current.key(code, 1);
  };
  const release = (code: string) => {
    for (const key of held.current.get(code) ?? []) game.current?.key(key, 0);
    held.current.delete(code);
  };

  return (
    <div class="doom">
      <canvas
        ref={canvas}
        width={W}
        height={H}
        tabIndex={0}
        aria-label="DOOM"
        onKeyDown={press}
        onKeyUp={(e) => release(e.code)}
        onBlur={() => [...held.current.keys()].forEach(release)}
      />
      {note && <p>{note}</p>}
    </div>
  );
}

export function Doom({ win }: { win: Win }) {
  const [audio, setAudio] = useState<AudioContext>();
  if (audio) return <Game win={win} audio={audio} />;
  return (
    <div class="pad">
      <p>DOOM (shareware, 1993). Runs in your browser, inside this window.</p>
      <p class="small">
        arrows to move, ctrl or F to fire, space to use, shift to run, esc for the menu
      </p>
      {/* browsers only allow sound that starts with a click */}
      <p>
        <button class="btn" onClick={() => setAudio(new AudioContext())}>
          start doom
        </button>
      </p>
      <p class="small">
        the engine is free software (GPL),{" "}
        <a href="/doom/source.tar.gz" download>
          here's the source
        </a>
      </p>
    </div>
  );
}
