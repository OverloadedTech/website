import { age, isBirthday } from "./age";
import { holidayNote } from "./holidays";
import { calm } from "./holidays/pixels";

// a line under my name on some days, and five seconds of confetti on 18 August

const COLORS = ["#facb3c", "#f2803a", "#9dcdf7", "#ffffff"];

export function occasion() {
  const note = document.querySelector<HTMLElement>(".occasion");
  if (!note) return;
  const text = isBirthday()
    ? `🎉 it's 18 August, which means it's my birthday: ${age()} today. thanks for stopping by.`
    : (holidayNote() ?? "");
  if (note.textContent === text) return;
  note.textContent = text;
  note.hidden = !text;
  if (isBirthday() && !calm()) confetti();
}

function confetti() {
  const canvas = document.createElement("canvas");
  canvas.className = "confetti";
  document.body.append(canvas);
  const ctx = canvas.getContext("2d")!;
  const dpr = devicePixelRatio || 1;
  canvas.width = innerWidth * dpr;
  canvas.height = innerHeight * dpr;
  ctx.scale(dpr, dpr);

  const bits = Array.from({ length: 160 }, () => ({
    x: Math.random() * innerWidth,
    y: -20 - Math.random() * innerHeight * 0.6,
    vx: (Math.random() - 0.5) * 1.4,
    vy: 1.6 + Math.random() * 2.6,
    size: 4 + 4 * Math.floor(Math.random() * 3),
    color: COLORS[Math.floor(Math.random() * COLORS.length)],
  }));

  const start = performance.now();
  const frame = (now: number) => {
    const t = now - start;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    ctx.globalAlpha = t > 4000 ? Math.max(0, 1 - (t - 4000) / 1000) : 1;
    for (const b of bits) {
      b.x += b.vx;
      b.y += b.vy;
      if (b.y > innerHeight + 20) {
        b.y = -20;
        b.x = Math.random() * innerWidth;
      }
      ctx.fillStyle = b.color;
      ctx.fillRect(Math.round(b.x), Math.round(b.y), b.size, b.size);
    }
    if (t < 5000) requestAnimationFrame(frame);
    else canvas.remove();
  };
  requestAnimationFrame(frame);
}
