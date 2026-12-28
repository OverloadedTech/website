import { render } from "preact";
import { useEffect } from "preact/hooks";
import { creed } from "../page/creed";
import { title } from "../page/title";
import { Browser } from "./apps/Browser";
import { Geometry } from "./apps/Geometry";
import { Paint } from "./apps/Paint";
import { Doom } from "./apps/Doom";
import { Colours, Kiosk, Manual, Mousepad, TaskManager } from "./apps/small";
import { Bloombread } from "./bread/Bloombread";
import { Desktop } from "./Desktop";
import { DuckFight } from "./fight/DuckFight";
import {
  BeforeFall,
  Bsod,
  InceptionDuck,
  Mercy,
  MobileWarn,
  Rebuild,
  useIdleReset,
} from "./Overlays";
import { Singularity } from "./singularity/Singularity";
import { spinStyle } from "./spin";
import { get, refit, subscribe, useOs, type Win } from "./state";
import { Terminal } from "./Terminal";
import { Window } from "./Window";

function App({ win }: { win: Win }) {
  switch (win.app) {
    case "terminal":
      return <Terminal win={win} />;
    case "kiosk":
      return <Kiosk win={win} />;
    case "browser":
      return <Browser win={win} />;
    case "mousepad":
      return <Mousepad win={win} />;
    case "doom":
      return <Doom win={win} />;
    case "taskmgr":
      return <TaskManager />;
    case "paint":
      return <Paint />;
    case "geometry":
      return <Geometry />;
    case "bread":
      return <Bloombread />;
    case "manual":
      return <Manual />;
    case "colours":
      return <Colours />;
  }
}

function Os() {
  const kiosk = useOs((s) => s.units["lucazani.service"]);
  const wins = useOs((s) => s.wins);
  const stash = useOs((s) => s.stash);
  const overlay = useOs((s) => s.overlay);
  const booting = useOs((s) => s.booting);

  useIdleReset();
  useEffect(() => {
    refit();
    let raf = 0;
    const onResize = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(refit);
    };
    addEventListener("resize", onResize);
    return () => removeEventListener("resize", onResize);
  }, []);

  // the ones waiting behind the kiosk are only hidden, or they'd start over. always in the same
  // order, because a page in a window reloads when its window moves around in the html
  const all = [...wins, ...stash.map((w) => ({ ...w, min: true }))].sort((a, b) => a.id - b.id);

  return (
    <>
      {!kiosk && <Desktop />}
      <div class={kiosk ? "windows bare" : "windows"}>
        {all.map((w) => (
          <Window key={w.id} win={w}>
            <App win={w} />
          </Window>
        ))}
      </div>
      {booting && <Rebuild />}
      {overlay === "duck" && <DuckFight />}
      {overlay === "singularity" && <Singularity />}
      {overlay === "fall" && <BeforeFall />}
      {overlay === "bsod" && <Bsod />}
      {overlay === "mercy" && <Mercy />}
      {overlay === "mobile" && <MobileWarn />}
    </>
  );
}

// pages inside a window wear what the desktop wears
function dressFrame(frame: HTMLIFrameElement) {
  const inside = frame.contentDocument?.documentElement;
  if (!inside) return;
  const s = get();
  inside.dataset.theme = s.theme;
  for (const [k, v] of Object.entries(s.custom)) inside.style.setProperty(`--c-${k}`, v);
}

// the static page lives outside preact, so its bits follow the state by hand
function syncPage() {
  const s = get();
  const root = document.documentElement;
  root.dataset.theme = s.theme;
  for (const [k, v] of Object.entries(s.custom)) root.style.setProperty(`--c-${k}`, v);
  root.classList.toggle(
    "term-open",
    s.wins.some((w) => w.app === "terminal" && !w.min),
  );
  document.querySelectorAll<HTMLIFrameElement>("#os iframe").forEach(dressFrame);
  creed();
  title();
}

function spinSite() {
  const spin = get().spin;
  const site = document.getElementById("site")!;
  document.documentElement.classList.toggle("spinning", spin.mode !== "off");
  site.removeAttribute("style");
  Object.assign(site.style, spinStyle(spin));
}

export function mountOs(el: HTMLElement, embedded: boolean) {
  if (embedded) {
    // before the first paint, or it blinks grey. somebody else's frame doesn't let us look
    try {
      const outside = parent.document.documentElement;
      document.documentElement.dataset.theme = outside.dataset.theme ?? "default";
      for (const k of ["bg", "fg", "accent", "panel"])
        document.documentElement.style.setProperty(
          `--c-${k}`,
          outside.style.getPropertyValue(`--c-${k}`),
        );
    } catch {}
    render(<InceptionDuck />, el);
    return;
  }
  // while the button is down, pages in windows don't get the mouse. otherwise they keep the moment
  // you let go to themselves, and whatever you were dragging sticks to you
  const held = (on: boolean) => document.documentElement.classList.toggle("held", on);
  addEventListener("pointerdown", (e) => e.button === 0 && held(true), true);
  for (const end of ["pointerup", "pointercancel"]) addEventListener(end, () => held(false), true);

  let last = get();
  subscribe(() => {
    const s = get();
    if (s.spin !== last.spin) spinSite();
    if (
      s.theme !== last.theme ||
      s.custom !== last.custom ||
      s.wins !== last.wins ||
      s.units !== last.units ||
      s.overlay !== last.overlay ||
      s.cycled !== last.cycled
    )
      syncPage();
    last = s;
  });
  syncPage();
  render(<Os />, el);
}
