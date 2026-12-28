import { get, subscribe } from "../../os/state";
import { today } from "../today";
import { startFireworks, untilNewYear } from "./fireworks";
import { calm } from "./pixels";
import { startPresent } from "./present";
import { startHats, startSnow } from "./snow";

// 24 and 25 December, 31 December and 1 January, by the visitor's clock. to see one on any other
// day: `date 12-25` in the terminal, or `date 12-31 23:59:40` for the countdown

type Stop = () => void;
const still = calm();

const DAYS: Record<string, { start: (() => Stop)[]; note: () => string }> = {
  "12-24": {
    start: [startSnow, startHats],
    note: () => "it's Christmas Eve, so it's snowing in here. you can sweep it away.",
  },
  "12-25": {
    start: [startSnow, startHats, startPresent],
    note: () => "merry Christmas. there's a present for you in the corner.",
  },
  "12-31": {
    start: still ? [] : [startFireworks],
    note: () => {
      const { year, ms } = untilNewYear();
      const s = Math.max(0, Math.ceil(ms / 1000));
      const parts = [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60]
        .map((n, i) => (n ? `${n} ${["hour", "minute", "second"][i]}${n === 1 ? "" : "s"}` : ""))
        .filter(Boolean);
      const last = parts.pop();
      return `${parts.length ? `${parts.join(", ")} and ` : ""}${last} left of ${year - 1}.`;
    },
  },
  "01-01": {
    start: still ? [] : [startFireworks],
    note: () => `happy ${untilNewYear().year}.`,
  },
};

const key = () => {
  const d = today();
  return [d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
};

/** the line under my name */
export const holidayNote = () => DAYS[key()]?.note();

export function watchHolidays(changed: () => void) {
  let running = new Map<() => Stop, Stop>();
  let day = "";
  let shift = 0;

  const check = () => {
    const now = key();
    const jumped = get().shift !== shift;
    if (now !== day || jumped) {
      const wanted = DAYS[now]?.start ?? [];
      const next = new Map<() => Stop, Stop>();
      // fireworks don't stop at midnight, unless somebody is playing with the clock
      for (const [start, stop] of running) {
        if (wanted.includes(start) && !jumped) next.set(start, stop);
        else stop();
      }
      for (const start of wanted) if (!next.has(start)) next.set(start, start());
      running = next;
      if (day) changed();
      day = now;
      shift = get().shift;
    } else if (now === "12-31") changed();
  };
  check();
  subscribe(() => get().shift !== shift && check());
  setInterval(check, 1000);
}
