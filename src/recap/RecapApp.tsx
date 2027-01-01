/**
 * Rekap harian — halaman terpisah di gateway, satu halaman per hari.
 *
 * Susunan: satu kolom baca di tengah, rail navigasi di kiri pada layar lebar.
 * Urutan isi: header, hero (tanggal, ringkasan, komposisi), sorotan, lalu satu
 * panel per kelompok berisi baris-baris kejadian. Di ponsel rail dilipat jadi
 * pencarian, deretan chip kelompok yang menempel di bawah header, dan baris
 * progres baca.
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CalendarDays,
  Check,
  ChevronDown,
  ExternalLink,
  Search,
  X,
} from 'lucide-react'

import ThemeToggle from '../components/ThemeToggle'
import BrandMark from '../components/BrandMark'
import {
  clockTime,
  dayOf,
  groupVar,
  loadDay,
  loadIndex,
  longDate,
  shortDate,
  type RecapDoc,
  type RecapGroup,
  type RecapHighlight,
  type RecapIndex,
  type RecapIndexEntry,
  type RecapItem,
} from './recap-data'

const SEARCH_KEY = '/'
const READ_KEY = 'paimon.recap.read'
const VISIT_KEY = 'paimon.recap.lastVisit'
const RINGKAS_KEY = 'paimon.recap.dense'
const FRESH_CAP_HOURS = 12

/**
 * "Baru" diukur dari kunjungan sebelumnya, bukan dari jam dinding: yang
 * ditandai adalah kejadian yang terbit setelah halaman ini terakhir dibuka.
 * Kalau sudah lama tidak dibuka, batasnya dipatok 12 jam supaya tidak semua
 * baris ikut ditandai.
 */
function freshFloor(lastVisit: number) {
  return Math.max(lastVisit, Date.now() - FRESH_CAP_HOURS * 3600 * 1000)
}

function isFresh(iso: string | null, since: number) {
  if (!iso) return false
  const t = new Date(iso).getTime()
  return !Number.isNaN(t) && t > since
}

type ReadMap = Record<string, string[]>

function loadRead(): ReadMap {
  try {
    return JSON.parse(localStorage.getItem(READ_KEY) || '{}') as ReadMap
  } catch {
    return {}
  }
}

/** Menandai potongan teks yang cocok dengan pencarian, tanpa mengubah sisanya. */
function Highlight({ text, q }: { text: string; q: string }) {
  const needle = q.trim()
  if (!needle) return <>{text}</>
  const safe = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const parts = text.split(new RegExp(`(${safe})`, 'ig'))
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <mark key={i} className="recap-mark">
            {part}
          </mark>
        ) : (
          part
        ),
      )}
    </>
  )
}

function RecapHeader({ progress }: { progress: number }) {
  return (
    <header className="sticky top-0 z-30 border-b border-ink-800 bg-ink-950/95 backdrop-blur-sm">
      {/* Garis tipis: seberapa jauh pembaca sudah turun di halaman ini. */}
      <div
        className="absolute bottom-0 left-0 h-[2px] rounded-tr-full bg-honey-400/90 transition-[width] duration-150"
        style={{ width: `${Math.round(progress * 100)}%` }}
        aria-hidden="true"
      />
      <div className="mx-auto flex h-14 max-w-[1040px] items-center justify-between gap-3 px-4 sm:px-6">
        <a href="/" className="flex items-center gap-2.5" aria-label="paimonchan.io">
          <BrandMark size={26} />
          <div className="leading-none">
            <div className="font-display text-[14px] font-700 text-ink-50">
              paimonchan<span className="text-honey-400">.io</span>
            </div>
            <div className="mt-0.5 text-[10.5px] text-ink-400">a hub of io projects</div>
          </div>
        </a>
        <div className="flex items-center gap-2">
          <a
            href="/"
            className="hidden rounded-lg border border-ink-700 px-2.5 py-1.5 text-xs font-500 text-ink-300 transition-colors hover:border-ink-500 hover:text-ink-100 sm:block"
          >
            Gateway
          </a>
          <a
            href="/recap.html"
            aria-current="page"
            className="flex items-center gap-1.5 rounded-lg border border-honey-600/50 bg-honey-500/10 px-2.5 py-2 text-xs font-600 text-honey-200 sm:py-1.5"
          >
            <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
            Rekap
          </a>
          <ThemeToggle />
        </div>
      </div>
    </header>
  )
}

/** Satu blok kecil di rail navigasi kiri. */
function NavBlock({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="shrink-0 border-b border-ink-800/70 px-4 py-2.5">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <h2 className="text-[12.5px] font-600 text-ink-300">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  )
}

function DateStepper({
  index,
  date,
  step,
}: {
  index: RecapIndex | null
  date: string
  step: (dir: number) => void
}) {
  const i = index ? index.dates.indexOf(date) : -1
  const hasOlder = !!index && i >= 0 && i < index.dates.length - 1
  const hasNewer = i > 0
  const latest = !!index && date === index.dates[0]
  const btn =
    'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-ink-700 text-ink-200 transition-colors hover:border-ink-500 hover:text-ink-50 disabled:opacity-30 disabled:hover:border-ink-700'
  return (
    <div className="flex items-center gap-1.5">
      <button type="button" onClick={() => step(1)} disabled={!hasOlder} className={btn} aria-label="Hari sebelumnya">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
      </button>
      <span className="flex h-10 flex-1 items-center justify-center whitespace-nowrap rounded-xl border border-ink-700 bg-ink-950/40 px-1.5 text-center font-mono text-[11px] text-ink-100">
        {date ? (latest ? `terbaru ${shortDate(date)}` : shortDate(date)) : 'memuat'}
      </span>
      <button type="button" onClick={() => step(-1)} disabled={!hasNewer} className={btn} aria-label="Hari berikutnya">
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  )
}

function SearchBox({
  query,
  setQuery,
  inputRef,
}: {
  query: string
  setQuery: (v: string) => void
  inputRef: RefObject<HTMLInputElement | null>
}) {
  return (
    <div className="relative">
      <Search
        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400"
        aria-hidden="true"
      />
      <input
        ref={inputRef}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Cari kejadian"
        aria-label="Cari kejadian"
        className="h-10 w-full rounded-xl border border-ink-700 bg-ink-950/40 pl-9 pr-9 text-[14px] text-ink-100 placeholder:text-ink-400 transition-colors focus:border-honey-600/70"
      />
      {query ? (
        <button
          type="button"
          onClick={() => setQuery('')}
          aria-label="Kosongkan pencarian"
          className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-ink-400 hover:text-ink-100"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  )
}

/** Sumber agregator: chip penerbitnya tidak menunjukkan situs asal, jadi domainnya tetap ditampilkan. */
const AGGREGATORS = new Set(['Hacker News', 'arXiv', 'HF Daily Papers', 'HF Trending', 'GitHub'])

function ItemRow({
  item,
  date,
  ringkas,
  read,
  onOpen,
  freshSince,
  order,
  q,
}: {
  item: RecapItem
  date: string
  ringkas?: boolean
  read?: boolean
  onOpen?: (id: string) => void
  freshSince?: number
  /** Posisi baris, dipakai untuk atribut --i di CSS. */
  order?: number
  q: string
}) {
  const time = clockTime(item.time)
  const late = dayOf(item.time) && dayOf(item.time) !== date
  const fresh = isFresh(item.time, freshSince ?? 0)
  const others = item.extra?.lainnya ?? []
  const extraSources = item.sources.length + others.length - 1
  const sourceTitle = [...item.sources.slice(1), ...others.map((o) => o.source)].join(', ')
  const showDomain =
    !!item.domain && AGGREGATORS.has(item.sources[0]) && !item.domain.includes(item.sources[0])

  return (
    <article
      data-read={read ? '1' : '0'}
      style={{ '--accent': groupVar(item.group), '--i': order ?? 0 } as CSSProperties}
      className="recap-row relative"
    >
      {/* Seluruh baris satu tautan supaya jalur kliknya lebar, bukan cuma judul. */}
      <a
        href={item.url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => onOpen?.(item.id)}
        className="group/row flex gap-3 px-4 py-3 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-honey-500 sm:gap-4 sm:px-5 sm:py-3.5"
      >
        <div className="w-10 shrink-0 pt-1 text-right sm:w-12">
          <span className="font-mono text-[12.5px] text-ink-300">{time}</span>
          {fresh ? (
            <span className="mt-1 flex justify-end" title="Terbit beberapa jam terakhir">
              <span className="block h-1.5 w-1.5 rounded-full bg-honey-400" />
            </span>
          ) : null}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-pretty font-serif text-[19px] font-600 leading-[1.27] text-ink-50 sm:text-[21px]">
            <span className="inline-flex items-baseline gap-1.5">
              <span>
                <Highlight text={item.title} q={q} />
              </span>
              <ExternalLink
                className="h-3.5 w-3.5 shrink-0 translate-y-px text-ink-500 transition-colors group-hover/row:text-honey-300"
                aria-hidden="true"
              />
            </span>
          </h3>
          {item.summary && !ringkas ? (
            <p className="recap-sum clamp-2 mt-1.5 text-pretty text-[15px] leading-[1.62] text-ink-200">
              <Highlight text={item.summary} q={q} />
            </p>
          ) : null}
          <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] leading-relaxed text-ink-300">
            {fresh ? <span className="font-500 text-honey-200 sm:hidden">baru</span> : null}
            <span className="font-600 text-ink-100">{item.sources[0]}</span>
            {extraSources > 0 ? (
              <span className="text-honey-300" title={`Juga dari ${sourceTitle}`}>
                +{extraSources} sumber
              </span>
            ) : null}
            {item.metric && item.metric.value ? (
              <span className="font-mono">
                {item.metric.value} {item.metric.label}
              </span>
            ) : null}
            {late ? <span>terbit {shortDate(dayOf(item.time))}</span> : null}
            {showDomain ? <span>{item.domain}</span> : null}
            {read ? (
              <span className="inline-flex items-center gap-1 text-ink-400">
                <Check className="h-3 w-3" aria-hidden="true" />
                dibaca
              </span>
            ) : null}
          </div>
        </div>
      </a>
    </article>
  )
}

function GroupSection({
  g,
  no,
  date,
  ringkas,
  readSet,
  freshSince,
  q,
  markRead,
  closed,
  toggleClosed,
}: {
  g: RecapGroup
  /** Nomor urut bagian, 1 based, dari urutan dokumen. */
  no: number
  date: string
  ringkas: boolean
  readSet: Set<string>
  freshSince: number
  q: string
  markRead: (id: string) => void
  closed: boolean
  toggleClosed: () => void
}) {
  const sisa = g.items.filter((it) => !readSet.has(it.id)).length
  return (
    <section
      id={`g-${g.id}`}
      data-group-section={g.id}
      style={{ '--accent': groupVar(g.id) } as CSSProperties}
      className="scroll-mt-[156px] lg:scroll-mt-[100px]"
    >
      {/*
        Pita kelompok menempel di bawah header saat digulir, jadi posisi baca
        selalu kelihatan walau daftarnya panjang. Yang sticky adalah h2-nya,
        bukan tombol di dalamnya: elemen sticky hanya bergerak di dalam kotak
        induknya, dan induk tombol ini cuma setinggi tombolnya sendiri.
      */}
      <h2 className="recap-band sticky top-[109px] z-20 mb-2.5 overflow-hidden rounded-2xl lg:top-14">
        <button
          type="button"
          onClick={toggleClosed}
          aria-expanded={!closed}
          aria-controls={`list-${g.id}`}
          className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left sm:gap-3"
        >
          <span
            className="font-serif text-[22px] font-600 leading-none sm:text-[26px]"
            style={{ color: groupVar(g.id) }}
            aria-hidden="true"
          >
            {String(no).padStart(2, '0')}
          </span>
          <span className="font-serif text-[19px] font-600 leading-tight text-ink-50 sm:text-[22px]">{g.label}</span>
          <span className="rounded-full bg-ink-950/50 px-2 py-0.5 font-mono text-[12px] font-600 leading-tight text-ink-50">
            {g.items.length}
          </span>
          {sisa > 0 && sisa < g.items.length ? (
            <span className="text-[12px] font-500 text-ink-50/90">{sisa} belum dibaca</span>
          ) : null}
          <span className="ml-auto flex min-w-0 items-center gap-2">
            <span className="hidden truncate text-[12.5px] text-ink-100/85 md:inline">{g.note}</span>
            <ChevronDown
              className={`h-4 w-4 shrink-0 text-ink-50/80 transition-transform ${closed ? '-rotate-90' : ''}`}
              aria-hidden="true"
            />
          </span>
        </button>
      </h2>
      {!closed ? (
        <div id={`list-${g.id}`} className="recap-card recap-panel-group overflow-hidden rounded-2xl border">
          {g.items.map((it, n) => (
            <ItemRow
              key={it.id}
              item={it}
              date={date}
              ringkas={ringkas}
              read={readSet.has(it.id)}
              onOpen={markRead}
              freshSince={freshSince}
              order={Math.min(n, 12)}
              q={q}
            />
          ))}
        </div>
      ) : null}
    </section>
  )
}

function Highlights({ items, q }: { items: RecapHighlight[]; q: string }) {
  if (!items.length) return null
  return (
    <section className="recap-card mt-4 overflow-hidden rounded-2xl border px-4 py-4 sm:px-5 sm:py-4">
      <h2 className="mb-1.5 flex items-baseline gap-2">
        <span className="font-serif text-[18px] font-600 leading-tight text-ink-50">Sorotan hari ini</span>
        <span className="font-mono text-[12px] text-ink-400">{items.length}</span>
      </h2>
      <ol className="recap-hair">
        {items.map((h, i) => (
          <li key={h.url + i}>
            <a href={h.url} target="_blank" rel="noopener noreferrer" className="group/hl flex gap-3 py-2">
              <span
                className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg font-mono text-[11.5px] font-500"
                style={{
                  // 80% warna kelompok dicampur ke warna teks utama: di gelap
                  // jadi lebih terang, di terang jadi lebih pekat, jadi angka
                  // tetap terbaca di kedua tema.
                  color: `color-mix(in srgb, ${groupVar(h.group)} 80%, var(--color-ink-50))`,
                  backgroundColor: `color-mix(in srgb, ${groupVar(h.group)} 16%, transparent)`,
                  boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${groupVar(h.group)} 30%, transparent)`,
                }}
              >
                {String(i + 1).padStart(2, '0')}
              </span>
              <span className="min-w-0">
                <span className="block text-pretty font-serif text-[15.5px] font-500 leading-[1.3] text-ink-100 transition-colors group-hover/hl:text-honey-200">
                  <Highlight text={h.title} q={q} />
                </span>
                <span className="mt-0.5 block text-pretty text-[12px] leading-[1.5] text-ink-400">{h.why}</span>
              </span>
            </a>
          </li>
        ))}
      </ol>
    </section>
  )
}

function ArchiveList({
  entries,
  date,
  go,
}: {
  entries: RecapIndexEntry[]
  date: string
  go: (d: string) => void
}) {
  return (
    <ul className="mt-2.5 flex flex-col gap-0.5">
      {entries.map((e) => (
        <li key={e.date}>
          <a
            href={`?d=${e.date}`}
            onClick={(ev) => {
              ev.preventDefault()
              go(e.date)
            }}
            aria-current={e.date === date ? 'page' : undefined}
            className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-[13px] transition-colors ${
              e.date === date ? 'bg-ink-800/70 text-ink-50' : 'text-ink-300 hover:bg-ink-800/50 hover:text-ink-100'
            }`}
          >
            <span>{shortDate(e.date)}</span>
            <span className="font-mono text-[11.5px] text-ink-400">{e.total}</span>
          </a>
        </li>
      ))}
    </ul>
  )
}

export default function RecapApp() {
  const [index, setIndex] = useState<RecapIndex | null>(null)
  const [doc, setDoc] = useState<RecapDoc | null>(null)
  const [date, setDate] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [ringkas, setRingkas] = useState(
    () => typeof localStorage !== 'undefined' && localStorage.getItem(RINGKAS_KEY) === '1',
  )
  const [active, setActive] = useState('')
  const [read, setRead] = useState<ReadMap>(() => loadRead())
  const [lastVisit] = useState(() => {
    let prev = 0
    try {
      prev = Number(localStorage.getItem(VISIT_KEY) || 0)
      localStorage.setItem(VISIT_KEY, String(Date.now()))
    } catch {
      /* abaikan */
    }
    return prev
  })
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [leadOpen, setLeadOpen] = useState(false)
  const [closed, setClosed] = useState<Record<string, boolean>>({})
  const [showTop, setShowTop] = useState(false)
  const [scrollProgress, setScrollProgress] = useState(0)
  const searchRef = useRef<HTMLInputElement>(null)
  const railRef = useRef<HTMLElement>(null)
  const [railMore, setRailMore] = useState(false)

  const readSet = useMemo(() => new Set(read[date] ?? []), [read, date])

  const markRead = useCallback(
    (id: string) => {
      setRead((prev) => {
        const list = prev[date] ?? []
        if (list.includes(id)) return prev
        const next = { ...prev, [date]: [...list, id] }
        try {
          localStorage.setItem(READ_KEY, JSON.stringify(next))
        } catch {
          /* kuota penuh atau mode privat: abaikan, halaman tetap jalan */
        }
        return next
      })
    },
    [date],
  )

  const resetRead = useCallback(() => {
    setRead((prev) => {
      const next = { ...prev }
      delete next[date]
      try {
        localStorage.setItem(READ_KEY, JSON.stringify(next))
      } catch {
        /* abaikan */
      }
      return next
    })
  }, [date])

  const toggleRingkas = useCallback((next: boolean) => {
    setRingkas(next)
    try {
      localStorage.setItem(RINGKAS_KEY, next ? '1' : '0')
    } catch {
      /* abaikan */
    }
  }, [])

  // Index first, then the day it points at (`?d=` wins when it exists).
  useEffect(() => {
    let alive = true
    loadIndex()
      .then((idx) => {
        if (!alive) return
        setIndex(idx)
        const want = new URLSearchParams(location.search).get('d')
        const first = want && idx.dates.includes(want) ? want : idx.dates[0] ?? ''
        if (!first) throw new Error('belum ada rekap yang terbit')
        setDate(first)
        return loadDay(first)
      })
      .then((d) => {
        if (!alive || !d) return
        setDoc(d)
        setLoading(false)
      })
      .catch((err) => {
        if (!alive) return
        setError(String(err?.message || err))
        setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [])

  const go = useCallback((next: string) => {
    if (!next) return
    setLoading(true)
    setError('')
    setQuery('')
    setUnreadOnly(false)
    setLeadOpen(false)
    window.scrollTo({ top: 0 })
    loadDay(next)
      .then((d) => {
        setDoc(d)
        setDate(next)
        setClosed({})
        history.replaceState(null, '', `?d=${next}`)
      })
      .catch((err) => setError(String(err?.message || err)))
      .finally(() => setLoading(false))
  }, [])

  const step = useCallback(
    (dir: number) => {
      if (!index) return
      const i = index.dates.indexOf(date)
      const next = index.dates[i + dir]
      if (next) go(next)
    },
    [index, date, go],
  )

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const typing = (e.target as HTMLElement | null)?.tagName === 'INPUT'
      if (e.key === SEARCH_KEY && !typing) {
        e.preventDefault()
        searchRef.current?.focus()
      }
      if (typing) return
      if (e.key === 'ArrowLeft') step(1) // arsip urut menurun: kiri = hari sebelumnya
      if (e.key === 'ArrowRight') step(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [step])

  /* Rail setinggi layar; kalau isinya lebih panjang ia menggulir di dalam. */
  useEffect(() => {
    const el = railRef.current
    if (!el) return
    const check = () => {
      const sisa = el.scrollHeight - el.clientHeight - el.scrollTop
      setRailMore(sisa > 24)
    }
    check()
    el.addEventListener('scroll', check, { passive: true })
    const ro = new ResizeObserver(check)
    ro.observe(el)
    return () => {
      el.removeEventListener('scroll', check)
      ro.disconnect()
    }
  }, [doc])

  useEffect(() => {
    let raf = 0
    const onScroll = () => {
      if (raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        const max = document.documentElement.scrollHeight - window.innerHeight
        setScrollProgress(max > 0 ? Math.min(1, window.scrollY / max) : 0)
        setShowTop(window.scrollY > 700)
      })
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    onScroll()
    return () => {
      window.removeEventListener('scroll', onScroll)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [doc])

  const visible = useMemo(() => {
    if (!doc) return []
    const q = query.trim().toLowerCase()
    return doc.groups
      .map((g) => ({
        ...g,
        items: g.items.filter((it) => {
          if (unreadOnly && readSet.has(it.id)) return false
          if (!q) return true
          return (it.title + ' ' + it.summary + ' ' + it.sources.join(' ')).toLowerCase().includes(q)
        }),
      }))
      .filter((g) => g.items.length)
  }, [doc, query, unreadOnly, readSet])

  // Rail kiri menyorot kelompok yang sedang lewat di layar.
  useEffect(() => {
    const nodes = [...document.querySelectorAll<HTMLElement>('section[data-group-section]')]
    if (!nodes.length) return
    const io = new IntersectionObserver(
      (entries) => {
        const onScreen = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]
        if (onScreen) setActive(onScreen.target.getAttribute('data-group-section') || '')
      },
      { rootMargin: '-140px 0px -62% 0px', threshold: 0 },
    )
    nodes.forEach((n) => io.observe(n))
    return () => io.disconnect()
  }, [visible, date])

  const shown = visible.reduce((n, g) => n + g.items.length, 0)
  const total = doc?.total ?? 0
  // Tanpa riwayat kunjungan, tidak ada yang bisa dibandingkan: jangan tandai apa pun.
  const freshSince = useMemo(
    () => (lastVisit ? freshFloor(lastVisit) : Number.POSITIVE_INFINITY),
    [lastVisit],
  )
  const freshCount = useMemo(
    () => (doc ? doc.groups.reduce((n, g) => n + g.items.filter((it) => isFresh(it.time, freshSince)).length, 0) : 0),
    [doc, freshSince],
  )
  const readCount = readSet.size
  const readProgress = total ? Math.min(1, readCount / total) : 0
  const lateCount = doc
    ? doc.groups.reduce(
        (n, g) => n + g.items.filter((it) => dayOf(it.time) && dayOf(it.time) !== doc.date).length,
        0,
      )
    : 0

  const groupCounts = useMemo(
    () => (doc ? doc.groups.map((g) => ({ id: g.id, label: g.label, count: g.count })) : []),
    [doc],
  )

  /** Porsi tiap kelompok, dipakai bilah komposisi di hero. */
  const komposisi = useMemo(() => {
    const list = doc?.groups.filter((g) => g.count > 0) ?? []
    const sum = list.reduce((n, g) => n + g.count, 0)
    return list.map((g) => ({ id: g.id, label: g.label, count: g.count, pct: sum ? (g.count / sum) * 100 : 0 }))
  }, [doc])

  /**
   * Jendela waktu hari itu, dihitung dari kejadian yang memang terbit hari ini
   * saja supaya batch lama tidak melebarkan rentangnya.
   */
  const rentangJam = useMemo(() => {
    if (!doc) return ''
    const jam = doc.groups
      .flatMap((g) => g.items)
      .filter((it) => it.time && dayOf(it.time) === doc.date)
      .map((it) => it.time as string)
      .sort()
    if (jam.length < 2) return ''
    return `${clockTime(jam[0])} sampai ${clockTime(jam[jam.length - 1])}`
  }, [doc])

  /** Sumber paling banyak menyumbang, ditampilkan di lipatan catatan. */
  const topSources = useMemo(() => {
    if (!doc) return [] as [string, number][]
    const tally = new Map<string, number>()
    doc.groups
      .flatMap((g) => g.items)
      .forEach((it) => {
        const name = it.sources[0]
        if (name) tally.set(name, (tally.get(name) ?? 0) + 1)
      })
    return [...tally.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  }, [doc])

  const jump = useCallback((id: string) => {
    // Kelompok yang sedang dilipat dibuka dulu supaya tujuannya ada.
    setClosed((c) => (c[id] ? { ...c, [id]: false } : c))
    const el = document.getElementById(`g-${id}`)
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    setActive(id)
  }, [])

  const filtered = !!query.trim() || unreadOnly

  return (
    <div className="recap-canvas flex min-h-screen flex-col bg-ink-950 text-ink-100">
      <a className="skip-link" href="#main">
        Lompat ke isi
      </a>
      <RecapHeader progress={scrollProgress} />

      <main id="main" className="mx-auto w-full max-w-[1040px] flex-1 px-4 pb-12 pt-5 sm:px-6 sm:pt-7">
        <div className="grid gap-6 lg:grid-cols-[212px_minmax(0,1fr)] lg:items-start lg:gap-8">
          {/* ------------------------------------------------------------ rail */}
          <aside
            ref={railRef}
            className="recap-card hidden rounded-2xl border lg:sticky lg:top-[72px] lg:flex lg:h-[calc(100vh-88px)] lg:flex-col lg:overflow-y-auto"
          >
            <NavBlock title="Tanggal">
              <DateStepper index={index} date={date} step={step} />
              {doc ? (
                <p className="mt-2.5 font-mono text-[12px] text-ink-300">diperbarui {clockTime(doc.generated_at)} WIB</p>
              ) : null}
            </NavBlock>

            <NavBlock title="Cari">
              <SearchBox query={query} setQuery={setQuery} inputRef={searchRef} />
            </NavBlock>

            <NavBlock title="Kelompok">
              <ul className="flex flex-col gap-0.5">
                {groupCounts.map((g) => (
                  <li key={g.id}>
                    <button
                      type="button"
                      onClick={() => jump(g.id)}
                      aria-current={active === g.id ? 'true' : undefined}
                      style={{ '--accent': groupVar(g.id) } as CSSProperties}
                      className={`recap-navitem flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1 text-left text-[13px] transition-colors ${
                        active === g.id
                          ? 'is-active text-ink-50'
                          : 'text-ink-300 hover:bg-ink-800/60 hover:text-ink-100'
                      }`}
                    >
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: groupVar(g.id) }}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1 truncate">{g.label}</span>
                      <span className="font-mono text-[11.5px] text-ink-400">{g.count}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </NavBlock>

            <NavBlock
              title="Bacaan"
              actions={
                readCount ? (
                  <button
                    type="button"
                    onClick={resetRead}
                    className="text-[11.5px] font-500 text-honey-300 hover:text-honey-200"
                  >
                    Reset
                  </button>
                ) : null
              }
            >
              <div className="flex items-center gap-2.5">
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-ink-700/80">
                  <div
                    className="h-full rounded-full bg-honey-400 transition-[width] duration-300"
                    style={{ width: `${Math.round(readProgress * 100)}%` }}
                  />
                </div>
                <span className="w-9 shrink-0 text-right font-mono text-[12px] text-ink-200">
                  {Math.round(readProgress * 100)}%
                </span>
              </div>
              <p className="mt-2 text-[12.5px] leading-relaxed text-ink-400">
                {readCount ? `${readCount} dari ${total} sudah dibaca` : `${total} kejadian belum dibuka`}
              </p>
              {freshCount ? (
                <p className="mt-1 text-[12.5px] font-500 leading-relaxed text-honey-200">
                  {freshCount} kejadian baru sejak kunjungan terakhir
                </p>
              ) : null}
              <button
                type="button"
                onClick={() => setUnreadOnly((v) => !v)}
                aria-pressed={unreadOnly}
                className={`mt-3 h-9 w-full rounded-xl border px-2 text-[12px] font-500 transition-colors ${
                  unreadOnly
                    ? 'border-honey-600/50 bg-honey-500/10 text-honey-200'
                    : 'border-ink-700 bg-ink-800/40 text-ink-200 hover:border-ink-500 hover:text-ink-50'
                }`}
              >
                {unreadOnly ? 'Tampilkan semua' : 'Sembunyikan yang dibaca'}
              </button>
              <button
                type="button"
                role="switch"
                aria-checked={!ringkas}
                onClick={() => toggleRingkas(!ringkas)}
                className="mt-2 flex h-8 w-full items-center justify-between gap-2 rounded-lg text-left"
              >
                <span className="text-[12.5px] text-ink-300">Tampilkan ringkasan</span>
                <span
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
                    !ringkas ? 'border-honey-600/60 bg-honey-500/80' : 'border-ink-700 bg-ink-800'
                  }`}
                >
                  <span
                    className={`block h-3.5 w-3.5 rounded-full bg-ink-50 shadow transition-transform ${
                      !ringkas ? 'translate-x-[19px]' : 'translate-x-[2px]'
                    }`}
                  />
                </span>
              </button>
            </NavBlock>

            <details className="border-b border-ink-800/70 px-4 py-3.5">
              <summary className="cursor-pointer text-[12.5px] font-600 text-ink-300">
                Arsip, {index?.dates.length ?? 0} hari
              </summary>
              {index ? <ArchiveList entries={index.entries} date={date} go={go} /> : null}
            </details>

            <p className="mt-auto border-t border-ink-800/70 px-4 py-2.5 text-[11.5px] leading-snug text-ink-300">
              Tekan / untuk cari, panah kiri kanan ganti hari.
            </p>

            {railMore ? (
              <p className="recap-fade-bottom pointer-events-none sticky bottom-0 hidden pb-2.5 pt-10 text-center font-mono text-[11px] text-ink-300 lg:block">
                <ChevronDown className="mx-auto mb-0.5 h-3.5 w-3.5 text-ink-400" aria-hidden="true" />
                geser untuk lanjut
              </p>
            ) : null}
          </aside>

          {/* ------------------------------------------------------------ kolom baca */}
          <div className="min-w-0">
            <section className="recap-card overflow-hidden rounded-3xl border">
              {doc && komposisi.length ? (
                <div
                  className="recap-spectrum flex h-1.5 w-full gap-px"
                  role="img"
                  aria-label={`Komposisi kejadian per kelompok: ${komposisi
                    .map((k) => `${k.label} ${k.count}`)
                    .join(', ')}`}
                >
                  {komposisi.map((k) => (
                    <span
                      key={k.id}
                      title={`${k.label}: ${k.count} kejadian`}
                      style={{ backgroundColor: groupVar(k.id), flexGrow: k.count, flexBasis: 0 }}
                      className="h-full min-w-[3px]"
                    />
                  ))}
                </div>
              ) : null}
              <div className="p-5 sm:p-7">
                <div className="lg:hidden">
                  <DateStepper index={index} date={date} step={step} />
                </div>
                <p className="mt-4 font-mono text-[11px] uppercase tracking-[0.18em] text-ink-300 lg:mt-0">
                  Rekap harian
                </p>
                <h1 className="mt-2 text-balance font-serif text-[36px] font-600 leading-[1.02] tracking-[-0.012em] text-ink-50 sm:text-[50px]">
                  {doc ? longDate(doc.date) : loading ? 'Memuat rekap' : 'Rekap tidak tersedia'}
                </h1>
                {doc ? (
                  <div className="mt-3">
                    <p className="text-[14px] leading-[1.55] text-ink-200">
                      {total} kejadian dari {doc.sources.length} sumber, {doc.groups.length} kelompok.
                    </p>
                    {rentangJam || lateCount ? (
                      <p className="mt-1 font-mono text-[12px] leading-[1.6] text-ink-300">
                        {rentangJam ? `jendela ${rentangJam} WIB` : ''}
                        {rentangJam && lateCount ? ', ' : ''}
                        {lateCount ? (
                          <span title="Kejadian dari sumber yang mengumumkan dengan jeda, misalnya batch arXiv atau blog mingguan.">
                            {lateCount} terbit lebih awal
                          </span>
                        ) : null}
                      </p>
                    ) : null}
                  </div>
                ) : (
                  <p className="mt-3 max-w-[66ch] text-[13.5px] leading-[1.6] text-ink-300">
                    Semua kejadian hari ini dari berita dunia, Indonesia, pasar, tech, AI, video, sains, repo, dan
                    tulisan.
                  </p>
                )}
                {doc ? (
                  <div className="mt-4 space-y-[3px]" aria-hidden="true">
                    <div className="h-[2px] w-full rounded-full bg-ink-700/80" />
                    <div className="h-px w-full bg-ink-800/80" />
                  </div>
                ) : null}
                {doc && doc.narrative.length ? (
                  <div className="mt-4">
                    <ol className="space-y-3">
                      {doc.narrative.map((n, idx) => (
                        <li key={idx} className="flex gap-3">
                          <span
                            className="mt-[11px] h-1.5 w-1.5 shrink-0 rounded-full bg-honey-400"
                            aria-hidden="true"
                          />
                          <p
                            className={`max-w-[62ch] text-pretty font-serif text-[16px] font-400 leading-[1.52] text-ink-100 sm:text-[17.5px] sm:leading-[1.55] ${
                              leadOpen ? '' : 'recap-lead-clamp'
                            }`}
                          >
                            {n.title ? <b className="font-600 text-ink-50">{n.title} </b> : null}
                            {n.body}
                          </p>
                        </li>
                      ))}
                    </ol>
                    <button
                      type="button"
                      onClick={() => setLeadOpen((v) => !v)}
                      aria-expanded={leadOpen}
                      className="mt-2.5 text-[12.5px] font-500 text-honey-300 hover:text-honey-200 lg:hidden"
                    >
                      {leadOpen ? 'Ringkas lagi' : 'Baca ringkasan lengkap'}
                    </button>
                  </div>
                ) : null}
                {doc && komposisi.length ? (
                  <div className="mt-5 hidden flex-wrap items-center gap-2 lg:flex">
                    <span className="mr-1 font-mono text-[11px] uppercase tracking-[0.16em] text-ink-300">
                      Indeks
                    </span>
                    {komposisi.map((k) => (
                      <button
                        key={k.id}
                        type="button"
                        onClick={() => jump(k.id)}
                        style={{ '--accent': groupVar(k.id) } as CSSProperties}
                        className="recap-indexchip flex h-7 items-center gap-1.5 rounded-lg border border-ink-700 bg-ink-950/40 px-2 text-[12px] text-ink-100"
                      >
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
                          style={{ backgroundColor: groupVar(k.id) }}
                          aria-hidden="true"
                        />
                        {k.label}
                        <span className="font-mono text-[11px] text-ink-300">{k.count}</span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            </section>

            {/* Ponsel: pencarian, chip kelompok yang menempel, progres baca. */}
            <div className="mt-4 lg:hidden">
              <SearchBox query={query} setQuery={setQuery} inputRef={searchRef} />
            </div>

            <div className="sticky top-14 z-20 -mx-4 mt-3 border-b border-ink-800/70 bg-ink-950/95 px-4 py-2 backdrop-blur-md sm:-mx-6 sm:px-6 lg:hidden">
              <div className="recap-hscroll flex gap-2 overflow-x-auto">
                {groupCounts.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => jump(g.id)}
                    style={{ '--accent': groupVar(g.id) } as CSSProperties}
                    aria-current={active === g.id ? 'true' : undefined}
                    className={`recap-chip flex h-9 shrink-0 items-center gap-2 rounded-full border border-ink-700 px-3 text-[13px] text-ink-200 transition-colors ${
                      active === g.id ? 'is-active' : ''
                    }`}
                  >
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: groupVar(g.id) }}
                      aria-hidden="true"
                    />
                    {g.label}
                    <span className="font-mono text-[11.5px] text-ink-400">{g.count}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-3 flex items-center gap-3 lg:hidden">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink-800">
                <div
                  className="h-full rounded-full bg-honey-400 transition-[width] duration-300"
                  style={{ width: `${Math.round(readProgress * 100)}%` }}
                />
              </div>
              <span className="shrink-0 font-mono text-[12px] text-ink-300">
                {readCount}/{total} dibaca
              </span>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2 lg:hidden">
              <button
                type="button"
                onClick={() => setUnreadOnly((v) => !v)}
                aria-pressed={unreadOnly}
                className={`h-9 rounded-xl border px-2.5 text-[12.5px] font-500 transition-colors ${
                  unreadOnly
                    ? 'border-honey-600/50 bg-honey-500/10 text-honey-200'
                    : 'border-ink-700 bg-ink-800/40 text-ink-200 hover:border-ink-500 hover:text-ink-50'
                }`}
              >
                Hanya belum dibaca
              </button>
              <button
                type="button"
                onClick={() => toggleRingkas(!ringkas)}
                aria-pressed={ringkas}
                className={`h-9 rounded-xl border px-2.5 text-[12.5px] font-500 transition-colors ${
                  ringkas
                    ? 'border-honey-600/50 bg-honey-500/10 text-honey-200'
                    : 'border-ink-700 bg-ink-800/40 text-ink-200 hover:border-ink-500 hover:text-ink-50'
                }`}
              >
                Judul saja
              </button>
            </div>
            {!filtered && doc?.highlights.length ? (
              <div className="hidden lg:block">
                <Highlights items={doc.highlights} q={query} />
              </div>
            ) : null}

            {error ? (
              <p className="mt-4 rounded-xl border border-honey-700/50 bg-honey-500/5 px-4 py-3 text-[13px] text-honey-200">
                Data belum bisa dimuat: {error}
              </p>
            ) : null}

            {loading ? <p className="py-14 text-center text-[14px] text-ink-400">Memuat rekap...</p> : null}

            {!loading && shown === 0 && !error ? (
              <p className="recap-card mt-4 rounded-2xl border px-4 py-8 text-center text-[14px] text-ink-400">
                Tidak ada yang cocok. Coba kata kunci lain, atau matikan filter belum dibaca.
              </p>
            ) : null}

            <div className="mt-6 flex flex-col gap-5">
              {visible.map((g) => (
                <GroupSection
                  key={g.id}
                  g={g}
                  no={(doc?.groups.findIndex((dg) => dg.id === g.id) ?? -1) + 1}
                  date={doc?.date ?? date}
                  ringkas={ringkas}
                  readSet={readSet}
                  freshSince={freshSince}
                  q={query}
                  markRead={markRead}
                  closed={!!closed[g.id]}
                  toggleClosed={() => setClosed((c) => ({ ...c, [g.id]: !c[g.id] }))}
                />
              ))}
            </div>

            {!filtered && doc?.highlights.length ? (
              <div className="lg:hidden">
                <Highlights items={doc.highlights} q={query} />
              </div>
            ) : null}

            {index ? (
              <details className="mt-4 border-b border-ink-800/70 pb-2.5 lg:hidden">
                <summary className="cursor-pointer py-2 text-[12.5px] font-600 text-ink-300">
                  Arsip, {index.dates.length} hari
                </summary>
                <ArchiveList entries={index.entries} date={date} go={go} />
              </details>
            ) : null}

            {doc ? (
              <details className="recap-card mt-8 rounded-2xl border px-4 py-2.5 sm:px-5">
                <summary className="cursor-pointer py-1.5 text-[13px] font-600 text-ink-300">
                  Sumber dan catatan{' '}
                  <span className="font-mono text-[12px] font-400 text-ink-400">({doc.sources.length} sumber)</span>
                </summary>
                <div className="pb-2 pt-1">
                  <ul className="flex flex-wrap gap-x-3 gap-y-1.5 text-[12.5px] text-ink-300">
                    {topSources.map(([name, n]) => (
                      <li key={name}>
                        {name} <span className="font-mono text-[11.5px] text-ink-400">{n}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-3 text-[12.5px] leading-relaxed text-ink-400">
                    Dikumpulkan otomatis dari RSS dan API publik: {doc.sources.join(', ')}. Judul yang sama dari
                    beberapa penerbit digabung jadi satu baris. Halaman ini statis, tanpa cookie dan tanpa
                    pelacakan.
                  </p>
                </div>
              </details>
            ) : null}
          </div>
        </div>
      </main>

      {/* Muncul setelah melewati sekitar satu layar, biar tidak menutupi isi di awal. */}
      <button
        type="button"
        onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        aria-label="Kembali ke atas"
        className={`fixed bottom-5 right-5 z-30 flex h-10 w-10 items-center justify-center rounded-full border border-ink-700 bg-ink-900/90 text-ink-200 shadow-lg backdrop-blur transition-all hover:border-honey-600 hover:text-honey-200 ${
          showTop ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-3 opacity-0'
        }`}
      >
        <ArrowUp className="h-4 w-4" aria-hidden="true" />
      </button>

      <footer className="mt-auto border-t border-ink-800 bg-ink-950">
        <div className="mx-auto flex max-w-[1040px] flex-wrap items-center justify-between gap-2 px-4 py-3 text-[11.5px] text-ink-400 sm:px-6">
          <span>paimonchan.io</span>
          <a href="/" className="py-1 transition-colors hover:text-ink-200">
            Kembali ke gateway
          </a>
        </div>
      </footer>
    </div>
  )
}
