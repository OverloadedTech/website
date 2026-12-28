// a canvas over the whole window with pixels as big as the ones the duck is made of

export const PIXEL = 3;

export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** `step` runs 60 times a second no matter how fast the screen is, `draw` once per frame */
export function pixelCanvas(
  name: string,
  step: () => void,
  draw: (g: CanvasRenderingContext2D, w: number, h: number) => void,
) {
  const canvas = document.createElement("canvas");
  canvas.className = `pixels ${name}`;
  canvas.setAttribute("aria-hidden", "true");
  const g = canvas.getContext("2d")!;
  const fit = () => {
    canvas.width = Math.ceil(innerWidth / PIXEL);
    canvas.height = Math.ceil(innerHeight / PIXEL);
    canvas.style.width = `${canvas.width * PIXEL}px`;
    canvas.style.height = `${canvas.height * PIXEL}px`;
  };
  fit();
  document.body.append(canvas);
  addEventListener("resize", fit);

  let last = performance.now();
  let due = 0;
  let raf = requestAnimationFrame(function frame(now) {
    raf = requestAnimationFrame(frame);
    due = Math.min(5, due + ((now - last) / 1000) * 60);
    last = now;
    if (due < 1) return;
    for (; due >= 1; due--) step();
    draw(g, canvas.width, canvas.height);
  });

  return {
    canvas,
    stop() {
      cancelAnimationFrame(raf);
      removeEventListener("resize", fit);
      canvas.remove();
    },
  };
}
