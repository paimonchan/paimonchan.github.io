/**
 * Rekap harian — halaman terpisah di gateway, satu halaman per hari.
 *
 * Tiga kolom di layar lebar:
 *   kiri   panel kontrol: tanggal, arsip, pencarian, daftar kelompok dengan hitungan
 *   tengah isi hari itu, dikelompokkan
 *   kanan  ringkasan dan sorotan
 *
 * Urutan DOM: kontrol, ringkasan, isi. Di layar sempit kolomnya jadi satu dan
 * urutannya mengikuti DOM (kontrol dulu, ringkasan, baru daftar panjang); di
 * layar lebar tiap bagian ditaruh ke kolomnya lewat grid, bukan dengan menukar
 * markup.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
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
  groupLabel,
  groupVar,
  groups,
  loadDay,
  loadIndex,
  longDate,
  shortDate,
  stamp,
  type RecapDoc,
  type RecapHighlight,
  type RecapIndex,
  type RecapItem,
} from './recap-data'

const FILTERS_KEY = '/'
const READ_KEY = 'paimon.recap.read'
const VISIT_KEY = 'paimon.recap.lastVisit'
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

function RecapHeader({ progress }: { progress: number }) {
  return (
    <header className="sticky top-0 z-30 border-b border-ink-800 bg-ink-950/95 backdrop-blur-sm">
      {/* Progres bacaan: seberapa jauh isi hari ini sudah dilewati. */}
      <div
        className="absolute bottom-0 left-0 h-[3px] rounded-tr-full bg-honey-400 transition-[width] duration-300"
        style={{ width: `${Math.round(progress * 100)}%` }}
        aria-hidden="true"
      />
      <div className="mx-auto flex max-w-[1460px] items-center justify-between gap-3 px-4 py-2.5 sm:px-5">
        <a href="/" className="flex items-center gap-2.5" aria-label="paimonchan.io">
          <BrandMark size={26} />
          <div className="leading-none">
            <div className="font-display text-[14px] font-700 text-ink-50">
              paimonchan<span className="text-honey-400">.io</span>
            </div>
            <div className="mt-0.5 text-[10px] text-ink-400">a hub of io projects</div>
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
            <CalendarDays className="h-3.5 w-3.5" />
            Rekap
          </a>
          <ThemeToggle />
        </div>
      </div>
    </header>
  )
}

/** Satu blok kecil di panel kontrol kiri. */
function NavBlock({
  title,
  children,
  actions,
}: {
  title: string
  children: React.ReactNode
  actions?: React.ReactNode
}) {
  return (
    <section className="shrink-0 border-b border-ink-800/80 px-3 py-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="font-mono text-[11px] uppercase tracking-[0.13em] text-ink-400">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  )
}

/**
 * Sumber agregator: chip penerbitnya tidak menunjukkan situs asal, jadi domainnya
 * tetap ditampilkan. Untuk kantor berita, chip penerbit sudah cukup dan domainnya
 * cuma mengulang informasi yang sama.
 */
const AGGREGATORS = new Set(['Hacker News', 'arXiv', 'HF Daily Papers', 'HF Trending', 'GitHub'])

function ItemRow({
  item,
  date,
  showGroup,
  dense,
  read,
  onOpen,
  freshSince,
  order,
}: {
  item: RecapItem
  date: string
  showGroup?: boolean
  dense?: boolean
  read?: boolean
  onOpen?: (id: string) => void
  freshSince?: number
  /** Posisi baris, dipakai untuk menunda animasi masuk sedikit per baris. */
  order?: number
}) {
  const color = groupVar(item.group)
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
      data-group={item.group}
      data-source={item.sources[0]}
      data-read={read ? '1' : '0'}
      className={`recap-card group/card overflow-hidden rounded-xl border sm:px-4 ${
        read ? 'border-ink-800/60 hover:border-ink-700/70' : 'border-ink-800/80 hover:border-ink-700'
      } ${dense ? 'py-2' : 'py-3'} px-3.5`}
      style={{ '--accent': color, '--i': order ?? 0 } as CSSProperties}
    >
      {/*
        Seluruh kartu satu tautan supaya jalur kliknya lebar, bukan cuma judul.
        Chip di dalamnya span, bukan tautan, jadi tidak ada tautan bersarang.
      */}
      <a
        href={item.url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => onOpen?.(item.id)}
        className="flex gap-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-honey-500"
      >
        <div className="hidden w-11 shrink-0 pt-0.5 text-right sm:block">
          <span className={`font-mono text-[11.5px] ${read ? 'text-ink-500' : 'text-ink-400'}`}>
            {time}
          </span>
          {fresh ? (
            <span className="mt-1 block" title="Terbit beberapa jam terakhir">
              <span className="ml-auto block h-1.5 w-1.5 rounded-full bg-honey-400" />
            </span>
          ) : null}
        </div>
        <div className="min-w-0 flex-1">
          <h3
            className={`text-pretty text-[14.5px] font-600 leading-snug sm:text-[15.5px] ${
              read ? 'text-ink-200 group-hover/card:text-honey-200' : 'text-ink-50 group-hover/card:text-honey-200'
            }`}
          >
            <span className="inline-flex items-baseline gap-1">
              <span>{item.title}</span>
              <ExternalLink className="h-3 w-3 shrink-0 translate-y-px text-ink-500 transition-colors group-hover/card:text-honey-300" />
            </span>
          </h3>
          {item.summary && !dense ? (
            <p className="clamp-2 mt-1 text-pretty text-[13.5px] leading-[1.72] text-ink-200">{item.summary}</p>
          ) : null}
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
            {time ? <span className="font-mono text-ink-400 sm:hidden">{time}</span> : null}
            {fresh ? (
              <span className="rounded-full border border-honey-600/50 bg-honey-500/10 px-2 py-0.5 font-500 text-honey-200 sm:hidden">
                baru
              </span>
            ) : null}
            {read ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-ink-800 px-2 py-0.5 text-ink-500">
                <Check className="h-3 w-3" />
                dibaca
              </span>
            ) : null}
            {showGroup ? (
              <span
                className="rounded-full border px-2 py-0.5 font-500"
                style={{ borderColor: `color-mix(in srgb, ${color} 45%, transparent)`, color }}
              >
                {groupLabel(item.group)}
              </span>
            ) : null}
            <span className="rounded-full border border-ink-700 bg-ink-800/60 px-2 py-0.5 text-ink-300">
              {item.sources[0]}
            </span>
            {extraSources > 0 ? (
              <span
                className="rounded-full border border-honey-700/50 bg-honey-500/10 px-2 py-0.5 font-500 text-honey-200"
                title={`Juga dari ${sourceTitle}`}
              >
                +{extraSources} sumber
              </span>
            ) : null}
            {item.metric && item.metric.value ? (
              <span className="rounded-full border border-ink-700 px-2 py-0.5 font-mono text-ink-300">
                {item.metric.value} {item.metric.label}
              </span>
            ) : null}
            {late ? (
              <span className="rounded-full border border-dashed border-ink-600 px-2 py-0.5 text-ink-400">
                terbit {shortDate(dayOf(item.time))}
              </span>
            ) : null}
            {(dense ? [] : item.tags)
              .filter(Boolean)
              .slice(0, 2)
              .map((t) => (
                <span key={t} className="rounded-full border border-ink-800 px-2 py-0.5 text-ink-400">
                  {t}
                </span>
              ))}
            {showDomain ? <span className="text-ink-400">{item.domain}</span> : null}
          </div>
        </div>
      </a>
    </article>
  )
}

function HighlightList({ items }: { items: RecapHighlight[] }) {
  return (
    <ol className="divide-y divide-ink-800/70">
      {items.map((h, i) => (
        <li key={h.url + i} className="relative">
          <a
            href={h.url}
            target="_blank"
            rel="noopener noreferrer"
            className="group/hl flex gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-ink-800/40"
          >
            {/* Rel warna kelompok, sejajar tinggi kartu. */}
            <span
              className="absolute left-0 top-2.5 bottom-2.5 w-[2.5px] rounded-full"
              style={{
                backgroundImage: `linear-gradient(to bottom, ${groupVar(h.group)}, color-mix(in srgb, ${groupVar(h.group)} 25%, transparent))`,
              }}
              aria-hidden="true"
            />
            <span
              className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg font-mono text-[10.5px] font-500"
              style={{
                color: groupVar(h.group),
                backgroundColor: `color-mix(in srgb, ${groupVar(h.group)} 16%, transparent)`,
                boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${groupVar(h.group)} 30%, transparent)`,
              }}
            >
              {String(i + 1).padStart(2, '0')}
            </span>
            <span className="min-w-0">
              <span className="block text-pretty text-[13px] font-500 leading-snug text-ink-100 transition-colors group-hover/hl:text-honey-200">
                {h.title}
              </span>
              <span className="mt-0.5 block font-mono text-[10.5px] leading-relaxed text-ink-400">
                {h.why}
              </span>
            </span>
          </a>
        </li>
      ))}
    </ol>
  )
}

/** Sumber yang paling banyak menyumbang kejadian hari ini. */
function SourceBars({ rows }: { rows: [string, number][] }) {
  const max = rows[0]?.[1] ?? 1
  return (
    <ul className="space-y-2.5">
      {rows.map(([name, n]) => (
        <li key={name}>
          <div className="flex items-baseline justify-between gap-2">
            <span className="truncate text-[12.5px] text-ink-200" title={name}>
              {name}
            </span>
            <span className="shrink-0 font-mono text-[10.5px] text-ink-400">{n}</span>
          </div>
          <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-ink-800">
            <div
              className="h-full rounded-full bg-honey-500/70"
              style={{ width: `${Math.max(6, (n / max) * 100)}%` }}
            />
          </div>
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
  const [filter, setFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [mode, setMode] = useState<'kelompok' | 'waktu'>('kelompok')
  const [dense, setDense] = useState(
    () => typeof localStorage !== 'undefined' && localStorage.getItem('paimon.recap.dense') === '1',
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
  const [closed, setClosed] = useState<Record<string, boolean>>({})
  const [showTop, setShowTop] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const railRef = useRef<HTMLElement>(null)
  const [railMore, setRailMore] = useState(false)

  const readSet = useMemo(() => new Set(read[date] ?? []), [read, date])

  const markRead = useCallback((id: string) => {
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
  }, [date])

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
    setFilter('all')
    setQuery('')
    window.scrollTo({ top: 0 })
    loadDay(next)
      .then((d) => {
        setDoc(d)
        setDate(next)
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
      if (e.key === FILTERS_KEY && !typing) {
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

  /*
   * Kolom kanan setinggi layar, jadi kalau isinya lebih panjang ia menggulir di
   * dalam. Tanpa isyarat apa pun, potongan panel yang terakhir terbaca seperti
   * gagal render; ini menandai kalau masih ada sisa di bawah.
   */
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
    const onScroll = () => setShowTop(window.scrollY > 900)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const visible = useMemo(() => {
    if (!doc) return []
    const q = query.trim().toLowerCase()
    return doc.groups
      .map((g) => ({
        ...g,
        items: g.items.filter((it) => {
          if (filter !== 'all' && it.group !== filter) return false
          if (unreadOnly && readSet.has(it.id)) return false
          if (!q) return true
          return (it.title + ' ' + it.summary + ' ' + it.sources.join(' ')).toLowerCase().includes(q)
        }),
      }))
      .filter((g) => g.items.length)
  }, [doc, filter, query, unreadOnly, readSet])

  // Panel kiri menyorot kelompok yang sedang lewat di layar.
  useEffect(() => {
    if (mode !== 'kelompok') return
    const nodes = [...document.querySelectorAll<HTMLElement>('section[data-group-section]')]
    if (!nodes.length) return
    const io = new IntersectionObserver(
      (entries) => {
        const onScreen = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]
        if (onScreen) setActive(onScreen.target.getAttribute('data-group-section') || '')
      },
      { rootMargin: '-96px 0px -70% 0px', threshold: 0 },
    )
    nodes.forEach((n) => io.observe(n))
    return () => io.disconnect()
  }, [mode, visible, date])

  const shown = visible.reduce((n, g) => n + g.items.length, 0)
  const total = doc?.total ?? 0
  // Tanpa riwayat kunjungan, tidak ada yang bisa dibandingkan: jangan tandai apa pun.
  const freshSince = useMemo(
    () => (lastVisit ? freshFloor(lastVisit) : Number.POSITIVE_INFINITY),
    [lastVisit],
  )
  const freshCount = useMemo(
    () =>
      doc ? doc.groups.reduce((n, g) => n + g.items.filter((it) => isFresh(it.time, freshSince)).length, 0) : 0,
    [doc, freshSince],
  )
  const readCount = readSet.size
  const readProgress = total ? Math.min(1, readCount / total) : 0
  const i = index ? index.dates.indexOf(date) : -1
  const hasOlder = !!index && i >= 0 && i < index.dates.length - 1
  const hasNewer = i > 0
  const timeMode = [...visible.flatMap((g) => g.items)].sort((a, b) =>
    (b.time || '').localeCompare(a.time || ''),
  )
  const lateCount = doc
    ? doc.groups.reduce(
        (n, g) => n + g.items.filter((it) => dayOf(it.time) && dayOf(it.time) !== doc.date).length,
        0,
      )
    : 0
  const filtered = filter !== 'all' || !!query
  const pickGroup = (id: string) => {
    setMode('kelompok')
    setFilter(filter === id ? 'all' : id)
    contentRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }
  const groupCounts = groups
    .filter((g) => doc?.groups.some((dg) => dg.id === g.id))
    .map((g) => ({ ...g, count: doc?.groups.find((dg) => dg.id === g.id)?.count ?? 0 }))

  /** Porsi tiap kelompok, dipakai bilah komposisi dan legendanya. */
  const komposisi = useMemo(() => {
    const sum = groupCounts.reduce((n, g) => n + g.count, 0)
    return groupCounts
      .filter((g) => g.count > 0)
      .map((g) => ({ ...g, pct: sum ? (g.count / sum) * 100 : 0 }))
      .sort((a, b) => b.count - a.count)
  }, [groupCounts])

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

  /** Sumber yang paling banyak menyumbang, buat mengisi kolom kanan. */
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

  return (
    <div className="recap-canvas flex min-h-screen flex-col bg-ink-950 text-ink-100">
      <a className="skip-link" href="#main">
        Lompat ke isi
      </a>
      <RecapHeader progress={readProgress} />

      <main id="main" className="mx-auto w-full max-w-[1460px] flex-1 px-4 py-5 sm:px-5 sm:py-7">
        <section className="recap-card mb-5 overflow-hidden rounded-2xl border sm:mb-6">
          <div className="flex flex-col gap-5 p-4 sm:p-5 lg:flex-row lg:items-end lg:justify-between lg:gap-8">
            <div className="min-w-0">
              <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink-400">
                Rekap harian, catatan satu hari
              </p>
              <h1 className="mt-2.5 font-display text-[30px] font-700 leading-[1.04] tracking-tight text-ink-50 sm:text-[44px]">
                {doc ? longDate(doc.date) : loading ? 'Memuat rekap' : 'Rekap tidak tersedia'}
              </h1>
              <p className="mt-3 max-w-[68ch] text-[13.5px] leading-relaxed text-ink-300">
                {doc
                  ? `${doc.total} kejadian dari ${doc.sources.length} sumber, dikelompokkan jadi ${doc.groups.length} bagian. Data dikumpulkan otomatis dari API publik dan RSS.`
                  : 'Semua kejadian hari ini dari berita dunia, Indonesia, pasar, tech, AI, video, sains, repo, dan tulisan.'}
              </p>
              {doc && rentangJam ? (
                <p className="mt-2 font-mono text-[11px] text-ink-400">
                  jendela waktu {rentangJam}
                </p>
              ) : null}
            </div>

            <dl className="grid shrink-0 grid-cols-2 gap-x-6 gap-y-3.5 sm:grid-cols-4 lg:gap-x-7">
              {[
                ['Kejadian', total, 'Jumlah baris di halaman ini, sudah digabung per cerita.'],
                ['Sumber', doc?.sources.length ?? 0, 'Penerbit dan API yang ikut menyumbang hari ini.'],
                ['Kelompok', doc?.groups.length ?? 0, 'Bagian tematik di bawah.'],
                [
                  'Terbit lebih awal',
                  lateCount,
                  'Kejadian dari sumber yang mengumumkan dengan jeda, misalnya batch arXiv atau blog mingguan.',
                ],
              ].map(([label, value, hint]) => (
                <div key={String(label)} className="min-w-0">
                  <dt className="text-[12px] leading-tight text-ink-200" title={String(hint)}>
                    {label}
                  </dt>
                  <dd className="mt-0.5 font-display text-[24px] font-700 leading-none tracking-tight text-ink-50 sm:text-[26px]">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          {doc && komposisi.length ? (
            <div className="border-t border-ink-800/80 bg-ink-950/40 px-4 py-3.5 sm:px-5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <span className="text-[12.5px] font-600 text-ink-100">Komposisi hari ini</span>
                <span className="font-mono text-[10.5px] text-ink-400">
                  {doc.sources.length} sumber, {doc.groups.length} kelompok
                </span>
              </div>
              <div
                className="recap-spectrum mt-2.5 flex h-3.5 w-full gap-[2px] overflow-hidden rounded-full border border-ink-800 bg-ink-950/60 p-[2px]"
                role="img"
                aria-label={`Komposisi kejadian per kelompok: ${komposisi
                  .map((k) => `${k.label} ${k.count}`)
                  .join(', ')}`}
              >
                {komposisi.map((k) => (
                  <span
                    key={k.id}
                    title={`${k.label}: ${k.count} kejadian`}
                    style={{ backgroundColor: groupVar(k.id), width: `${k.pct}%` }}
                    className="h-full rounded-[3px]"
                  />
                ))}
              </div>
              <ul className="mt-2.5 flex flex-wrap items-center gap-x-3.5 gap-y-1.5">
                {komposisi.map((k) => (
                  <li key={k.id}>
                    <button
                      type="button"
                      onClick={() => pickGroup(k.id)}
                      aria-pressed={filter === k.id}
                      className={`flex items-center gap-1.5 rounded-md px-1.5 py-1 text-[12.5px] transition-colors ${
                        filter === k.id
                          ? 'bg-ink-800/60 text-ink-50'
                          : 'text-ink-200 hover:bg-ink-800/40 hover:text-ink-50'
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
                        style={{ backgroundColor: groupVar(k.id) }}
                        aria-hidden="true"
                      />
                      {k.label}
                      <span className="font-mono text-[11px] text-ink-300">
                        {k.count} ({Math.round(k.pct)}%)
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>

        {error ? (
          <p className="mb-4 rounded-xl border border-honey-700/50 bg-honey-500/5 px-4 py-3 text-[13px] text-honey-200">
            Data belum bisa dimuat: {error}
          </p>
        ) : null}

        <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)_380px] lg:items-start lg:gap-6">
          {/* ------------------------------------------------------------- kiri */}
          <aside className="recap-card order-1 flex flex-col overflow-hidden rounded-xl border lg:sticky lg:top-[62px] lg:order-none lg:col-start-1 lg:row-start-1 lg:h-[calc(100vh-78px)] lg:overflow-y-auto">
            <NavBlock title="Tanggal">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => step(1)}
                  disabled={!hasOlder}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-ink-700 text-ink-300 transition-colors hover:border-ink-500 hover:text-ink-100 disabled:opacity-30"
                  aria-label="Hari sebelumnya"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <span className="flex-1 rounded-lg border border-ink-700 px-2 py-1.5 text-center font-mono text-[11.5px] text-ink-200">
                  {index && date === index.dates[0] ? 'terbaru, ' + shortDate(date) : shortDate(date)}
                </span>
                <button
                  type="button"
                  onClick={() => step(-1)}
                  disabled={!hasNewer}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-ink-700 text-ink-300 transition-colors hover:border-ink-500 hover:text-ink-100 disabled:opacity-30"
                  aria-label="Hari berikutnya"
                >
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
              {doc ? (
                <p className="mt-2 font-mono text-[10.5px] text-ink-400">
                  diperbarui {stamp(doc.generated_at)} WIB
                </p>
              ) : null}
            </NavBlock>

            <NavBlock title="Cari">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-400" />
                <input
                  ref={searchRef}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Cari kejadian"
                  aria-label="Cari kejadian"
                  className="w-full rounded-lg border border-ink-700 bg-ink-900/60 py-2 pl-8 pr-8 text-[13px] text-ink-100 placeholder:text-ink-400"
                />
                {query ? (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Kosongkan pencarian"
                    className="absolute right-1.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-ink-400 hover:text-ink-200"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
              <p className="mb-1.5 mt-3.5 text-[10.5px] font-600 uppercase tracking-[0.08em] text-ink-400">
                Susunan
              </p>
              <div className="flex rounded-lg border border-ink-700 bg-ink-950/40 p-0.5">
                {(['kelompok', 'waktu'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMode(m)}
                    aria-selected={mode === m}
                    className={`flex-1 rounded-md px-3 py-2 text-[12px] font-500 transition-colors sm:py-1.5 ${
                      mode === m ? 'bg-ink-800 text-ink-50' : 'text-ink-400 hover:text-ink-200'
                    }`}
                  >
                    {m === 'kelompok' ? 'Kelompok' : 'Urut waktu'}
                  </button>
                ))}
              </div>
              <p className="mb-1.5 mt-3.5 text-[10.5px] font-600 uppercase tracking-[0.08em] text-ink-400">
                Kerapatan
              </p>
              <div className="flex rounded-lg border border-ink-700 bg-ink-950/40 p-0.5">
                {([
                  ['lengkap', false],
                  ['padat', true],
                ] as const).map(([label, val]) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => {
                      setDense(val)
                      localStorage.setItem('paimon.recap.dense', val ? '1' : '0')
                    }}
                    aria-selected={dense === val}
                    className={`flex-1 rounded-md px-3 py-2 text-[12px] font-500 capitalize transition-colors sm:py-1.5 ${
                      dense === val ? 'bg-ink-800 text-ink-50' : 'text-ink-400 hover:text-ink-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p className="mt-3 font-mono text-[10.5px] leading-relaxed text-ink-400">
                {shown === total ? `${shown} kejadian` : `${shown} dari ${total} kejadian`}
                {dense ? ' · ringkasan disembunyikan' : ''}
              </p>
            </NavBlock>

            <NavBlock
              title="Bacaan"
              actions={
                readCount ? (
                  <button
                    type="button"
                    onClick={() => setRead((prev) => {
                      const next = { ...prev }
                      delete next[date]
                      try {
                        localStorage.setItem(READ_KEY, JSON.stringify(next))
                      } catch {
                        /* abaikan */
                      }
                      return next
                    })}
                    className="text-[10.5px] font-500 text-honey-300 hover:text-honey-200"
                  >
                    Reset
                  </button>
                ) : null
              }
            >
              <div className="flex items-center gap-2">
                <div className="h-2 flex-1 overflow-hidden rounded-full border border-ink-800 bg-ink-950/60">
                  <div
                    className="h-full rounded-full bg-honey-400 transition-[width] duration-300"
                    style={{ width: `${Math.round(readProgress * 100)}%` }}
                  />
                </div>
                <span className="shrink-0 font-mono text-[10.5px] text-ink-300">
                  {Math.round(readProgress * 100)}%
                </span>
              </div>
              <p className="mt-2 font-mono text-[10.5px] text-ink-400">
                {readCount ? `${readCount} dari ${total} sudah dibaca` : `${total} kejadian belum dibuka`}
              </p>
              {readCount === 0 && total ? (
                <p className="mt-1 text-[11px] leading-relaxed text-ink-400">
                  Buka satu kejadian, barisnya ditandai di sini.
                </p>
              ) : null}
              {freshCount ? (
                <p className="mt-1 text-[11px] font-500 text-honey-200">
                  {freshCount} kejadian baru sejak kunjungan terakhir
                </p>
              ) : null}
              <button
                type="button"
                onClick={() => setUnreadOnly((v) => !v)}
                aria-pressed={unreadOnly}
                className={`mt-2 w-full rounded-lg border px-2 py-2 text-[12px] font-500 transition-colors sm:py-1.5 ${
                  unreadOnly
                    ? 'border-honey-600/50 bg-honey-500/10 text-honey-200'
                    : 'border-ink-700 text-ink-300 hover:border-ink-500 hover:text-ink-100'
                }`}
              >
                {unreadOnly ? 'Menampilkan yang belum dibaca' : 'Sembunyikan yang sudah dibaca'}
              </button>
            </NavBlock>

            <NavBlock
              title="Kelompok"
              actions={
                filtered ? (
                  <button
                    type="button"
                    onClick={() => {
                      setFilter('all')
                      setQuery('')
                    }}
                    className="text-[10.5px] font-500 text-honey-300 hover:text-honey-200"
                  >
                    Lepas filter
                  </button>
                ) : null
              }
            >
              <ul className="flex flex-wrap gap-1.5 lg:flex-col lg:gap-0.5">
                <li className="lg:w-full">
                  <button
                    type="button"
                    onClick={() => {
                      setFilter('all')
                      setQuery('')
                      contentRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
                    }}
                    aria-current={!filtered && mode === 'waktu' ? 'true' : undefined}
                    className={`flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-[12.5px] transition-colors lg:py-1.5 ${
                      !filtered && mode === 'waktu'
                        ? 'bg-ink-800 text-ink-50'
                        : 'text-ink-300 hover:bg-ink-800/60 hover:text-ink-100'
                    }`}
                  >
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-honey-400" />
                    <span className="min-w-0 flex-1 truncate">Semua</span>
                    <span className="font-mono text-[10.5px] text-ink-400">{total}</span>
                  </button>
                </li>
                {groupCounts.map((g) => {
                  const on =
                    filter === g.id || (filter === 'all' && mode === 'kelompok' && active === g.id)
                  return (
                    <li key={g.id} className="lg:w-full">
                      <button
                        type="button"
                        onClick={() => pickGroup(g.id)}
                        aria-current={on ? 'true' : undefined}
                        className={`flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-[12.5px] transition-colors lg:py-1.5 ${
                          on
                            ? 'bg-ink-800 text-ink-50'
                            : 'text-ink-300 hover:bg-ink-800/60 hover:text-ink-100'
                        }`}
                      >
                        <span
                          className="h-1.5 w-1.5 shrink-0 rounded-full"
                          style={{ backgroundColor: groupVar(g.id) }}
                        />
                        <span className="min-w-0 flex-1 truncate">{g.label}</span>
                        <span className="font-mono text-[10.5px] text-ink-400">{g.count}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </NavBlock>

            <details className="px-3 py-3">
              <summary className="cursor-pointer font-mono text-[11px] uppercase tracking-[0.13em] text-ink-400">
                Arsip dan sumber
              </summary>
              <div className="mt-3 space-y-3">
                <ul className="space-y-0.5">
                  {(index?.entries ?? []).map((e) => (
                    <li key={e.date}>
                      <a
                        href={`?d=${e.date}`}
                        onClick={(ev) => {
                          ev.preventDefault()
                          go(e.date)
                        }}
                        aria-current={e.date === date ? 'page' : undefined}
                        className={`flex items-center justify-between rounded-md px-2 py-1.5 text-[12.5px] transition-colors ${
                          e.date === date ? 'bg-ink-800 text-ink-50' : 'text-ink-300 hover:bg-ink-800/60'
                        }`}
                      >
                        <span>{shortDate(e.date)}</span>
                        <span className="font-mono text-[11px] text-ink-400">{e.total}</span>
                      </a>
                    </li>
                  ))}
                </ul>
                {doc ? (
                  <p className="text-[11.5px] leading-relaxed text-ink-400">
                    {doc.sources.length} sumber: {doc.sources.join(', ')}
                  </p>
                ) : null}
              </div>
            </details>

            <p className="mt-auto border-t border-ink-800/80 px-3 py-3 font-mono text-[10.5px] leading-relaxed text-ink-400">
              Panah kiri dan kanan ganti hari, tombol / fokus ke pencarian.
            </p>
          </aside>

          {/* ------------------------------------------------------------ kanan */}
          {/*
            Di ponsel panel ini dibuka (`contents`) supaya anaknya jadi item grid
            sendiri: ringkasan tepat setelah kontrol, sorotan jadi penutup di
            bawah daftar. Di layar lebar panelnya kembali jadi satu kolom kanan.
          */}
          <aside
            ref={railRef}
            className="contents lg:sticky lg:top-[62px] lg:col-start-3 lg:row-start-1 lg:flex lg:h-[calc(100vh-78px)] lg:flex-col lg:gap-4 lg:overflow-y-auto"
          >
            {doc && doc.narrative.length ? (
              <section className="recap-card order-2 shrink-0 overflow-hidden rounded-xl border p-4 lg:order-none">
                <h2 className="mb-3 flex items-center gap-2 text-[12px] font-600 uppercase tracking-[0.08em] text-ink-300">
                  <span className="h-3.5 w-1.5 rounded-full bg-honey-400/80" />
                  Ringkasan
                  <span className="ml-auto font-mono text-[10.5px] font-400 normal-case tracking-normal text-ink-400">
                    {doc.narrative.length} poin
                  </span>
                </h2>
                <ul className="space-y-3.5">
                  {doc.narrative.map((n, idx) => (
                    <li key={idx} className="flex gap-2.5">
                      <span
                        className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-honey-400/80"
                        aria-hidden="true"
                      />
                      <p className="text-pretty text-[13.5px] leading-[1.72] text-ink-200">
                        {n.title ? <b className="text-ink-50">{n.title} </b> : null}
                        {n.body}
                      </p>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {doc && topSources.length > 1 ? (
              <section className="recap-card order-3 shrink-0 overflow-hidden rounded-xl border p-4 lg:order-none">
                <h2 className="mb-3 flex items-center gap-2 text-[12px] font-600 uppercase tracking-[0.08em] text-ink-300">
                  <span className="h-3.5 w-1.5 rounded-full bg-honey-400/80" />
                  Sumber paling aktif
                  <span className="ml-auto font-mono text-[10.5px] font-400 normal-case tracking-normal text-ink-400">
                    {doc.sources.length} total
                  </span>
                </h2>
                <SourceBars rows={topSources.slice(0, 7)} />
                {topSources.length > 7 ? (
                  <p className="mt-3 border-t border-ink-800/70 pt-2.5 font-mono text-[10.5px] text-ink-400">
                    plus {topSources.length - 7} sumber lain
                  </p>
                ) : null}
              </section>
            ) : null}

            {doc && doc.highlights.length ? (
              <section className="recap-card order-4 shrink-0 overflow-hidden rounded-xl border p-4 lg:order-none lg:mt-auto">
                <h2 className="mb-2 flex items-center gap-2 text-[12px] font-600 uppercase tracking-[0.08em] text-ink-300">
                  <span className="h-3.5 w-1.5 rounded-full bg-honey-400/80" />
                  Sorotan hari ini
                </h2>
                <HighlightList items={doc.highlights} />
              </section>
            ) : null}

            {railMore ? (
              <p className="pointer-events-none sticky bottom-0 hidden bg-gradient-to-t from-ink-950 via-ink-950 to-transparent pb-2 pt-9 text-center font-mono text-[11px] text-ink-300 lg:block">
                <ChevronDown className="mx-auto mb-1 h-3.5 w-3.5 text-ink-400" />
                geser untuk lanjut
              </p>
            ) : null}
          </aside>

          {/* ----------------------------------------------------------- tengah */}
          <div ref={contentRef} className="order-3 lg:order-none lg:col-start-2 lg:row-start-1">
            {loading ? (
              <p className="py-10 text-center text-[13px] text-ink-400">Memuat rekap...</p>
            ) : null}

            {!loading && shown === 0 && !error ? (
              <p className="rounded-xl border border-ink-800 px-4 py-6 text-center text-[13px] text-ink-400">
                Tidak ada yang cocok. Coba kata kunci lain atau pilih kelompok berbeda.
              </p>
            ) : null}

            {mode === 'waktu' ? (
              <section data-group-section="waktu" className="flex flex-col gap-2">
                <h2 className="mb-1 flex items-center gap-2 text-[12px] font-600 uppercase tracking-[0.08em] text-ink-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-honey-400" />
                  Urut waktu
                  <span className="rounded-full border border-ink-700 px-2 py-0.5 font-mono text-[10.5px] text-ink-400">
                    {timeMode.length}
                  </span>
                </h2>
                {timeMode.map((it, n) => (
                  <ItemRow
                    key={it.id}
                    item={it}
                    date={doc?.date ?? ''}
                    showGroup
                    dense={dense}
                    read={readSet.has(it.id)}
                    onOpen={markRead}
                    freshSince={freshSince}
                    order={Math.min(n, 20)}
                  />
                ))}
              </section>
            ) : (
              <div className="flex flex-col gap-6">
                {visible.map((g) => {
                  const isClosed = !!closed[g.id]
                  const sisa = g.items.filter((it) => !readSet.has(it.id)).length
                  return (
                    <section key={g.id} data-group-section={g.id} className="scroll-mt-[92px]">
                      {/*
                        Pita kelompok menempel di bawah header saat digulir, jadi posisi
                        baca selalu kelihatan walau daftarnya panjang. Yang sticky adalah
                        h2-nya, bukan tombol di dalamnya: elemen sticky hanya bisa
                        bergerak di dalam kotak induknya, dan induk tombol ini cuma
                        setinggi tombolnya sendiri.
                      */}
                      <h2
                        style={{ '--accent': groupVar(g.id) } as CSSProperties}
                        className="recap-band sticky top-[46px] z-20 -mx-3 mb-2.5 rounded-lg bg-ink-950/85 px-3 py-2.5 backdrop-blur-md"
                      >
                        <button
                          type="button"
                          onClick={() => setClosed((c) => ({ ...c, [g.id]: !c[g.id] }))}
                          aria-expanded={!isClosed}
                          className="flex w-full flex-wrap items-center gap-2 text-left text-[12px] font-600 uppercase tracking-[0.08em] text-ink-300 transition-colors hover:text-ink-100"
                        >
                          <span
                            className="h-3.5 w-1.5 shrink-0 rounded-full"
                            style={{
                              backgroundImage: `linear-gradient(to bottom, ${groupVar(g.id)}, color-mix(in srgb, ${groupVar(g.id)} 35%, transparent))`,
                            }}
                            aria-hidden="true"
                          />
                          {g.label}
                          <span className="rounded-full border border-ink-700 px-2 py-0.5 font-mono text-[10.5px] text-ink-400">
                            {g.items.length}
                          </span>
                          {sisa > 0 && sisa < g.items.length ? (
                            <span className="font-mono text-[10.5px] normal-case tracking-normal text-honey-300">
                              {sisa} belum dibaca
                            </span>
                          ) : null}
                          <span className="hidden text-[11px] font-400 normal-case tracking-normal text-ink-400 sm:inline">
                            {g.note}
                          </span>
                          <ChevronDown
                            className={`ml-auto h-3.5 w-3.5 shrink-0 transition-transform ${
                              isClosed ? '-rotate-90' : ''
                            }`}
                          />
                        </button>
                      </h2>
                      {!isClosed ? (
                        <div className="flex flex-col gap-2">
                          {g.items.map((it, n) => (
                            <ItemRow
                              key={it.id}
                              item={it}
                              date={doc?.date ?? ''}
                              dense={dense}
                              read={readSet.has(it.id)}
                              onOpen={markRead}
                              freshSince={freshSince}
                              order={Math.min(n, 20)}
                            />
                          ))}
                        </div>
                      ) : null}
                    </section>
                  )
                })}
              </div>
            )}

            {doc ? (
              <section className="recap-card mt-6 overflow-hidden rounded-xl border p-4">
                <h2 className="mb-2.5 flex flex-wrap items-center gap-2 text-[12px] font-600 uppercase tracking-[0.08em] text-ink-300">
                  <span className="h-3.5 w-1.5 rounded-full bg-honey-400/80" />
                  Dari mana datanya
                  <span className="font-mono text-[10.5px] font-400 normal-case tracking-normal text-ink-400">
                    {doc.sources.length} sumber
                  </span>
                </h2>
                <ul className="flex flex-wrap gap-1.5">
                  {doc.sources.map((s) => (
                    <li
                      key={s}
                      className="rounded-full border border-ink-800 bg-ink-800/40 px-2.5 py-1 text-[11.5px] text-ink-300"
                    >
                      {s}
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-[11.5px] leading-relaxed text-ink-400">
                  Dikumpulkan otomatis dari RSS dan API publik. Judul yang sama dari beberapa penerbit
                  digabung jadi satu baris. Halaman ini statis, tanpa cookie dan tanpa pelacakan.
                </p>
              </section>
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
        <ArrowUp className="h-4 w-4" />
      </button>

      <footer className="mt-auto border-t border-ink-800 bg-ink-950">
        <div className="mx-auto flex max-w-[1460px] flex-wrap items-center justify-between gap-2 px-4 py-3 text-[11px] text-ink-400 sm:px-5">
          <span>paimonchan.io</span>
          <a href="/" className="transition-colors hover:text-ink-200">
            Kembali ke gateway
          </a>
        </div>
      </footer>
    </div>
  )
}
