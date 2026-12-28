import { useEffect, useRef } from "preact/hooks";

// the fire from the PlayStation port of DOOM: the bottom row burns, every other pixel copies the
// one below it, a bit colder and a bit to the side

// prettier-ignore
const HEAT = [
  "#0d0403", "#2b0a05", "#4f1407", "#77210a", "#9f320c", "#c4480e",
  "#df6312", "#f2803a", "#f7a035", "#facb3c", "#fde58a", "#fff6d8",
];
const PX = 8;

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

export function Fire() {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = canvas.current!;
    const w = (el.width = Math.ceil(innerWidth / PX));
    const h = (el.height = Math.ceil((innerHeight * 0.38) / PX));
    el.style.width = `${w * PX}px`;
    const g = el.getContext("2d")!;
    const image = g.createImageData(w, h);
    const colours = HEAT.map(rgb);
    const hottest = HEAT.length - 1;
    const heat = new Float32Array(w * h).fill(hottest, w * (h - 1));
    const cooling = (hottest * 2.6) / h;

    const burn = () => {
      for (let y = 0; y < h - 1; y++)
        for (let x = 0; x < w; x++) {
          const from = (x + Math.floor(Math.random() * 3) - 1 + w) % w;
          heat[y * w + x] = Math.max(0, heat[(y + 1) * w + from] - Math.random() * cooling);
        }
    };
    const draw = () => {
      heat.forEach((v, i) => image.data.set([...colours[Math.round(v)], 255], i * 4));
      g.putImageData(image, 0, 0);
    };

    // already burning when it shows up
    for (let i = 0; i < h; i++) burn();
    draw();
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => (burn(), draw()), 60);
    return () => clearInterval(t);
  }, []);

  return <canvas ref={canvas} class="fire" aria-hidden="true" />;
}
