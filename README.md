# syedfarhandanish.me

Personal portfolio of Syed Farhan Danish — Next.js 16 (App Router), TypeScript, Tailwind CSS v4.

```bash
npm install
npm run dev     # http://localhost:3000
npm run build   # production build
```

## Updating content (no component edits needed)

All copy lives in typed files in [`content/`](content):

| What | File |
|---|---|
| Name, hero text, about, socials, services | `content/site.ts` |
| **Availability status** | `content/site.ts` → `availability` (`open` / `limited` / `focused`) |
| **CV / resume** | Replace `public/Syed_Farhan_Resume.pdf`, or change `site.resume.href` |
| Projects + case studies | `content/projects.ts` (add a `caseStudy` block to get a `/projects/<slug>` page) |
| Timeline, achievements, certifications | `content/experience.ts` |
| Skills (each linked to projects) | `content/skills.ts` |

Project images go in `public/projects/`. Pages, sitemap, command palette, terminal and the `/api/projects` endpoint all read from these files automatically.

## The opening film

The home page opens with a scroll-driven 3D film (Three.js): name → Earth → Hindu Kush → village → room.
Each object in the room leads to a section or a project.

| What | File |
|---|---|
| Captions, milestones, stops, length of each scene | `content/film.ts` |
| Projects shown as objects on the desk | `deskProjects` in `content/film.ts` + the matching model in `engine/room.ts` |
| Scenes | `components/film/engine/space.ts`, `land.ts`, `room.ts` (textures in `paint.ts`) |
| Quality tiers (phones, integrated graphics) | `components/film/engine/quality.ts` |
| Who gets the film, and travelling past it | `lib/film.ts` |

Visitors with reduced motion, data saver or no hardware WebGL 2 get the still hero (`components/home/Hero.tsx`).
Force either version with `?film=on` or `?film=off`.

### The loading screen

`components/film/Opening.tsx` shows a solar eclipse while the film gets ready. Its count is real: downloaded bytes, then scenes built, shaders compiled and every part of the film drawn once, then the pictures further down the page. It reaches 100 only when all of that is done, so nothing loads or stutters afterwards.

- Sizes and a fingerprint of `public/film` are read by `next.config.ts` at build time (`lib/film-files.ts`), so new or changed files need no extra step and returning visitors download nothing twice.
- A file added to the film must be requested through `loadAssets` in `components/film/engine/assets.ts`; a new part of the film belongs in the rehearsal list in `engine/index.ts`.
- If a file can't be loaded, or the visitor chooses not to wait (offered after 12 seconds), the page opens without the film.

### Film assets (`public/film/`)

| File | What it is | Source |
|---|---|---|
| `earth-data*.webp` | Land, city lights, coast distance | Natural Earth via `world-atlas` (public domain), [GeoNames](https://www.geonames.org/) populations (CC BY 4.0) |
| `land-*.webp` | The real terrain from Booni to Tirich Mir: height, normals, sky visibility, moonrise and sunrise shadows | [AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/), baked by `scripts/film/bake-land.mjs` |
| `room.glb`, `floor/plaster/rock/snow*.webp`, `room-light.bin` | Scanned furniture, materials and a room's light | [Poly Haven](https://polyhaven.com/) (CC0) |
| `screens/*.webp` | Real captures of project sites, shown on the laptop | Taken by `scripts/film/capture-sites.mjs` |
| `room-ao.bin` | Soft shading in corners and under furniture, one byte per vertex | Baked from the room itself |

To put another site on the laptop, capture it and add its slug to `laptopSites` in `content/film.ts`:

```bash
npm i --no-save puppeteer-core
node scripts/film/capture-sites.mjs "C:/path/to/chrome.exe" qrlab collabs-e-vote
```

After moving or adding anything in `engine/room.ts`, bake the shading again: open `/?film=on` in `npm run dev`, run
`await __film.bakeShading()` in the console and save the returned bytes as `public/film/room-ao.bin`. Until then the old file is ignored and a warning is logged.

## Sunrise and moonrise

Light and dark are two moments of one sky (`components/sky/`). The sun and moon sit on opposite ends of a wheel that turns when the theme changes; the film's scenes follow the same switch. Colours are registered CSS properties in `app/globals.css`, so everything warms or cools together. The mountains are the real skyline from Booni (`content/skyline.ts`).

## Contact form

The form posts to `/api/contact`, which validates on the server, applies spam protection (honeypot, timing check, rate limit) and then delivers the message. Configure delivery with environment variables (see `.env.example`):

- **Resend:** set `RESEND_API_KEY` and `CONTACT_TO_EMAIL` (optional `CONTACT_FROM_EMAIL`).
- **Formspree:** set `FORMSPREE_FORM_ID` (falls back to the form ID the previous site used).

Keys stay on the server and are never shipped to the browser.

## Hosting (Cloudflare)

The site runs on Cloudflare Workers, in the `syedfarhandanish` Worker. Pages, pictures and the film are plain files, which are free and unlimited; only `/api/*` runs code ([worker/index.ts](worker/index.ts), using the same handlers as Next.js).

| Command | What it does |
|---|---|
| `npm run build:cloudflare` | Builds the files into `out/`, makes the picture sizes and writes the response headers |
| `npm run preview:cloudflare` | Serves that build locally in Cloudflare's own runtime |
| `npm run deploy:cloudflare` | Builds and publishes it |

Nothing is published automatically on a git push. To send contact messages through Resend instead of Formspree, set the keys with `npx wrangler secret put RESEND_API_KEY` (and the same for `CONTACT_TO_EMAIL`). `npm run build` still makes the ordinary Next.js version, for example for Vercel.

## Structure

```
app/            routes: home, /projects/[slug], /api/contact, /api/projects, sitemap, robots
components/
  sky/          sunrise/moonrise sky behind every page
  layout/       navbar, footer, theme, command palette, smooth scrolling
  film/         opening film (React layer, timeline, engine)
  home/         homepage sections (hero, about, work, lab, skills, journey, contact)
  lab/          Capabilities Lab experiments
  project/      shared project UI (visual, status, links, case-study nav)
  ui/           small primitives
content/        all site content (typed)
lib/            noise, LoadMap engine, e-Vote rules model, contact schema, scrolling
```

## SEO, sharing & PWA

- **Share images** are generated at build time from `lib/og.tsx`: `app/opengraph-image.tsx` (home) and `app/projects/[slug]/opengraph-image.tsx` (one per case study). They update automatically when content changes. Fonts live in `assets/fonts/`.
- **Structured data** (`lib/seo.ts`): ProfilePage + Person + WebSite on every page, BreadcrumbList + SoftwareApplication on case studies.
- **Search engine verification:** set `GOOGLE_SITE_VERIFICATION` / `BING_SITE_VERIFICATION` in Vercel (token only).
- **PWA:** `app/manifest.ts`, icons in `public/icons/` (regenerate with `node scripts/generate-icons.mjs`), service worker in `public/sw.js` (bump `VERSION` to clear old caches), offline page at `/offline`.
