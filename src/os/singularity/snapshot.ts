// a picture of exactly what's on the screen. a page can't photograph itself, but it can copy itself
// into an svg, and an svg can be drawn

export interface Shot {
  picture: HTMLCanvasElement;
  /** what was written on it, a string per piece of text */
  texts: string[];
}

const asDataUrl = async (url: string) => {
  const blob = await (await fetch(url)).blob();
  return new Promise<string>((done) => {
    const reader = new FileReader();
    reader.onload = () => done(reader.result as string);
    reader.readAsDataURL(blob);
  });
};

// an svg isn't allowed to load anything, so the fonts have to be inside it
let sheet: Promise<string> | undefined;
async function loadStyles() {
  const link = document.querySelector<HTMLLinkElement>("link[rel=stylesheet]")!;
  let css = await (await fetch(link.href)).text();
  for (const url of new Set(css.match(/\/fonts\/[\w-]+\.woff2/g)))
    css = css.replaceAll(url, await asDataUrl(url));
  // in there the root is the svg around the page
  css = css.replaceAll(":root", "html");
  return css + "*,*::before,*::after{animation:none!important;transition:none!important}";
}

const host = (frame: HTMLIFrameElement) => {
  try {
    return new URL(frame.src).hostname;
  } catch {
    return "";
  }
};

const LOOK = [
  "position",
  "left",
  "top",
  "z-index",
  "display",
  "grid-area",
  "transform",
  "image-rendering",
];

function copy(doc: Document, css: string): string {
  const view = doc.defaultView!;
  const w = view.innerWidth;
  const h = view.innerHeight;
  const root = doc.documentElement;
  const twin = root.cloneNode(true) as HTMLElement;
  const live = [root, ...root.querySelectorAll("*")] as HTMLElement[];
  const twins = [twin, ...twin.querySelectorAll("*")] as HTMLElement[];

  // whatever is moving stops where it is
  const moving = new Set(
    doc.getAnimations().map((a) => (a.effect as KeyframeEffect | null)?.target as HTMLElement),
  );

  live.forEach((el, i) => {
    const to = twins[i];
    if (moving.has(el)) {
      const now = view.getComputedStyle(el);
      to.style.transform = now.transform;
      to.style.opacity = now.opacity;
    }
    const picture = (src: string) => {
      const img = doc.createElement("img");
      img.src = src;
      const now = view.getComputedStyle(el);
      for (const p of LOOK) img.style.setProperty(p, now.getPropertyValue(p));
      img.style.width = `${el.clientWidth}px`;
      img.style.height = `${el.clientHeight}px`;
      // half a pixel too tall is enough for a scrollbar that isn't there
      const box = el.parentElement!;
      if (box.scrollHeight <= box.clientHeight) to.parentElement!.style.overflow = "hidden";
      to.replaceWith(img);
    };
    const name = el.localName;
    if (name === "canvas") picture((el as HTMLCanvasElement).toDataURL());
    else if (name === "iframe") {
      const inside = (el as HTMLIFrameElement).contentDocument;
      if (inside?.documentElement && el.clientWidth) picture(copy(inside, css));
      else if (!inside) {
        // somebody else's page, and nobody gets to look inside those
        const blank = doc.createElement("div");
        blank.className = "fill";
        blank.textContent = host(el as HTMLIFrameElement);
        blank.style.cssText =
          "display:grid;place-content:center;color:var(--muted);background:var(--bg)";
        to.replaceWith(blank);
      }
    } else if (name === "input") {
      to.setAttribute("value", (el as HTMLInputElement).value);
      if ((el as HTMLInputElement).checked) to.setAttribute("checked", "");
    } else if (name === "a") {
      // links aren't links in there, so they lose their underline
      to.style.textDecoration = view.getComputedStyle(el).textDecoration;
    } else if (name === "textarea") to.textContent = (el as HTMLTextAreaElement).value;

    if ((el.scrollTop || el.scrollLeft) && el !== doc.scrollingElement && el !== doc.body) {
      to.style.overflow = "hidden";
      for (const child of to.children)
        (child as HTMLElement).style.translate = `${-el.scrollLeft}px ${-el.scrollTop}px`;
    }
  });

  twin.querySelectorAll("script, link, noscript, .singularity").forEach((el) => el.remove());
  if (doc.querySelector("link[rel=stylesheet][href*='/assets/']")) {
    const style = doc.createElement("style");
    style.textContent = css;
    twin.querySelector("head")!.append(style);
  }
  twin.style.cssText += `;display:block;position:relative;width:${w}px;height:${h}px;overflow:hidden`;
  const body = twin.querySelector("body")!;
  body.style.cssText += `;position:relative;top:${-view.scrollY}px;width:${root.clientWidth}px;overflow:visible`;

  const html = new XMLSerializer()
    .serializeToString(twin)
    // xml doesn't know these at all
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "");
  const size = view.getComputedStyle(root).fontSize;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" style="font-size:${size}"><foreignObject width="${w}" height="${h}">${html}</foreignObject></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// 3d canvases are only readable in the same frame they were drawn in, so get in line behind them
async function painted() {
  await new Promise((done) => setTimeout(done));
  await new Promise((done) => requestAnimationFrame(done));
}

interface Word {
  text: string;
  box: DOMRect;
}

// every word you can see, and what it belongs to
function words(doc: Document) {
  const view = doc.defaultView!;
  const found = new Map<Element, Word[]>();
  const walk = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  const range = doc.createRange();
  // the desktop covers the site
  const covered = doc.querySelector(".desktop") && doc.getElementById("site");
  while (walk.nextNode()) {
    const node = walk.currentNode;
    const from = node.parentElement!;
    if (!node.nodeValue!.trim() || from.closest("script, style, .singularity")) continue;
    if (covered?.contains(from) || !from.checkVisibility()) continue;
    for (const m of node.nodeValue!.matchAll(/[^\s-]+-*|-+/g)) {
      range.setStart(node, m.index);
      range.setEnd(node, m.index + m[0].length);
      const box = range.getBoundingClientRect();
      if (!box.width || box.bottom < 0 || box.top > view.innerHeight) continue;
      if (box.right < 0 || box.left > view.innerWidth) continue;
      const list = found.get(from) ?? [];
      list.push({ text: m[0], box });
      found.set(from, list);
    }
  }
  return found;
}

const pagesIn = (doc: Document) =>
  [...doc.querySelectorAll("iframe")].flatMap((frame) =>
    frame.clientWidth && frame.contentDocument?.body ? [frame.contentDocument] : [],
  );

/** the text on the screen, and in the pages inside of windows */
const read = (doc: Document): string[] => [
  ...[...words(doc).values()]
    .map((list) =>
      list
        .map((w) => w.text)
        .join(" ")
        .replaceAll("- ", "-"),
    )
    .filter((t) => t.length > 2),
  ...pagesIn(doc).flatMap(read),
];

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const overlap = (a: Box, b: Box): Box => ({
  left: Math.max(a.left, b.left),
  top: Math.max(a.top, b.top),
  right: Math.min(a.right, b.right),
  bottom: Math.min(a.bottom, b.bottom),
});

// safari doesn't let a page read an svg with a page in it back, so there it gets painted by hand:
// boxes, borders and words, from the back to the front
async function sketch(g: CanvasRenderingContext2D, doc: Document) {
  const view = doc.defaultView!;
  const screen = { left: 0, top: 0, right: view.innerWidth, bottom: view.innerHeight };
  g.fillStyle = getComputedStyle(doc.body).backgroundColor;
  g.fillRect(0, 0, screen.right, screen.bottom);

  const windows = [...doc.querySelectorAll<HTMLElement>(".win")];
  windows.sort((a, b) => Number(a.style.zIndex) - Number(b.style.zIndex));
  const all = (top: Element) => [top, ...top.querySelectorAll("*")] as HTMLElement[];
  const bars = [...doc.querySelectorAll(".topbar, .taskbar")];
  const elements = [
    ...[...doc.querySelectorAll<HTMLElement>("#site *, #os *")].filter(
      (el) => !el.closest(".win, .topbar, .taskbar, .singularity"),
    ),
    ...windows.flatMap(all),
    ...bars.flatMap(all),
    // snow and presents
    ...doc.querySelectorAll<HTMLElement>("body > .present, body > canvas"),
  ];

  await painted();
  const seen = words(doc);
  const pictures = new Map<Element, CanvasImageSource>();
  for (const el of elements) {
    if (el.localName !== "canvas" || !el.clientWidth) continue;
    const { width, height } = el as HTMLCanvasElement;
    if (!width || !height) continue;
    const still = document.createElement("canvas");
    Object.assign(still, { width, height });
    still.getContext("2d")!.drawImage(el as HTMLCanvasElement, 0, 0);
    pictures.set(el, still);
  }
  for (const el of elements) {
    if (el.localName !== "svg" || !el.checkVisibility()) continue;
    const { width, height } = el.getBoundingClientRect();
    if (!width || !height) continue;
    const look = getComputedStyle(el);
    const use = el.querySelector("use")?.getAttribute("href");
    const twin = el.cloneNode(true) as HTMLElement;
    twin.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    twin.setAttribute("width", String(width));
    twin.setAttribute("height", String(height));
    twin.style.color = look.color;
    twin.style.fill = look.fill;
    for (const name of ["--duck", "--beak"])
      twin.style.setProperty(name, look.getPropertyValue(name));
    if (use) twin.prepend(doc.querySelector(use)!.cloneNode(true));
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(twin.outerHTML)}`;
    await img.decode().then(
      () => pictures.set(el, img),
      () => {},
    );
  }

  // what's scrolled out of a window stays out of the picture
  const limits = new Map<Element, Box>();
  for (const el of elements) {
    const box = el.getBoundingClientRect();
    const look = getComputedStyle(el);
    const limit = limits.get(el.parentElement!) ?? screen;
    limits.set(el, look.overflow === "visible" ? limit : overlap(limit, box));
    if (!box.width || !box.height || !el.checkVisibility()) continue;
    if (limit.right <= limit.left || limit.bottom <= limit.top) continue;

    g.save();
    g.beginPath();
    g.rect(limit.left, limit.top, limit.right - limit.left, limit.bottom - limit.top);
    g.clip();
    const fill = (color: string, x: number, y: number, w: number, h: number) => {
      g.fillStyle = color;
      g.fillRect(x, y, w, h);
    };
    fill(look.backgroundColor, box.left, box.top, box.width, box.height);
    const [top, right, bottom, left] = (["Top", "Right", "Bottom", "Left"] as const).map((side) =>
      look[`border${side}Style`] === "none" ? 0 : parseFloat(look[`border${side}Width`]),
    );
    fill(look.borderTopColor, box.left, box.top, box.width, top);
    fill(look.borderRightColor, box.right - right, box.top, right, box.height);
    fill(look.borderBottomColor, box.left, box.bottom - bottom, box.width, bottom);
    fill(look.borderLeftColor, box.left, box.top, left, box.height);
    if (pictures.has(el)) g.drawImage(pictures.get(el)!, box.left, box.top, box.width, box.height);

    g.font = `${look.fontWeight} ${look.fontSize} ${look.fontFamily}`;
    g.fillStyle = look.color;
    if (el.localName === "input" && !/color|range|checkbox/.test((el as HTMLInputElement).type)) {
      g.textBaseline = "middle";
      g.fillText(
        (el as HTMLInputElement).value,
        box.left + left + parseFloat(look.paddingLeft),
        box.top + box.height / 2,
      );
      g.textBaseline = "alphabetic";
    } else if (el.localName === "textarea") {
      const tall = parseFloat(look.lineHeight) || parseFloat(look.fontSize) * 1.4;
      (el as HTMLTextAreaElement).value
        .split("\n")
        .forEach((line, i) =>
          g.fillText(
            line,
            box.left + left + parseFloat(look.paddingLeft),
            box.top + top + parseFloat(look.paddingTop) + tall * (i + 0.75) - el.scrollTop,
          ),
        );
    } else if (el.localName === "iframe") {
      const inside = (el as HTMLIFrameElement).contentDocument;
      g.translate(box.left + left, box.top + top);
      g.beginPath();
      g.rect(0, 0, el.clientWidth, el.clientHeight);
      g.clip();
      if (inside?.body) await sketch(g, inside);
      else if (!inside) g.fillText(host(el as HTMLIFrameElement), 20, 30);
    }
    for (const { text, box: at } of seen.get(el) ?? []) {
      const m = g.measureText(text);
      const tall = m.fontBoundingBoxAscent + m.fontBoundingBoxDescent;
      const line = at.top + (at.height - tall) / 2 + m.fontBoundingBoxAscent;
      g.fillText(text, at.left, line);
      if (look.textDecorationLine.includes("underline")) g.fillRect(at.left, line + 2, at.width, 1);
    }
    g.restore();
  }
}

export async function snapshot(): Promise<Shot> {
  const css = await (sheet ??= loadStyles());
  await document.fonts.ready;
  await painted();
  const scale = Math.min(devicePixelRatio || 1, 2);
  const picture = document.createElement("canvas");
  picture.width = Math.round(innerWidth * scale);
  picture.height = Math.round(innerHeight * scale);
  const g = picture.getContext("2d")!;

  const texts = read(document);

  try {
    const img = new Image();
    img.src = copy(document, css);
    await img.decode();
    g.drawImage(img, 0, 0, picture.width, picture.height);
    // throws if this browser doesn't want us to have it
    g.getImageData(0, 0, 1, 1);
  } catch {
    const again = picture.cloneNode() as HTMLCanvasElement;
    const plain = again.getContext("2d")!;
    plain.scale(scale, scale);
    await sketch(plain, document);
    return { picture: again, texts };
  }
  return { picture, texts };
}
