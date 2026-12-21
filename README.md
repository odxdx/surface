# Surface

See what search engines and link previews see.

Paste any public address and Surface fetches the raw HTML the way a crawler does, then checks the page title, meta description, Open Graph preview, heading structure, response time and security headers. It also shows a mock of the shared-link card and the search result, so you can see the problem instead of reading about it.

**Live:** https://surface-checker.vercel.app

![Surface checking spectra-ayg.com](docs/screenshot.png)

## Features

- 20+ checks in five groups: search, social preview, structure, performance and security headers
- Score out of 100, with every check explained in plain language
- Link-preview and search-result mocks built from the real tags
- Redirect chain, heading outline and the response headers that matter
- Warns when a page is an empty JavaScript shell that crawlers can't read
- Shareable results: `/?url=example.com` runs the check on load
- Recent checks saved in the browser
- Loading skeleton, clear error messages and a retry button

**Scout, the guide**
- A small crawler robot with a magnifying-glass eye in the bottom-left corner: it follows the pointer, blinks, and zooms its lens when clicked
- Short lines in English and Egyptian Arabic (`src/guide/lines.ts`)
- No voice: soft sonar pings made with Web Audio, silent until you interact, with a mute button
- The 3D loads only once the page is idle, and holds still with `prefers-reduced-motion`

## How it works

```
Browser (React)  ──GET /api/inspect?url=…──▶  Vercel Function (Node)
                                              ├─ normalise and validate the URL
                                              ├─ DNS lookup, block private/local IPs
                                              ├─ connect to the checked IP only, 8 s timeout, up to 5 redirects by hand
                                              ├─ read at most 3 MB of HTML
                                              └─ parse with node-html-parser and score
```

The API follows redirects manually so every hop gets the same private-address check. Each address is parsed and checked against the private, local and special-use IPv4 and IPv6 ranges, including IPv4 addresses hidden inside IPv6 forms such as `::ffff:7f00:1`. The request then connects to the exact address that passed the check, so a second DNS answer can't point it somewhere else. That stops the tool from being used to reach `localhost` or internal networks (SSRF).

Found a security problem? Please report it privately, as [SECURITY.md](SECURITY.md) describes.

## Tech stack

- React 19 + TypeScript, built with Vite
- Vercel Functions (Node.js) for the API
- node-html-parser for HTML parsing
- three.js for the guide, built from primitives in code
- No database, no paid APIs, no API keys

## Run it locally

```bash
git clone https://github.com/odxdx/surface.git
cd surface
npm install
npm run dev
```

Open http://localhost:5173. In development a small Vite plugin serves `/api/inspect` from the same handler Vercel runs in production, so no extra tooling is needed.

```bash
npm run build   # type-check and build to dist/
npm test        # tests for the SSRF guard (Node 22.6 or newer)
```

## Environment variables

None. The project needs no secrets.

## Project structure

```
api/
  inspect.ts         HTTP handler (GET /api/inspect)
  _lib/inspect.ts    fetching, parsing and scoring
  _lib/net-guard.ts  SSRF guard: address checks and pinned requests
src/
  App.tsx            UI: form, states, results
  types.ts           report types shared by the API and the UI
vite.config.ts       dev-only middleware that mounts the API
```

## Limits

Surface reads the HTML the server sends. It doesn't run JavaScript, so pages that render everything on the client will look empty. That's on purpose, because it's what most link previews see.

## Credits

Scout is modelled in code from three.js primitives (`src/guide/scout3d.ts`): no third-party model, texture or sound files. [three.js](https://threejs.org) is MIT licensed.

## License

[MIT](LICENSE) © Omar Waleed

---

Built by [Omar Waleed](https://omar-waleed-beta.vercel.app).
