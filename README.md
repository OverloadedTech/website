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
  is the title and description.
- `site/blog/*.md` are the posts, same idea, plus `date` and `summary`. The file
  name is the URL.
- `site/stuff/` is what the "index" button in the footer lists, see below.
- `build.mjs` glues all that together into `dist/` and bundles `src/` with
  esbuild. No framework for the pages, they're just HTML.
- `src/themes.css` has the colours of every theme. Yellow is for the duck and for
  where you are, links are never yellow.
- The duck, the cone and the feather are pixel sprites at the top of
  `site/layout.html`, use them with `<use href="#duck" />`.
- `src/page/` is the small stuff on the pages: the age counter, the CV button,
  the duck on the likes page, and the link handling that swaps pages without a
  reload (so an open terminal survives clicking around).
- `src/os/` is the desktop, windows, terminal and apps, written with Preact. It
  only exists in memory, a reload throws all of it away.

The kiosk and browser windows load the site with `?embed=1`, which keeps the OS
from starting inside itself.

## Adding something to the index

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

## Deploying

Pushing to `main` runs `.github/workflows/pages.yml`, which builds and publishes
`dist/` to GitHub Pages. In the repo settings, Pages has to be set to
"GitHub Actions" as the source.
