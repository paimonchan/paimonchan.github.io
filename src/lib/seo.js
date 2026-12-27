/**
 * SEO + content source of truth for the Paimon gateway.
 *
 * This file is deliberately plain JavaScript (no JSX, no imports from anywhere
 * except this same module) so it can be imported both by the React app and by
 * the prerender build script (which runs in plain Node, no bundler).
 *
 * It is the single source of truth for:
 *   - the canonical site URL
 *   - home page meta (title, description, keywords, OG, JSON-LD)
 *   - the list of "io" projects rendered as cards (SITES)
 *
 * To add a new io project: append an entry to `SITES`. The card grid, the
 * prerendered crawlable HTML, the <noscript> fallback, the sitemap-adjacent
 * JSON-LD and the search filter all read from this array automatically.
 *
 * Convention (mirrors paimon-tools): registry `id`s are stable slugs used as
 * React keys, category labels and anchor hashes. Don't reuse ids.
 */

export const SITE_URL = 'https://paimonchan.github.io'

/**
 * Canonical category order used when grouping cards. New categories must be
 * added here — the grid iterates this array, not the raw SITES list, so an
 * unknown category would silently never render.
 */
export const CATEGORIES = ['Tools', 'Apps', 'Ongoing', 'Coming soon']

/**
 * One io project. Keep field names short and self-describing.
 *
 * @typedef {Object} SiteEntry
 * @property {string} id           Stable slug, unique. Used as React key + JSON-LD key.
 * @property {string} name         Display name, e.g. "Paimon Tools".
 * @property {string} category     One of CATEGORIES.
 * @property {string} tagline      One-line pitch shown under the name.
 * @property {string} description  Longer copy for the card body.
 * @property {string} url          Absolute URL of the live site.
 * @property {string} repo         Absolute URL of the source repo.
 * @property {'live'|'ongoing'|'soon'} status  'live' = has a working site;
 *                                  'ongoing' = actively developed, repo link
 *                                  (no public site yet); 'soon' = placeholder.
 * @property {string[]} keywords   Lowercase search tokens for the filter box.
 * @property {string[]} features   Short capability badges shown on the card
 *                                  (2-4 items). Keep them scannable - noun-ish.
 * @property {string} slug         The URL path segment that identifies this
 *                                  project, shown as a mono badge (e.g.
 *                                  'paimon-tools'). 'soon' projects get a '*'
 *                                  suffix to signal "not there yet".
 */

/** @type {import('../sites.config').SiteEntry[]} */
export const SITES = [
  {
    id: 'paimon-tools',
    name: 'Paimon Tools',
    category: 'Tools',
    tagline: 'Private, in-browser data conversion',
    description:
      'Convert JSON, CSV and Excel, run code in a JS/Python/HTML playground, compare texts with Diff Tool, combine files, format JSON, encode Base64, generate UUIDs and SHA-256 hashes. 16+ free tools, all client-side.',
    url: 'https://paimonchan.github.io/paimon-tools/',
    repo: 'https://github.com/paimonchan/paimon-tools',
    status: 'live',
    keywords: ['json', 'csv', 'excel', 'xlsx', 'convert', 'converter', 'data', 'playground', 'code', 'diff', 'base64', 'yaml', 'hash', 'uuid', 'delimiter', 'combine'],
    features: ['16+ free tools', 'Code playground', '100% client-side'],
    slug: 'paimon-tools',
  },
  {
    id: 'paimon-news',
    name: 'Paimon News',
    category: 'Apps',
    tagline: 'Tech news & AI headlines, curated daily',
    description:
      'A clean, curated feed of technology news and AI/ML headlines. Aggregated daily from multiple sources, delivered without noise. Built with Next.js on Vercel.',
    url: 'https://www.paimonchan.com',
    repo: 'https://github.com/paimonchan/paimon-news',
    status: 'live',
    keywords: ['news', 'tech', 'ai', 'headlines', 'daily', 'curated', 'aggregator', 'nextjs'],
    features: ['Daily curated feed', 'Tech + AI focus', 'Next.js on Vercel'],
    slug: 'paimon-news',
  },
  {
    id: 'paimonitor',
    name: 'Paimonitor',
    category: 'Apps',
    tagline: 'Regional service monitoring dashboard',
    description:
      'Real-time monitoring of services across global regions. A full-stack app tracking uptime and status.',
    url: 'https://paimonitor.com',
    repo: 'https://github.com/paimonchan/paimonitor',
    status: 'live',
    keywords: ['monitor', 'monitoring', 'dashboard', 'uptime', 'region', 'status'],
    features: ['Multi-region', 'Realtime status'],
    slug: 'paimonitor',
  },
  {
    id: 'daily-recap',
    name: 'Daily Recap',
    category: 'Apps',
    tagline: 'Semua kejadian hari ini, satu halaman',
    description:
      'Rekap otomatis tiap hari: berita dunia, Indonesia, pasar, tech, AI, video AI, sains, repo, dan tulisan. Judul yang sama dari beberapa penerbit digabung, lalu dikelompokkan supaya murah dibaca. Arsip tersimpan per tanggal.',
    url: 'https://paimonchan.github.io/recap.html',
    repo: 'https://github.com/paimonchan/paimonchan.github.io',
    status: 'live',
    keywords: ['rekap', 'harian', 'recap', 'berita', 'ringkasan', 'harian', 'daily', 'digest', 'agregator'],
    features: ['8 kelompok', 'Judul digabung', 'Arsip harian'],
    slug: 'recap',
  },
  {
    id: 'paimon-board',
    name: 'Paimon Board',
    category: 'Apps',
    tagline: 'Real-time collaborative whiteboard',
    description:
      'A boardmix-style whiteboard with peer-to-peer realtime sync. Draw, sketch and brainstorm together. Sessions are shared over WebRTC, no server.',
    url: 'https://paimonchan.github.io/paimon-board/',
    repo: 'https://github.com/paimonchan/paimon-board',
    status: 'live',
    keywords: ['whiteboard', 'board', 'collab', 'draw', 'sketch', 'realtime', 'webrtc', 'yjs'],
    features: ['P2P realtime', 'No server', 'Excalidraw engine'],
    slug: 'paimon-board',
  },
  {
    id: 'short-draft',
    name: 'Short Draft',
    category: 'Apps',
    tagline: 'Board of short video drafts, ready to copy',
    description:
      'A read-only board of short video drafts: each draft is a handful of beats plus its production status (draft / ongoing / done). Per-beat copy buttons, per-draft copy, search, status filters and a metadata panel. Content is maintained from chat - the site only renders what is in the repo.',
    url: 'https://paimonchan.github.io/short-draft/',
    repo: 'https://github.com/paimonchan/short-draft',
    status: 'live',
    keywords: ['draft', 'short', 'video', 'ai', 'beats', 'storyboard', 'prompt', 'minimax', 'anime', 'shot', 'catalog', 'status'],
    features: ['Beat per draft', 'Copy per beat', 'Production status'],
    slug: 'short-draft',
  },
  {
    id: 'paimon-office',
    name: 'Paimon Office',
    category: 'Ongoing',
    tagline: 'Office suite tools, in development',
    description:
      'Office-focused utilities for the paimon family. Under active development - details coming soon.',
    url: 'https://github.com/paimonchan/paimon-office',
    repo: 'https://github.com/paimonchan/paimon-office',
    status: 'ongoing',
    keywords: ['office', 'excel', 'spreadsheet', 'docs', 'xlsx', 'sheet', 'tools'],
    features: ['Office tools', 'In-browser'],
    slug: 'paimon-office',
  },
  {
    id: 'paimon-translate',
    name: 'Paimon Translate',
    category: 'Ongoing',
    tagline: 'Manga auto-translation, CPU-only',
    description:
      'Auto-translate manga, manhua and manhwa: YOLO text detection, OCR, LaMa inpainting, LLM translation and typesetting. Hybrid pipeline that runs on CPU - no GPU required.',
    url: 'https://github.com/paimonchan/paimon-translate',
    repo: 'https://github.com/paimonchan/paimon-translate',
    status: 'ongoing',
    keywords: ['manga', 'translate', 'ocr', 'inpainting', 'manhwa', 'manhua', 'typeset', 'llm'],
    features: ['YOLO + OCR', 'LaMa inpainting', 'CPU-only'],
    slug: 'paimon-translate',
  },
  {
    id: 'paimonchan-term',
    name: 'Paimon Term',
    category: 'Coming soon',
    tagline: 'Cross-platform terminal, inspired by MobaXterm',
    description:
      'A modern cross-platform terminal with SSH/SFTP, session management, network tools and a plugin system. Built with Tauri v2 + Rust + React.',
    url: 'https://github.com/paimonchan/paimonchan-term',
    repo: 'https://github.com/paimonchan/paimonchan-term',
    status: 'soon',
    keywords: ['terminal', 'ssh', 'sftp', 'mobaxterm', 'tauri', 'rust', 'serial', 'network', 'plugin'],
    features: ['SSH + SFTP', 'Tauri + Rust', 'Plugin system'],
    slug: 'paimonchan-term*',
  },
  {
    id: 'paimon-transfer',
    name: 'Paimon Transfer',
    category: 'Coming soon',
    tagline: 'Peer-to-peer file transfer, Snapdrop-style',
    description:
      'Send files directly between devices over WebRTC — no upload, no server, no size limits. Same privacy-first ethos as the rest of the family.',
    url: 'https://github.com/paimonchan/paimon-transfer',
    repo: 'https://github.com/paimonchan/paimon-transfer',
    status: 'soon',
    keywords: ['transfer', 'file', 'share', 'send', 'p2p', 'webrtc', 'snapdrop', 'device'],
    features: ['P2P direct', 'No upload', 'No size limit'],
    slug: 'paimon-transfer*',
  },
  {
    id: 'paimon-scan',
    name: 'Paimon Scan',
    category: 'Coming soon',
    tagline: 'Find a manga title from an image',
    description:
      'Scan a manga, manhwa or manhua page and find out what series it is — reverse image lookup that returns the title. No more wondering which manga that panel is from.',
    url: 'https://github.com/paimonchan/paimon-scan',
    repo: 'https://github.com/paimonchan/paimon-scan',
    status: 'soon',
    keywords: ['scan', 'scanner', 'manga', 'manhwa', 'manhua', 'identify', 'title', 'reverse', 'image', 'lookup', 'panel'],
    features: ['Reverse image search', 'Title lookup', 'Panel matching'],
    slug: 'paimon-scan*',
  },
  {
    id: 'cinematic-bible',
    name: 'Cinematic Bible',
    category: 'Apps',
    tagline: 'Reference for 424 cinematography techniques',
    description:
      'A fast, static reference for 424 cinematography techniques: camera movement, framing, lighting, composition, colour, editing and look presets. Each entry names the narrative job, how it works, when to use it, the mistakes it gets confused with, a ready prompt, and a motion demo, with search, categories and bookmarks. No backend, 100% client-side.',
    url: 'https://paimonchan.github.io/cinematic-bible/',
    repo: 'https://github.com/paimonchan/cinematic-bible',
    status: 'live',
    keywords: ['cinematography', 'film', 'camera', 'movement', 'framing', 'lighting', 'composition', 'colour', 'editing', 'shot', 'prompt', 'reference'],
    features: ['424 techniques', 'Motion demos', 'Ready prompts'],
    slug: 'cinematic-bible',
  },
  {
    id: 'upskill',
    name: 'Upskill',
    category: 'Apps',
    tagline: 'A staged learning path for systems engineering',
    description:
      'A staged learning path for systems engineering, built from university-grade sources (MIT 6.5840 distributed systems, CMU 15-445 database internals, the PostgreSQL manual, Google SRE books, PortSwigger Web Security Academy, Hugging Face agent courses and more). The material for every module is written out on the site itself, with key points, practice work, a per-module progress marker and a compact reading mode. No backend, 100% client-side.',
    url: 'https://paimonchan.github.io/upskill/',
    repo: 'https://github.com/paimonchan/upskill',
    status: 'live',
    keywords: ['learn', 'study', 'upskill', 'curriculum', 'roadmap', 'system design', 'distributed', 'database', 'postgresql', 'sql', 'security', 'web security', 'sre', 'reliability', 'cloud', 'agents', 'mcp', 'staff engineer'],
    features: ['11 sources', '167 modules written out', 'Progress tracker'],
    slug: 'upskill',
  },
]

/* --- Home page meta --- */

const DEFAULT_OG_IMAGE = `${SITE_URL}/og-image.svg`
const DEFAULT_OG_ALT = 'paimonchan.io - a hub of io projects by paimonchan'

export const HOME_SEO = {
  title: 'paimonchan.io — Free, Open Source, Privacy-First Web Tools & Real-Time Apps',
  description:
    'A curated directory of free, open source, privacy-first web tools and real-time apps by paimonchan. In-browser data converters (JSON, CSV, Excel), collaborative whiteboards, and more. No sign-up, no tracking, 100% client-side.',
  keywords:
    'paimonchan, paimonchan.io, paimon tools, paimon board, paimon news, io projects, github pages, web tools, browser tools, json csv excel, whiteboard, tech news',
  ogImage: DEFAULT_OG_IMAGE,
  ogImageAlt: DEFAULT_OG_ALT,
  // Keyword-rich, crawlable HTML for the <noscript> / prerendered body.
  // Relative-friendly: this is the user-site root, so links are absolute.
  bodyHtml: buildHomeBodyHtml(),
}

function buildHomeBodyHtml() {
  const items = SITES.map((s) => {
    let extra = ''
    if (s.id === 'paimon-tools') {
      extra = ' Includes 16+ tools: JSON to CSV, CSV to JSON, JSON to Excel, Excel to JSON, CSV to Excel, Excel to CSV, JSON Formatter, JSON Minifier, YAML to JSON, JSON to YAML, Base64 Encode/Decode, SHA-256 Hash, UUID Generator, Diff Tool, Text Delimiter, Combine Files, and a Code Playground (JavaScript, TypeScript, Python, HTML).'
    }
    return `      <li><a href="${s.url}"><strong>${s.name}</strong> - ${s.tagline}. ${s.description}${extra}</a></li>`
  }).join('\n')
  return `<h1>paimonchan.io - a hub of io projects</h1>
  <p>A directory of paimonchan's io projects. Every site runs in your browser. Privacy-first, no tracking, no sign-up.</p>
  <h2>Projects</h2>
  <ul>
${items}
  </ul>`
}

/* --- JSON-LD structured data --- */

/**
 * Builds the structured data for the home page.
 *
 * Two graphs:
 *  - CollectionPage: the gateway itself, with an ItemList of every project as
 *    its mainEntity. Search engines use this to understand "this page is an
 *    index of these things", which is exactly what a directory is.
 *  - Person: the author/publisher, so Google can link the site to its author.
 *
 * Each ItemList entry is a full SoftwareApplication (not a bare ListItem), so
 * individual projects can show up as rich results on their own.
 */
export function jsonLdFor() {
  const author = { '@type': 'Person', name: 'paimonchan', url: 'https://github.com/paimonchan' }

  const applications = SITES.map((s) => ({
    '@type': 'SoftwareApplication',
    name: s.name,
    description: s.description,
    url: s.url,
    applicationCategory: s.category === 'Tools' ? 'DeveloperApplication' : 'WebApplication',
    operatingSystem: 'Any (web browser)',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    author,
  }))

  const collectionPage = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'paimonchan.io',
    url: `${SITE_URL}/`,
    description: HOME_SEO.description,
    inLanguage: 'en',
    isPartOf: { '@type': 'WebSite', name: 'paimonchan.io', url: `${SITE_URL}/` },
    author,
    publisher: author,
    mainEntity: {
      '@type': 'ItemList',
      name: 'io projects',
      numberOfItems: SITES.length,
      itemListElement: applications,
    },
  }

  return [collectionPage]
}

/**
 * Breadcrumb for the gateway itself - just a single root node, since this is
 * the top of the hierarchy. Kept as a separate JSON-LD block to match the
 * paimon-tools token layout and to give crawlers an explicit root breadcrumb.
 */
export function breadcrumbLdFor() {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: 'paimonchan.io',
        item: `${SITE_URL}/`,
      },
    ],
  }
}

/**
 * HTML string for the <noscript> block — a plain, crawlable list of every
 * live io site so search engines (and JS-disabled visitors) get real content
 * instead of an empty SPA shell.
 */
export function noscriptBodyFor() {
  const live = SITES.filter((s) => s.status === 'live')
  const items = live
    .map(
      (s) =>
        `      <li><a href="${s.url}">${s.name}</a> - ${s.tagline}</li>`
    )
    .join('\n')
  return `<h1>paimonchan.io - a hub of io projects</h1>
    <p>${HOME_SEO.description}</p>
    <p>This page normally shows an interactive directory of sites. Without
      JavaScript you can still reach them directly:</p>
    <ul>
${items}
    </ul>`
}
