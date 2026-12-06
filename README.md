# paimon-io

The gateway landing page for paimonchan's io projects — a single-page directory
of links to each site (paimon-tools, paimon-board, …). Lives at the GitHub
Pages **user site** root: `https://paimonchan.github.io/`.

This is the doorway. Each io project is its own repo and deploys to its own
home — either a GitHub Pages subpath (`/paimon-tools/`, `/paimon-board/`) or
its own domain (`www.paimonchan.com`, `paimonitor.com`); this page just
collects them.

## Stack

- **Vite 8** + **React 19** + **TypeScript 7** (strict)
- **Tailwind CSS v4** via the `@tailwindcss/vite` plugin (CSS-first `@theme`,
  no `tailwind.config.js`)
- **Zustand** for theme state, **lucide-react** for icons
- Deployed via **GitHub Actions** → GitHub Pages (official actions only)

Shares its design language (the warm `ink`/`honey` palette) with `paimon-tools`
so the family reads as one product line.

## Architecture

The data is the interesting part. There are two layers:

- **`src/lib/seo.js`** — the single source of truth. Plain JavaScript (no JSX,
  no imports) so it can be `import()`-ed by **both** the React app **and** the
  Node prerender script. Holds the canonical `SITE_URL`, home-page meta, the
  `SITES` array, and the JSON-LD / `<noscript>` generators.
- **`src/sites.config.tsx`** — the React view-model. Imports `SITES` and
  attaches a lucide icon per entry, producing the typed list the UI consumes.

This split means **adding a new io project is a two-line change**:

1. Append an entry to `SITES` in `src/lib/seo.js`.
2. Add its `id → icon` mapping in `src/sites.config.tsx`.

The card grid, the search filter, the crawlable `<noscript>` body, the sitemap
and the JSON-LD `ItemList` all update automatically.

### SEO / prerendering

`index.html` ships with `%%TOKEN%%` placeholders. `vite build` leaves them
alone; `scripts/prerender.mjs` (run as a post-build step) fills them in and
writes `dist/sitemap.xml`. The result is a static HTML file with real
`<title>`, meta description, canonical URL, Open Graph tags, JSON-LD and a
keyword-rich `<noscript>` body — indexable by search engines without executing
the SPA.

## Local development

```bash
npm install
npm run dev        # http://localhost:5173
```

Other scripts:

```bash
npm run type-check # tsc --noEmit (strict)
npm run build      # vite build && node scripts/prerender.mjs  → dist/
npm run preview    # serve the built dist/
```

## Deployment

This repo IS the `paimonchan.github.io` user-site repo — the gateway is live
at https://paimonchan.github.io/.

Push to `main` triggers the `Deploy to GitHub Pages` workflow automatically.

> Existing project sites (`/paimon-tools/`, `/paimon-board/`) keep working —
> the user-site repo only owns the root path, not the subpaths.

## Daily recap (`/recap.html`)

A second real page (its own HTML entry, not a hash route) that answers "what
happened today". `tools/recap_ingest.py` pulls from public APIs and RSS feeds,
groups the result into eight sections, and writes one JSON file per day.

| group | sources |
|---|---|
| Dunia | BBC World, Al Jazeera, NYT World, NPR World |
| Indonesia | Antara, CNN Indonesia, Tempo |
| Bisnis & Pasar | Bloomberg, CNBC Markets |
| Tech | Hacker News, The Verge, Ars Technica, TechCrunch |
| AI & Riset | arXiv, HF Daily Papers, HF Trending, HF Blog, Import AI |
| Sains & Antariksa | Nature, Phys.org, ScienceDaily, NASA, SpaceNews |
| Repo & Tools | GitHub search (repos created in the last day, by stars) |
| Tulisan | Simon Willison, Krebs on Security, Jim Nielsen, Astral Codex Ten |

Data contract:

```
public/data/recap/index.json        { updated, dates[], entries[] }
public/data/recap/YYYY-MM-DD.json   { date, generated_at, total, sources[],
                                      groups[{id,label,note,count,items[]}],
                                      narrative[], highlights[] }
```

Two things worth knowing before editing the generator:

- **Headlines are clustered.** The same story from several outlets is merged
  into one row that carries a `sources` array, so "2 sumber" is a coverage
  signal rather than a duplicate list. The rule is token overlap on the
  headline (shared >= 3 tokens and either Jaccard >= 0.5 or overlap >= 0.55).
- **`narrative` is a slot, not a constant.** The generator fills it with a
  heuristic (most covered story, busiest group, highest metric). A model can
  overwrite it later without touching the page: emit the key, keep the shape.

Update loop: a Hermes cron job on the server runs the generator at 23:30 WIB,
then commits and pushes; the page fetches the JSON at runtime with
`cache: 'no-store'`, so a fresh day is live as soon as the deploy finishes.
Run it by hand with `python3 tools/recap_ingest.py [--days N] [--date YYYY-MM-DD]`.
No API keys are needed; only GitHub search uses the `gh` CLI, and it is skipped
when `gh` is unavailable.

## Project layout

```
paimon-io/
├── .github/workflows/deploy.yml   # build + deploy pipeline
├── index.html                     # %%TOKEN%%-based template
├── scripts/prerender.mjs          # post-build: fill SEO tokens + sitemap
├── public/
│   ├── favicon.svg                # portal glyph
│   ├── og-image.svg               # social share image
│   └── robots.txt
├── recap.html                     # second page: the daily recap
├── tools/recap_ingest.py          # generator for the recap data (stdlib only)
└── src/
    ├── recap/                     # daily recap page (data layer + components)
    ├── lib/seo.js                 # ← single source of truth (data)
    ├── sites.config.tsx           # ← React view-model (data + icons)
    ├── stores/theme-store.ts      # Zustand dark/light
    ├── hooks/useFilter.ts         # client-side search filter
    ├── components/
    │   ├── BrandMark.tsx          # portal glyph tile
    │   ├── Header.tsx
    │   ├── Hero.tsx               # value-prop headline + search input
    │   ├── SiteCard.tsx           # one io project card
    │   ├── SiteGrid.tsx           # orders cards by status (live → ongoing → soon)
    │   ├── Footer.tsx
    │   ├── ThemeToggle.tsx
    │   └── ErrorBoundary.tsx
    ├── App.tsx
    ├── main.tsx
    └── index.css                  # theme tokens (mirrors paimon-tools)
```

## License

Personal project — all rights reserved. Source visible for portfolio purposes.
