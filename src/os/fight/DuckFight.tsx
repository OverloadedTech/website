import { useEffect, useRef, useState } from "preact/hooks";
import { Duck } from "../icons";
import { set } from "../state";
import { Pix } from "./font";
import { WEAPONS, startFight, type Hud } from "./game";
import { startTechno, type Techno } from "./techno";

const FULL: Hud = {
  health: 100,
  duck: 100,
  phase: 0,
  weapon: 0,
  deaths: 0,
  stops: 0,
  hurt: false,
  log: [],
};

const HOLD: Record<string, "left" | "right"> = {
  KeyA: "left",
  ArrowLeft: "left",
  KeyD: "right",
  ArrowRight: "right",
};
const SHOOT = ["Space", "KeyF", "Enter", "ControlLeft", "ControlRight"];

// grey stone for the status bar, new grain every time
function stone() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 64; x++) {
      const v = 74 + Math.floor(Math.random() * 4) * 6 + (Math.random() < 0.04 ? -26 : 0);
      g.fillStyle = `rgb(${v + 4} ${v} ${v - 5})`;
      g.fillRect(x, y, 1, 1);
    }
  return `url(${c.toDataURL()})`;
}

// her head, in the spot where DOOM has yours
function Face({ hud }: { hud: Hud }) {
  return (
    <svg class={`face p${hud.phase}`} viewBox="1 -3 10 11" aria-hidden="true">
      <use href="#duck" width="16" height="16" />
      {hud.phase === 2 && (
        <path fill="var(--beak)" d="M3-2h1v1h1v1h1v1H4V0H3zM10-2h1v2h-1v1H8V0h1v-1h1z" />
      )}
      {hud.phase > 0 && <path fill="#1f0205" d="M5 3h1v1H5zM6 2h2v1H6z" />}
      {hud.phase > 0 && <path fill="#fff" d="M6 3h1v1H6z" />}
      {hud.hurt && <path fill="#fff" d="M5 2h1v1H5zM7 2h1v1H7zM6 3h1v1H6zM5 4h1v1H5zM7 4h1v1H7z" />}
    </svg>
  );
}

const wrap = (text: string, n: number) =>
  text.split(" ").reduce<string[]>((lines, word) => {
    const last = lines[lines.length - 1];
    if (last !== undefined && last.length + word.length < n) lines[lines.length - 1] += ` ${word}`;
    else lines.push(word);
    return lines;
  }, []);

function Battle({ onFed }: { onFed: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const game = useRef<ReturnType<typeof startFight> | null>(null);
  const techno = useRef<Techno | null>(null);
  const [hud, setHud] = useState(FULL);
  const [muted, setMuted] = useState(false);

  useEffect(() => techno.current?.mute(muted), [muted]);

  useEffect(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    root.current!.style.setProperty("--stone", stone());
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const music = (techno.current = startTechno());
    const fight = (game.current = startFight(
      canvas.current!,
      stage.current!,
      music,
      still,
      setHud,
      onFed,
    ));

    let moved = -Infinity;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.altKey || e.key === "Tab") return;
      const down = e.type === "keydown";
      // somebody going through the buttons with tab wants the button
      if (document.activeElement?.matches("button:focus-visible") && /^(Enter|Space)$/.test(e.code))
        return;
      if (HOLD[e.code]) fight.move(HOLD[e.code], down);
      else if (SHOOT.includes(e.code)) {
        if (down && performance.now() - moved > 1500) fight.autoAim();
        fight.trigger(down);
      } else if (down && /^Digit[1-4]$/.test(e.code)) fight.select(Number(e.code[5]) - 1);
      else if (down && e.code === "KeyB") fight.feed();
      else if (down && !e.repeat && e.code === "KeyM") setMuted((m) => !m);
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      moved = performance.now();
      fight.aim(e.clientX, e.clientY);
    };
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      fight.aim(e.clientX, e.clientY);
      fight.trigger(true);
    };
    const onUp = (e: PointerEvent) => {
      fight.trigger(false);
      if (e.pointerType === "touch") fight.autoAim();
    };
    const letGo = () => {
      fight.trigger(false);
      fight.move("left", false);
      fight.move("right", false);
    };

    const el = stage.current!;
    addEventListener("keydown", onKey, true);
    addEventListener("keyup", onKey, true);
    addEventListener("blur", letGo);
    addEventListener("pointerup", onUp);
    addEventListener("resize", fight.fit);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerdown", onDown);
    return () => {
      removeEventListener("keydown", onKey, true);
      removeEventListener("keyup", onKey, true);
      removeEventListener("blur", letGo);
      removeEventListener("pointerup", onUp);
      removeEventListener("resize", fight.fit);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerdown", onDown);
      fight.stop();
      music.stop();
    };
  }, []);

  const columns = Math.floor((innerWidth * 0.92) / (innerWidth < 700 ? 9 : 12));

  return (
    <div class="duckfight" ref={root}>
      <div class="stage" ref={stage}>
        <canvas ref={canvas} aria-hidden="true" />
        <div class="messages" role="log">
          {hud.log.flatMap((l) =>
            wrap(l.text, columns).map((line, i) => (
              <Pix key={`${l.id}-${i}`} text={line} class={l.text[0] === "$" ? "cmd" : ""} />
            )),
          )}
        </div>
      </div>
      <div class="statusbar">
        <div class="panel">
          <Pix text={`${hud.health}%`} k={3} class="big" />
          <Pix text="you" />
        </div>
        <div class="panel arms">
          {WEAPONS.map((w, i) => (
            <button
              key={w.cmd}
              class={i === hud.weapon ? "on" : ""}
              title={w.cmd}
              onClick={() => {
                game.current?.autoAim();
                game.current?.select(i, true);
              }}
            >
              <Pix text={`${i + 1} ${w.cmd}`} />
            </button>
          ))}
        </div>
        <div class="panel mug">
          <Face hud={hud} />
        </div>
        <div class="panel">
          <Pix text={`${hud.duck}%`} k={3} class="big" />
          <Pix text="duck" />
        </div>
        <div class="panel score">
          <Pix text={`stopped ${hud.stops}`} />
          <Pix text="killed 0" />
          <Pix text={`died ${hud.deaths}`} />
        </div>
        <div class="panel last">
          <button class={hud.stops ? "bread on" : "bread"} onClick={() => game.current?.feed()}>
            <Pix text="give it bread" />
          </button>
          <button onClick={() => setMuted(!muted)}>
            <Pix text={muted ? "sound on" : "sound off"} />
          </button>
        </div>
      </div>
    </div>
  );
}

// systemctl stop duck.service. she can't be stopped.
export function DuckFight() {
  const [friends, setFriends] = useState(false);
  if (!friends) return <Battle onFed={() => setFriends(true)} />;
  return (
    <div class="duckfight friends">
      <Duck class="big-duck" />
      <p>she takes the bread.</p>
      <p class="small">she got you out of the kiosk, so it's only fair. you're friends now.</p>
      <button class="btn" onClick={() => set({ overlay: null })}>
        go back
      </button>
    </div>
  );
}
