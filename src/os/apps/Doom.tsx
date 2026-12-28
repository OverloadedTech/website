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
  mouse(buttons: number, dx: number): void;
  mode(): number;
}

const W = 320;
const H = 200;
const TIC = 1000 / 35;

// what mode() answers
const MENU = 1;
const TYPING = 2;

const UP = 0xad;
const DOWN = 0xaf;
const LEFT = 0xac;
const RIGHT = 0xae;

const KEYS: Record<string, number> = {
  KeyW: UP,
  KeyS: DOWN,
  KeyA: 0xa0,
  KeyD: 0xa1,
  KeyE: 0xa2,
  ArrowUp: UP,
  ArrowDown: DOWN,
  ArrowLeft: LEFT,
  ArrowRight: RIGHT,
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

const IN_MENU: Record<string, number> = { KeyW: UP, KeyS: DOWN, KeyA: LEFT, KeyD: RIGHT };

const TOUCH = matchMedia("(pointer: coarse)").matches;
const CONTROLS = TOUCH
  ? "the pad walks and turns. fire also picks things in the menu"
  : "WASD to move, mouse or arrows to turn, click or F to fire, E to open doors, shift to run, esc for the menu";

// fingers don't have an esc key
const BUTTONS = ["fire", "open", "menu"] as const;
type Button = (typeof BUTTONS)[number];
const codeOf = (b: Button, menu: boolean) =>
  b === "menu" ? 27 : b === "open" ? 0xa2 : menu ? 13 : 0xa3;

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

function Fingers({ press }: { press: (id: string, codes: number[]) => void }) {
  const [pushed, setPushed] = useState<number[]>([]);

  // one pad for all of it, so a thumb can slide from forward to forward and left
  const steer = (e: PointerEvent) => {
    const pad = e.currentTarget as HTMLElement;
    if (e.type === "pointerdown") pad.setPointerCapture(e.pointerId);
    else if (e.type === "pointermove" && !pad.hasPointerCapture(e.pointerId)) return;
    const r = pad.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 2 - 1;
    const y = ((e.clientY - r.top) / r.height) * 2 - 1;
    const up = e.type === "pointerup" || e.type === "pointercancel";
    const codes = up
      ? []
      : [
          ...(y < -0.28 ? [UP] : y > 0.28 ? [DOWN] : []),
          ...(x < -0.28 ? [LEFT] : x > 0.28 ? [RIGHT] : []),
        ];
    setPushed(codes);
    press("pad", codes);
  };

  return (
    <div class="fingers" onContextMenu={(e) => e.preventDefault()}>
      <div
        class="pad4"
        onPointerDown={steer}
        onPointerMove={steer}
        onPointerUp={steer}
        onPointerCancel={steer}
      >
        {[UP, LEFT, RIGHT, DOWN].map((code, i) => (
          <i key={code} class={`${"ulrd"[i]}${pushed.includes(code) ? " on" : ""}`} />
        ))}
      </div>
      <div class="keys">
        {BUTTONS.map((b) => {
          const letGo = () => press(b, []);
          return (
            <button
              key={b}
              class={b}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                press(b, [codeOf(b, false)]);
              }}
              onPointerUp={letGo}
              onPointerCancel={letGo}
            >
              {b}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function Doom({ win }: { win: Win }) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [note, setNote] = useState("loading, it's about 5 MB");
  const [playing, setPlaying] = useState(false);
  const inFront = useOs((s) => front(s) === win.id);

  // the game gets every key until you click on something else
  const [listening, setListening] = useState(true);
  const live = useRef(true);
  const touch = useRef<(id: string, codes: number[]) => void>(() => {});
  live.current = listening;

  useEffect(() => setListening(inFront), [inFront]);

  useEffect(() => {
    if (listening) (document.activeElement as HTMLElement | null)?.blur();
    else if (document.pointerLockElement === canvas.current) document.exitPointerLock();
  }, [listening]);

  useEffect(() => {
    const el = canvas.current!;
    const audio = new AudioContext();
    const held = new Map<string, number[]>();
    let game: Engine | undefined;
    let raf = 0;
    let over = false;
    let turned = 0;
    let button = 0;
    let canLock = true;
    let escaped = 0;

    const stop = (message: string) => {
      over = true;
      if (message) setNote(message);
      else closeWindow(win.id);
    };
    const locked = () => document.pointerLockElement === el;

    const release = (code: string) => {
      for (const key of held.get(code) ?? []) game?.key(key, 0);
      held.delete(code);
    };
    const releaseAll = () => {
      [...held.keys()].forEach(release);
      button = 0;
    };

    const codesFor = (e: KeyboardEvent) => {
      // cheats, y/n and names for saved games
      const typed = /^[ -~]$/.test(e.key) ? [e.key.toLowerCase().charCodeAt(0)] : [];
      const mode = game!.mode();
      if (mode === TYPING && typed.length) return typed;
      if (mode === MENU && IN_MENU[e.code]) return [IN_MENU[e.code]];
      return KEYS[e.code] ? [KEYS[e.code], ...typed] : typed;
    };

    // what a finger is holding right now, nothing when it's gone
    touch.current = (id, codes) => {
      if (!game) return;
      const before = held.get(id) ?? [];
      const menu = game.mode() !== 0;
      const now = id === "fire" && codes.length ? [codeOf("fire", menu)] : codes;
      if (id === "fire" && before.length && now.length) return;
      for (const c of before) if (!now.includes(c)) game.key(c, 0);
      for (const c of now) if (!before.includes(c)) game.key(c, 1);
      if (now.length) held.set(id, now);
      else held.delete(id);
      if (!now.length) return;
      setPlaying(true);
      if (audio.state === "suspended") void audio.resume();
    };

    const onDown = (e: KeyboardEvent) => {
      if (!live.current || !game || e.metaKey) return;
      const codes = codesFor(e);
      if (!codes.length) return;
      e.preventDefault();
      e.stopPropagation();
      if (audio.state === "suspended") void audio.resume();
      if (e.code === "Escape") escaped = performance.now();
      setPlaying(true);
      if (held.has(e.code)) return;
      held.set(e.code, codes);
      for (const code of codes) game.key(code, 1);
    };
    const onUp = (e: KeyboardEvent) => release(e.code);

    const onPointer = (e: PointerEvent) => {
      const inside = !!root.current?.closest(".win")?.contains(e.target as Node);
      setListening(inside);
      if (!inside) releaseAll();
    };

    const onClick = (e: MouseEvent) => {
      if (TOUCH || e.button !== 0 || !game || game.mode()) return;
      setPlaying(true);
      if (audio.state === "suspended") void audio.resume();
      // the first click takes the mouse, the ones after it shoot
      if (locked() || !canLock) button = 1;
      else Promise.resolve(el.requestPointerLock()).catch(() => (canLock = false));
    };
    const onMove = (e: MouseEvent) => {
      if (locked()) turned += e.movementX;
    };
    const onRelease = () => (button = 0);

    // browsers use esc to give the mouse back and don't tell the page, so open the menu here
    const onLock = () => {
      if (locked() || !game || !live.current || game.mode()) return;
      if (performance.now() - escaped < 300) return;
      game.key(27, 1);
      game.key(27, 0);
    };

    // ctrl fires and W walks. outside of a Mac that's also how you close a tab
    const onLeave = (e: BeforeUnloadEvent) => {
      if (live.current && (held.has("ControlLeft") || held.has("ControlRight"))) e.preventDefault();
    };

    const listeners: [EventTarget, string, (e: never) => unknown][] = [
      [window, "keydown", onDown],
      [window, "keyup", onUp],
      [window, "blur", releaseAll],
      [window, "pointerdown", onPointer],
      [window, "mousemove", onMove],
      [window, "mouseup", onRelease],
      [window, "beforeunload", onLeave],
      [document, "pointerlockchange", onLock],
      [el, "mousedown", onClick],
    ];
    for (const [target, type, fn] of listeners)
      target.addEventListener(type, fn as unknown as EventListener, true);

    load(audio.sampleRate, stop)
      .then((engine) => {
        if (over) return;
        game = engine;
        setNote("");
        const g = el.getContext("2d")!;
        const image = g.createImageData(W, H);
        let last = performance.now();
        let due = 0;
        let queued = 0;
        let pressed = 0;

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

        const tic = () => {
          if (turned || button !== pressed) {
            engine.mouse(button, turned * 4);
            pressed = button;
            turned = 0;
          }
          return engine.tic();
        };

        const frame = (now: number) => {
          if (over) return;
          raf = requestAnimationFrame(frame);
          due += Math.min(now - last, 100);
          last = now;
          // nobody should get shot while they're typing somewhere else
          if (!live.current) {
            due = 0;
            return;
          }
          try {
            let at = 0;
            for (; due >= TIC; due -= TIC) at = tic();
            if (at) {
              image.data.set(new Uint8Array(engine.memory.buffer, at, W * H * 4));
              g.putImageData(image, 0, 0);
            }
            if (locked() && engine.mode()) document.exitPointerLock();
            sound();
          } catch (e) {
            cancelAnimationFrame(raf);
            // quitting also ends up here, stop() has already dealt with it
            if (!over) stop(`it crashed: ${e}`);
          }
        };
        raf = requestAnimationFrame(frame);
      })
      .catch((e) => {
        if (!over) stop(e instanceof Error ? e.message : String(e));
      });

    return () => {
      over = true;
      cancelAnimationFrame(raf);
      for (const [target, type, fn] of listeners)
        target.removeEventListener(type, fn as unknown as EventListener, true);
      if (locked()) document.exitPointerLock();
      void audio.close();
    };
  }, []);

  const hint =
    note || (!listening ? "paused, click here to keep playing" : playing ? "" : CONTROLS);

  return (
    <div class="doom" ref={root}>
      <canvas ref={canvas} width={W} height={H} aria-label="DOOM" />
      {hint && <p class={hint === CONTROLS && !TOUCH ? "low" : ""}>{hint}</p>}
      {TOUCH && <Fingers press={(id, codes) => touch.current(id, codes)} />}
    </div>
  );
}
