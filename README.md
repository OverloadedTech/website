# lucazani.com

My personal site. It looks like a normal page, but it's a kiosk: the duck in the
top bar hands you a terminal, and from there you can get to the desktop
underneath. Read [the duck post](https://lucazani.com/blog/duck-lore/) before
you go poking through the source, it's more fun that way.

## Running it

```sh
npm install
npm run dev     # builds, watches, serves on http://localhost:4321
npm run build   # production build into dist/
npm run check   # typescript
```

## How it's put together

- `site/layout.html` is the shell every page goes into.
- `site/pages/*.html` are the pages. The bit between the `---` lines at the top
  is the title and description. The build adds " - Luca Zani" to every title except
  the homepage's.
- `site/blog/*.md` are the posts, same idea, plus `date` and `summary`. The file
  name is the URL.
- `site/stuff/` is what the "stuff" link in the footer lists, see below.
- `build.mjs` glues all that together into `dist/` and bundles `src/` with
  esbuild. No framework for the pages, they're just HTML.
- `src/themes.css` has the colours of every theme. Yellow is for the duck and for
  where you are, links are never yellow.
- The duck, the cone and the feather are pixel sprites at the top of
  `site/layout.html`, use them with `<use href="#duck" />`.
- `src/page/` is the small stuff on the pages: the age counter, the CV button,
  the duck on the likes page, and the link handling that swaps pages without a
  reload (so an open terminal survives clicking around).
- `src/page/holidays/` is what happens on 24, 25 and 31 December and 1 January. To see
  it on any other day type `date 12-25` in the terminal, or `date 12-31 23:59:45` for
  the countdown. `date reset` goes back. Works for my birthday too.
- `src/os/` is the desktop, windows, terminal and apps, written with Preact. It
  only exists in memory, a reload throws all of it away.
- `src/os/fight/` is what happens when you stop duck.service: the rules and the
  picture (`game.ts`), the music (`techno.ts`) and the letters (`font.tsx`).
- `src/os/singularity/` is the `singularity` command: `snapshot.ts` takes the picture
  of the page, `timeline.ts` is where the camera is at every moment, `scene.ts` and
  `shaders.ts` draw it, `sound.ts` is the sound.
- `src/os/bread/` is the Bloombread Terminal. Prices come from Kraken's public
  websocket and headlines from GDELT (Hacker News if that's busy), straight from the
  visitor's browser. No server and no API keys. The money in it is fake. What
  r/wallstreetbets talks about is counted by ApeWisdom. That one is fetched by the
  build, into `dist/wsb.json`, and the site rebuilds every 3 hours to keep it fresh.
  `chart.ts` draws the chart and `indicators.ts` is the maths for rsi and the others.

The kiosk and browser windows load the site with `?embed=1`, which keeps the OS
from starting inside itself.

## Adding something to the stuff page

Drop it in `site/stuff/`, either as one file (`snake.html`) or as a folder with an
`index.html` in it (`snake/`). Both end up at `/stuff/snake/`, copied as they are,
no layout around them. The list takes the name from the `<title>` and the line
below it from `<meta name="description">`, if there is one.

If it needs a build step (Vite and friends), put the built folder in there, not the
source, and make sure it uses relative paths (`base: "./"` in Vite).

For something hosted somewhere else, add it by hand in `site/pages/stuff.html`,
under `{{stuff}}`:

```html
<li>
  <a href="https://example.com">Name</a>
  <p>what it is</p>
</li>
```

## DOOM

`public/doom/` has everything it needs: the engine as WebAssembly (`doom.wasm`) and
the shareware episode (`doom1.wad`, the original 1.9 one, which id lets anyone
pass on). It's a static file like any other, nothing is loaded from another site.

The engine is [doom-sokol](https://github.com/floooh/doom-sokol) with the AdLib
music from [Chocolate Doom](https://github.com/chocolate-doom/chocolate-doom).
What's in `doom/` is the part that connects it to the page, plus a script that
downloads the exact versions of both, builds them and replaces the files in
`public/doom/`. Only needed if you change something in there:

```
./doom/build.sh   # needs git and zig
```

DOOM's engine is GPL, so `doom/` and `public/doom/` are too, not MIT like the
rest. `source.tar.gz` is its complete source and has to stay next to `doom.wasm`.

## Deploying

Pushing to `main` runs `.github/workflows/pages.yml`, which builds and publishes
`dist/` to GitHub Pages. In the repo settings, Pages has to be set to
"GitHub Actions" as the source.

## License

MIT, see [LICENSE](LICENSE). Except for DOOM (`doom/` and `public/doom/`), which is GPL.
