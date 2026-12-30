import { useEffect, useRef } from "preact/hooks";
import { get, set } from "../state";
import { buildScene, type Scene } from "./scene";
import { snapshot, type Shot } from "./snapshot";
import { startSound } from "./sound";
import { END } from "./timeline";

const leave = () => set({ overlay: null });

export function Singularity() {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = canvas.current!;
    const focused = document.activeElement as HTMLElement | null;
    const sound = startSound();
    let scene: Scene | undefined;
    let shot: Shot;
    let raf = 0;
    let over = false;
    let landed = false;

    void (async () => {
      try {
        shot = await snapshot();
        if (over) return;
        scene = buildScene(el, shot);
      } catch (e) {
        console.error(e);
        return leave();
      }
      let start = 0;
      let last = 0;
      let slow = 0;
      const frame = (now: number) => {
        if (!start) {
          start = now;
          sound.begin();
        }
        const t = (now - start) / 1000;
        if (t >= END) {
          landed = true;
          return leave();
        }
        // enough bad frames in a row and it gets less sharp
        slow = last && now - last > 27 ? slow + 1 : Math.max(0, slow - 2);
        last = now;
        if (slow > 14 && t > 1) {
          scene!.ease();
          slow = 0;
        }
        scene!.draw(t);
        el.style.visibility = "visible";
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
    })();

    // nothing gets typed while it runs, and nothing stops it, not even esc
    const onKey = (e: KeyboardEvent) => {
      if (get().overlay !== "singularity" || e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      e.stopPropagation();
    };
    // the graphics card can drop everything halfway. with preventDefault it comes back, and then
    // the scene is built again from the same picture
    const onLost = (e: Event) => e.preventDefault();
    const onBack = () => void (scene = buildScene(el, shot));
    addEventListener("keydown", onKey, true);
    addEventListener("keyup", onKey, true);
    el.addEventListener("webglcontextlost", onLost);
    el.addEventListener("webglcontextrestored", onBack);
    return () => {
      over = true;
      cancelAnimationFrame(raf);
      removeEventListener("keydown", onKey, true);
      removeEventListener("keyup", onKey, true);
      el.removeEventListener("webglcontextlost", onLost);
      el.removeEventListener("webglcontextrestored", onBack);
      sound.stop(!landed);
      scene?.free();
      focused?.focus({ preventScroll: true });
    };
  }, []);

  return (
    <div class="singularity">
      <canvas ref={canvas} aria-hidden="true" />
    </div>
  );
}
