import { go } from "../page/nav";
import { today } from "../page/today";
import { siteAngle } from "./spin";
import {
  UNITS,
  get,
  kioskOn,
  openWindow,
  reset,
  set,
  startKiosk,
  type Theme,
  type Unit,
} from "./state";

export type Line = { k: "in" | "out" | "err" | "dim"; t: string };
export type Pending = null | "logout" | "light" | "singularity";
export type Result = { lines: Line[]; clear?: boolean; close?: boolean; ask?: Pending };
export type Ctx = { history: string[]; clearHistory: () => void };

const out = (...t: string[]): Line[] => t.map((t) => ({ k: "out", t }));
const err = (...t: string[]): Line[] => t.map((t) => ({ k: "err", t }));
const dim = (...t: string[]): Line[] => t.map((t) => ({ k: "dim", t }));

export const PAGES: [string, string][] = [
  ["home", "/"],
  ["projects", "/projects/"],
  ["blog", "/blog/"],
  ["likes", "/likes/"],
  ["contact", "/contact/"],
  ["index", "/stuff/"],
];

const THEMES: Theme[] = ["default", "green", "red", "cyan", "light", "aero"];

const HELP: [string, string][] = [
  ["help", "this list"],
  ["ls", "list the pages served by this host"],
  ["open <page>", "navigate to a page"],
  ["cd <path>", "change directory"],
  ["clear", "clear the screen"],
  ["history [-c]", "commands typed in this terminal. -c wipes the list"],
  ["systemctl list-units", "list units on this host and their state"],
  ["systemctl status <unit>", "report the state of a unit"],
  ["systemctl start <unit>", "bring a unit up"],
  ["systemctl stop <unit>", "bring a unit down"],
  ["spin", "rotate the whole page. run it again to stop"],
  ["spin -r", "same, counter clockwise"],
  ["spin -s <sec>", "seconds per turn (0.15-60). default 2. works while spinning"],
  ["spin -f", "freeze it at the current angle"],
  ["spin stop", "stop and go back to normal"],
  ["spin -h", "the full list of spin flags"],
  ["singularity", "fall out of the screen. has sound, esc to skip"],
  ["theme <name>", THEMES.join(" | ")],
  ["theme custom", "pick your own colours (or: theme custom bg=#111 accent=#fc0)"],
  ["date [mm-dd] [hh:mm:ss]", "today. or pretend it's another day. date reset to stop"],
  ["lore", "what this machine is"],
  ["logout", "end the guest session and erase it"],
];

const LORE = [
  "this machine runs one app in kiosk mode.",
  "",
  "lucazani.service is that app. it draws the site and covers the whole screen,",
  "so you can't see what's under it.",
  "",
  "duck.service isn't supposed to be here. nobody installed it, but it starts",
  "every time anyway. she gave you this terminal, so be nice to her.",
  "",
  "networking.service is what loads the pages. don't stop it.",
  "",
  "there's more on this machine than what you see now. go and look.",
];

function help() {
  // two columns don't fit on a phone, so stack them there
  const narrow = window.innerWidth < 760;
  const rows = HELP.flatMap(([cmd, what]) =>
    narrow ? [`  ${cmd}`, `      ${what}`] : [`  ${cmd.padEnd(24)}${what}`],
  );
  return dim(
    "available commands - arguments in <> are required, [] optional",
    "",
    ...rows,
    "",
    "upper and lower case are the same, and so is sudo.",
  );
}

export function run(raw: string, ctx: Ctx): Result {
  const words = raw
    .trim()
    .replace(/^sudo\s+/i, "")
    .split(/\s+/);
  const cmd = words[0].toLowerCase();
  const args = words.slice(1);

  switch (cmd) {
    case "":
      return { lines: [] };
    case "help":
    case "?":
      return { lines: help() };
    case "clear":
      return { lines: [], clear: true };
    case "exit":
      return { lines: [], close: true };
    case "ls":
      return { lines: out(PAGES.map((p) => p[0]).join("   ")) };
    case "cd":
      return {
        lines: err(`cd: ${args[0] ?? "/"}: permission denied`),
      };
    case "whoami":
      return { lines: out("guest") };
    case "lore":
      return { lines: dim(...LORE) };
    case "open":
      return open(args[0]);
    case "systemctl":
      return systemctl(args);
    case "spin":
      return spin(args);
    case "theme":
      return theme(args);
    case "singularity":
      return singularity();
    case "date":
      return date(args);
    case "history":
      return history(args[0], ctx);
    case "logout":
      return {
        lines: out(
          "this deletes the guest user and everything you did:",
          "  open windows, terminal history, desktop files and icon positions,",
          "  unit states and the current theme.",
          "everything goes back to how it was when you came in.",
        ),
        ask: "logout",
      };
    default:
      return { lines: err(`${cmd}: command not found`, "type help.") };
  }
}

export function answer(q: Pending, reply: string): Line[] {
  const yes = /^y(es)?$/i.test(reply.trim());
  if (q === "logout") {
    if (!yes) return dim("ok, not logging out.");
    setTimeout(reset, 60);
    return dim("session closed. guest deleted.");
  }
  if (q === "light") {
    if (!yes) return dim("good choice.");
    set({ theme: "light" });
    return dim("theme: light. eye folgoration accepted.");
  }
  if (q === "singularity") {
    if (!yes) return dim("staying here.");
    return letGo();
  }
  return [];
}

// the terminal has to be done printing before the picture is taken
function letGo(): Line[] {
  setTimeout(() => set({ overlay: "singularity" }), 80);
  return dim("letting go.");
}

function singularity(): Result {
  if (!document.createElement("canvas").getContext("webgl2"))
    return { lines: err("singularity: this browser has no WebGL 2") };
  if (matchMedia("(prefers-reduced-motion: reduce)").matches)
    return {
      lines: out("this is 14 seconds of falling, and your system asks for less motion."),
      ask: "singularity",
    };
  return { lines: letGo() };
}

function date([day = "", time = "", ...rest]: string[]): Result {
  const print = () =>
    today().toLocaleString("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  if (!day) return { lines: out(print()) };
  if (/^(reset|now|today)$/i.test(day)) {
    set({ shift: 0 });
    return { lines: dim("back to the real date.", print()) };
  }
  // 12-25 and 25/12 are the same day
  const [a, b] = day.split(/[-/.]/).map(Number);
  const [month, date] = a > 12 ? [b, a] : [a, b];
  const [h, m, s = 0] = time ? time.split(":").map(Number) : [12, 0];
  // the closest one, so 1 January is a few days away and not last winter
  const year = new Date().getFullYear();
  const at = [year - 1, year, year + 1]
    .map((y) => new Date(y, month - 1, date, h, m, s))
    .sort((x, y) => Math.abs(+x - Date.now()) - Math.abs(+y - Date.now()))[0];
  const fine = at.getMonth() === month - 1 && at.getDate() === date && at.getHours() === h;
  if (rest.length || !fine)
    return { lines: err(`date: ${[day, time].join(" ").trim()}: not a date`, "usage: date 12-25") };
  set({ shift: +at - Date.now() });
  return { lines: dim(print(), "date reset to go back.") };
}

function pageFor(name: string) {
  const n = name.toLowerCase().replace(/^\/+|\/+$|\.html$/g, "") || "home";
  return PAGES.find((p) => p[0] === n);
}

function open(name?: string): Result {
  if (!name) return { lines: err("open: missing operand", "usage: open <page>") };
  const page = pageFor(name);
  if (!page) {
    return {
      lines: err(`open: ${name}: no such page`, `try: ${PAGES.map((p) => p[0]).join(", ")}`),
    };
  }
  const [label, path] = page;
  if (!kioskOn()) {
    openWindow("browser", { url: path, title: `browser - ${label}` });
    return {
      lines: dim(`lucazani.service isn't running, opening ${label} in the browser.`),
    };
  }
  if (location.pathname === path) return { lines: err(`open: ${label}: already on this page`) };
  go(path);
  return { lines: dim(`opening ${label}...`) };
}

function history(flag = "", ctx: Ctx): Result {
  flag = flag.toLowerCase();
  if (flag === "-c" || flag === "clear") {
    ctx.clearHistory();
    return { lines: dim("history cleared.") };
  }
  if (flag) return { lines: err(`history: ${flag}: unknown option`, "usage: history [-c]") };
  // the history command itself isn't in the list yet
  const all = [...ctx.history, "history"];
  if (all.length === 1) return { lines: dim("no commands yet.") };
  const pad = String(all.length).length;
  return { lines: out(...all.map((c, i) => `  ${String(i + 1).padStart(pad)}  ${c}`)) };
}

function unitFrom(name: string): Unit | null {
  const n = name.toLowerCase();
  const full = (n.endsWith(".service") ? n : `${n}.service`) as Unit;
  return UNITS.includes(full) ? full : null;
}

function pid(unit: Unit) {
  if (unit === "duck.service") return 1;
  let h = 0;
  for (const c of unit) h = (h * 31 + c.charCodeAt(0)) | 0;
  return (Math.abs(h) % 9000) + 400;
}

function systemctl(args: string[]): Result {
  const s = get();
  const sub = (args[0] ?? "").toLowerCase();

  // the typo works too
  if (sub === "list-units" || sub === "list-utils") {
    return {
      lines: [
        ...dim("  UNIT                   LOAD   ACTIVE  SUB"),
        ...out(
          ...UNITS.map(
            (u) =>
              `  ${u.padEnd(22)} ${s.units[u] ? "loaded active   running" : "loaded inactive dead"}`,
          ),
        ),
        ...dim(`  ${UNITS.length} units listed.`),
      ],
    };
  }

  if (!["start", "stop", "status", "restart"].includes(sub)) {
    return {
      lines: err(
        `systemctl: unknown operation '${sub}'`,
        "usage: systemctl list-units | systemctl start|stop|status <unit>",
      ),
    };
  }
  if (!args[1]) return { lines: err(`systemctl ${sub}: missing unit name`) };
  const unit = unitFrom(args[1]);
  if (!unit) return { lines: err(`Unit ${args[1]} could not be found.`) };
  const active = s.units[unit];

  if (sub === "status") {
    const lines = [
      ...out(`● ${unit}`),
      ...dim(
        `     Loaded: loaded (/etc/systemd/system/${unit}; enabled)`,
        `     Active: ${active ? "active (running)" : "inactive (dead)"}`,
        `   Main PID: ${pid(unit)}`,
      ),
    ];
    if (unit === "duck.service")
      lines.push(...dim("      Notes: unit was not part of this image."));
    return { lines };
  }

  if (sub === "restart") {
    return { lines: err("systemctl: restart is not permitted for guest. stop, then start.") };
  }

  if (sub === "start") {
    if (active) return { lines: err(`Job for ${unit} failed: unit is already active.`) };
    if (unit === "lucazani.service") startKiosk();
    else set({ units: { ...s.units, [unit]: true } });
    return { lines: dim(`Starting ${unit}...`) };
  }

  if (!active) return { lines: err(`Job for ${unit} failed: unit is not active.`) };

  switch (unit) {
    case "duck.service":
      set({ overlay: "duck" });
      return {
        lines: err(
          "Failed to stop duck.service: operation not permitted.",
          "Failed to stop duck.service: operation not permitted.",
          "Failed to kill unit duck.service: no such process. unit still running.",
        ),
      };
    case "networking.service":
      set({ units: { ...s.units, [unit]: false } });
      setTimeout(() => set({ overlay: "bsod" }), 350);
      break;
    case "lucazani.service":
      set({ units: { ...s.units, [unit]: false }, wins: [...s.stash, ...s.wins], stash: [] });
      break;
    default:
      set({ units: { ...s.units, [unit]: false } });
  }
  return { lines: dim(`Stopping ${unit}...`) };
}

const SPIN_USAGE = "usage: spin [-r] [-s <seconds-per-turn>] [-f] [stop] [-h]";
const SPIN_HELP = [
  "spin - rotate the whole page. nothing gets reloaded.",
  "",
  "  spin           start spinning clockwise, or stop if it already is",
  "  spin -r        spin counter clockwise",
  "  spin -s 0.5    set seconds per turn (0.15 - 60, default 2)",
  "  spin -r -s 8   flags combine",
  "  spin -f        freeze at the current angle",
  "  spin stop      stop and go back to normal",
  "  spin -h        this text",
  "",
  "the site and the windows spin together and you can still drag them.",
  "the terminal doesn't spin, so you can always stop it.",
];

function spin(args: string[]): Result {
  const now = get().spin;
  const upright = (): Result => {
    set({ spin: { ...now, mode: "off", angle: 0 } });
    return { lines: dim("back to normal.") };
  };

  let reverse = false;
  let speed: number | null = null;

  for (let i = 0; i < args.length; i++) {
    const a = args[i].toLowerCase();
    if (a === "-r" || a === "--reverse") {
      reverse = true;
    } else if (a === "-h" || a === "--help") {
      return { lines: dim(...SPIN_HELP) };
    } else if (["stop", "off", "reset", "0"].includes(a)) {
      if (now.mode === "off") return { lines: err("spin: nothing is spinning") };
      return upright();
    } else if (a === "-f") {
      if (now.mode === "frozen") return { lines: err("spin: -f: already frozen", "spin to stop.") };
      if (now.mode === "off") return { lines: err("spin: -f: nothing is spinning", "bad usage.") };
      const angle = siteAngle();
      set({ spin: { ...now, mode: "frozen", angle } });
      return { lines: dim(`stopped at ${angle.toFixed(1)}°.`) };
    } else {
      // -s 3, --speed 3 and -s3 all work
      const raw =
        a === "-s" || a === "--speed" ? args[++i] : a.startsWith("-s") ? a.slice(2) : null;
      if (raw === null) return { lines: err(`spin: unrecognized option '${a}'`, SPIN_USAGE) };
      const n = Number(raw);
      if (!raw || !(n > 0))
        return { lines: err(`spin: -s: '${raw ?? ""}' is not a positive number`, SPIN_USAGE) };
      speed = Math.min(Math.max(n, 0.15), 60);
    }
  }

  const turning = now.mode === "cw" || now.mode === "ccw";
  // bare `spin` (and `spin -r` while already going ccw) is the off switch
  if ((turning || now.mode === "frozen") && speed === null && !reverse) return upright();
  if (now.mode === "ccw" && reverse && speed === null) return upright();

  const next = speed ?? (turning ? now.speed : 2);
  const angle = turning || now.mode === "frozen" ? siteAngle() : 0;
  set({ spin: { mode: reverse ? "ccw" : "cw", angle, speed: next } });
  return {
    lines: dim(
      `${reverse ? "spinning, counter clockwise" : "spinning"} - ${next}s per turn.`,
      "spin -s <sec> to change speed, spin -f to freeze, spin to stop.",
    ),
  };
}

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const long = (hex: string) =>
  hex.length === 4 ? "#" + [...hex.slice(1)].map((c) => c + c).join("") : hex.toLowerCase();

function theme(args: string[]): Result {
  const s = get();
  const name = (args[0] ?? "").toLowerCase();
  const list = `available: ${THEMES.join(", ")}, custom`;
  if (!name) return { lines: err("theme: missing name", list) };

  if (name === "custom") return customTheme(args.slice(1));

  if (!THEMES.includes(name as Theme)) return { lines: err(`theme: ${name}: no such theme`, list) };
  if (s.theme === name) return { lines: err(`theme: ${name} is already applied`) };
  if (name === "light") {
    return { lines: out("light mode. this will burn your eyes."), ask: "light" };
  }
  set({ theme: name as Theme });
  return { lines: dim(`theme: ${name}`) };
}

// theme custom bg=#111 fg=#ccc accent=#e8c87a panel=#181818
// theme custom --bg #111 --accent #fc0
function customTheme(args: string[]): Result {
  const s = get();
  const custom = { ...s.custom };
  for (let i = 0; i < args.length; i++) {
    let [key, value] = args[i].replace(/^--?/, "").split("=");
    if (value === undefined) value = args[++i] ?? "";
    key = key.toLowerCase();
    if (!(key in custom))
      return {
        lines: err(`theme: custom: unknown colour '${key}'`, "use bg, fg, accent or panel."),
      };
    if (!HEX.test(value))
      return { lines: err(`theme: custom: '${value}' is not a hex colour like #e8c87a`) };
    custom[key as keyof typeof custom] = long(value);
  }
  set({ theme: "custom", custom });
  if (args.length) return { lines: dim("theme: custom") };
  if (!s.wins.some((w) => w.app === "colours")) openWindow("colours");
  return { lines: dim("theme: custom. the colour window is open.") };
}
