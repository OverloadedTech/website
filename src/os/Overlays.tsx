import { useEffect, useRef, useState } from "preact/hooks";
import { Duck } from "./icons";
import { spinStyle } from "./spin";
import { canFall, letGo } from "./singularity/start";
import { dirty, requestTerminal, reset, set, useOs } from "./state";

// networking.service stopped
export function Bsod() {
  const [left, setLeft] = useState(10);
  useEffect(() => {
    const tick = setInterval(() => setLeft((n) => Math.max(0, n - 1)), 1000);
    const done = setTimeout(reset, 10_500);
    return () => (clearInterval(tick), clearTimeout(done));
  }, []);

  return (
    <div class="bsod">
      <div>
        <h2>:( the host lost its network</h2>
        <p>you stopped networking.service, and without it nothing can load.</p>
        <p>
          everything resets in <b>{left}</b> seconds.
        </p>
        <p class="code">STOP CODE: DUCK_WAS_RIGHT</p>
        <button class="btn" onClick={reset}>
          reset now
        </button>
      </div>
    </div>
  );
}

export function Mercy() {
  return (
    <div class="modal">
      <div>
        <p>
          <b>ten windows is enough.</b> this is a browser tab.
        </p>
        <p class="small">close something first.</p>
        <button class="btn" onClick={() => set({ overlay: null })}>
          fine
        </button>
      </div>
    </div>
  );
}

// singularity, started from its icon by somebody who asked for less motion or can't run it
export function BeforeFall() {
  const close = () => set({ overlay: null });
  if (!canFall())
    return (
      <div class="modal">
        <div>
          <p>
            <b>singularity needs WebGL 2</b> and this browser doesn't have it.
          </p>
          <button class="btn" onClick={close}>
            close
          </button>
        </div>
      </div>
    );
  return (
    <div class="modal">
      <div>
        <p>
          <b>this is 14 seconds of falling,</b> and your system asks for less motion.
        </p>
        <p>
          <button class="btn" onClick={() => (close(), letGo())}>
            start anyway
          </button>{" "}
          <button class="btn" onClick={close}>
            cancel
          </button>
        </p>
      </div>
    </div>
  );
}

export function MobileWarn() {
  return (
    <div class="modal">
      <div>
        <p>
          <b>this is made for a computer.</b> on a phone everything is really small, and DOOM needs
          a keyboard.
        </p>
        <p class="small">it still works if you want to try.</p>
        <p>
          <button
            class="btn"
            onClick={() => {
              set({ overlay: null, mobileOk: true });
              requestTerminal();
            }}
          >
            continue anyway
          </button>{" "}
          <button class="btn" onClick={() => set({ overlay: null })}>
            back to the site
          </button>
        </p>
      </div>
    </div>
  );
}

// systemctl start lucazani: a copy of the current page builds itself back up
const BITS =
  "header .home, header nav a, header .extras > *, main h1, main h2, main h3, main p, main li, main dt, main dd, footer p:first-child";

export function Rebuild() {
  const spin = useOs((s) => s.spin);
  const page = useRef<HTMLDivElement>(null);
  const [html] = useState(() => document.querySelector("#site .page")?.innerHTML ?? "");
  const [offset] = useState(() => scrollY);

  useEffect(() => {
    page.current?.querySelectorAll<HTMLElement>(BITS).forEach((el, i) => {
      el.classList.add("bit");
      el.style.setProperty("--i", String(Math.min(i, 40)));
    });
  }, []);

  return (
    <div class="rebuild" style={spinStyle(spin)}>
      <div
        class="page"
        ref={page}
        style={{ marginTop: -offset }}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  );
}

// 5 min idle wipes the session (public computers)
const IDLE = 5 * 60_000;

export function useIdleReset() {
  useEffect(() => {
    let last = Date.now();
    const poke = () => (last = Date.now());
    const events = ["pointerdown", "keydown", "touchstart", "scroll", "wheel"];
    events.forEach((e) => addEventListener(e, poke, { passive: true }));
    const check = setInterval(() => {
      if (Date.now() - last > IDLE && dirty()) {
        reset();
        location.replace("/");
      }
    }, 5000);
    return () => {
      events.forEach((e) => removeEventListener(e, poke));
      clearInterval(check);
    };
  }, []);
}

const INCEPTION = [
  "hey. you're already in a browser, on a desktop, inside this site.",
  "if I open another terminal in here it's inception.",
  "go back to the real page and escape from there.",
];

// inside the kiosk/browser frames the escape hatch doesn't nest
export function InceptionDuck() {
  const [count, setCount] = useState(0);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const show = () => {
      setCount((c) => c + 1);
      setOn(true);
    };
    addEventListener("inception", show);
    return () => removeEventListener("inception", show);
  }, []);
  useEffect(() => {
    if (!on) return;
    const t = setTimeout(() => setOn(false), 7200);
    return () => clearTimeout(t);
  }, [on, count]);

  if (!on) return null;
  return (
    <div class="flyby" key={count} role="status">
      <div class="say-box">{INCEPTION[(count - 1) % INCEPTION.length]}</div>
      <Duck />
    </div>
  );
}
