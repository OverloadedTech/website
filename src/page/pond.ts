import { get, requestTerminal, subscribe } from "../os/state";

const SAYINGS = [
  "quack.",
  "quack quack.",
  "bread, please.",
  "that tickles.",
  "again?",
  "ok, last one.",
];

const hasTerminal = () => get().wins.some((w) => w.app === "terminal");

function comeBack() {
  document.querySelectorAll(".poke").forEach((d) => d.classList.remove("flying", "gone"));
}

export function watchPond() {
  let had = hasTerminal();
  subscribe(() => {
    const has = hasTerminal();
    if (had && !has) comeBack();
    had = has;
  });
}

export function poke(duck: Element, embedded: boolean) {
  const r = duck.getBoundingClientRect();
  const x = r.left + r.width / 2;
  const y = r.top + r.height / 2;

  const feathers = document.createElement("div");
  feathers.className = "feathers";
  feathers.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 9; i++) {
    const style = [
      `left:${x - 8}px`,
      `top:${y - 8}px`,
      `--dx:${Math.round((Math.random() - 0.5) * 240)}px`,
      `--up:${Math.round(-20 - Math.random() * 90)}px`,
      `animation-duration:${1.6 + Math.random()}s`,
    ].join(";");
    feathers.insertAdjacentHTML(
      "beforeend",
      `<svg class="px" style="${style}"><use href="#feather" /></svg>`,
    );
  }
  document.body.append(feathers);
  setTimeout(() => feathers.remove(), 2700);

  const pond = duck.closest(".pond")!;
  pond.querySelector(".bubble")?.remove();
  const bubble = document.createElement("span");
  bubble.className = "bubble";
  bubble.textContent = SAYINGS[Math.floor(Math.random() * SAYINGS.length)];
  pond.append(bubble);

  duck.classList.add("flying");
  setTimeout(() => {
    bubble.remove();
    duck.classList.add("gone");
    if (embedded) dispatchEvent(new Event("inception"));
    else requestTerminal();
    // nothing opened (phone warning, inception duck), come back
    setTimeout(() => !hasTerminal() && comeBack(), 400);
  }, 950);
}
