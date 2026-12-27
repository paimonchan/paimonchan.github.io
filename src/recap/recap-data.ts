/**
 * Data layer for the recap page.
 *
 * The generator (`tools/recap_ingest.py`) writes two files into `public/data/recap/`:
 *   index.json          -> { updated, dates[], entries[] }
 *   YYYY-MM-DD.json     -> { date, generated_at, total, sources[], groups[], narrative[], highlights[] }
 *
 * Both are fetched at runtime with `cache: 'no-store'` so a fresh push is visible
 * immediately instead of after the CDN's 10 minute window.
 */

export interface Metric {
  label: string
  value: number
}

export interface RecapItem {
  id: string
  group: string
  title: string
  summary: string
  url: string
  sources: string[]
  domain: string
  /** ISO time in the site's display zone, or null for undated items (papers, models). */
  time: string | null
  metric: Metric | null
  tags: string[]
  weight: number
  extra: {
    /** Other outlets that ran the same story, filled by the clustering step. */
    lainnya?: { source: string; url: string; title: string }[]
    komentar?: number
    diskusi?: string
    unduhan?: number
    penulis?: string[]
  }
}

export interface RecapGroup {
  id: string
  label: string
  note: string
  count: number
  items: RecapItem[]
}

export interface RecapHighlight {
  group: string
  title: string
  url: string
  why: string
}

export interface RecapDoc {
  date: string
  generated_at: string
  total: number
  sources: string[]
  groups: RecapGroup[]
  narrative: { title?: string; body: string }[]
  highlights: RecapHighlight[]
}

export interface RecapIndexEntry {
  date: string
  total: number
  groups: Record<string, number>
}

export interface RecapIndex {
  updated: string
  dates: string[]
  entries: RecapIndexEntry[]
}

export const TZ = 'Asia/Jakarta'

/** Group colours live in index.css as `--g-<id>` with a light-theme override. */
export const groups = [
  { id: 'dunia', label: 'Dunia' },
  { id: 'indonesia', label: 'Indonesia' },
  { id: 'bisnis', label: 'Bisnis & Pasar' },
  { id: 'tech', label: 'Tech' },
  { id: 'ai', label: 'AI & Riset' },
  { id: 'video', label: 'Video AI' },
  { id: 'sains', label: 'Sains & Antariksa' },
  { id: 'repo', label: 'Repo & Tools' },
  { id: 'tulisan', label: 'Tulisan' },
]

export const groupLabel = (id: string) => groups.find((g) => g.id === id)?.label ?? id
export const groupVar = (id: string) => `var(--g-${id}, var(--color-honey-400))`

export const longDate = (iso: string) =>
  new Date(iso + 'T00:00:00Z').toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })

export const shortDate = (iso: string) =>
  new Date(iso + 'T00:00:00Z').toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  })

export const clockTime = (iso: string | null) => {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleTimeString('id-ID', {
    timeZone: TZ,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

export const stamp = (iso: string) => {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString('id-ID', {
    timeZone: TZ,
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

export const dayOf = (iso: string | null) => (iso ? iso.slice(0, 10) : '')

export async function loadIndex(): Promise<RecapIndex> {
  const res = await fetch('/data/recap/index.json', { cache: 'no-store' })
  if (!res.ok) throw new Error(`index rekap tidak terbaca (${res.status})`)
  return res.json()
}

export async function loadDay(date: string): Promise<RecapDoc> {
  const res = await fetch(`/data/recap/${date}.json`, { cache: 'no-store' })
  if (!res.ok) throw new Error(`rekap ${date} tidak terbaca (${res.status})`)
  return res.json()
}
