/**
 * Rekap harian — halaman terpisah di gateway, satu halaman per hari.
 *
 * Susunan: pagehead (tanggal + navigasi hari), lalu dua kolom. Rail ada lebih
 * dulu di DOM supaya di ponsel ringkasan + sorotan muncul sebelum daftar
 * panjang; di desktop rail dipindah ke kanan lewat `lg:order-2` (bukan dengan
 * menukar urutan markup).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, CalendarDays, ExternalLink, Search } from 'lucide-react'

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

function RecapHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-ink-800 bg-ink-950/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5 sm:px-5">
        <a href="/" className="flex items-center gap-2.5" aria-label="paimonchan.io">
          <BrandMark size={26} />
          <div className="leading-none">
            <div className="font-display text-[14px] font-700 text-ink-50">
              paimonchan<span className="text-honey-400">.io</span>
            </div>
            <div className="mt-0.5 text-[10px] text-ink-500">a hub of io projects</div>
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
            className="flex items-center gap-1.5 rounded-lg border border-honey-600/50 bg-honey-500/10 px-2.5 py-1.5 text-xs font-600 text-honey-200"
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

function Chip({
  active,
  onClick,
  color,
  children,
}: {
  active: boolean
  onClick: () => void
  color?: string
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className="flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-500 transition-colors sm:py-1.5"
      style={
        active
          ? {
              borderColor: color ?? 'var(--color-honey-500)',
              backgroundColor: color ? `color-mix(in srgb, ${color} 18%, transparent)` : 'rgba(231,172,52,0.14)',
              color: 'var(--color-ink-50)',
            }
          : { borderColor: 'var(--color-ink-700)', color: 'var(--color-ink-300)' }
      }
    >
      {color ? (
        <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />
      ) : null}
      {children}
    </button>
  )
}

/**
 * Sumber agregator: chip penerbitnya tidak menunjukkan situs asal, jadi domainnya
 * tetap ditampilkan. Untuk kantor berita, chip penerbit sudah cukup dan domainnya
 * cuma mengulang informasi yang sama.
 */
const AGGREGATORS = new Set(['Hacker News', 'arXiv', 'HF Daily Papers', 'HF Trending', 'GitHub'])

function ItemRow({ item, date, showGroup }: { item: RecapItem; date: string; showGroup?: boolean }) {
  const color = groupVar(item.group)
  const time = clockTime(item.time)
  const late = dayOf(item.time) && dayOf(item.time) !== date
  const others = item.extra?.lainnya ?? []
  const extraSources = item.sources.length + others.length - 1
  const sourceTitle = [...item.sources.slice(1), ...others.map((o) => o.source)].join(', ')
  const showDomain =
    !!item.domain && AGGREGATORS.has(item.sources[0]) && !item.domain.includes(item.sources[0])

  return (
    <article
      data-group={item.group}
      data-source={item.sources[0]}
      className="rounded-xl border border-ink-800/80 bg-ink-900/40 px-3.5 py-3 transition-colors hover:border-ink-700 hover:bg-ink-900/70 sm:px-4"
      style={{ borderLeft: `2px solid color-mix(in srgb, ${color} 55%, transparent)` }}
    >
      <div className="flex gap-3">
        <div className="hidden w-11 shrink-0 pt-0.5 text-right font-mono text-[11px] text-ink-500 sm:block">
          {time || 'hari ini'}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-[14.5px] font-600 leading-snug text-ink-50 sm:text-[15px]">
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="group inline-flex items-baseline gap-1 hover:text-honey-200"
            >
              <span>{item.title}</span>
              <ExternalLink className="h-3 w-3 shrink-0 translate-y-px text-ink-600 group-hover:text-honey-300" />
            </a>
          </h3>
          {item.summary ? (
            <p className="clamp-2 mt-1 text-[13px] leading-relaxed text-ink-400">{item.summary}</p>
          ) : null}
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="font-mono text-ink-500 sm:hidden">{time || 'hari ini'}</span>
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
              <span className="rounded-full border border-dashed border-ink-600 px-2 py-0.5 text-ink-500">
                terbit {shortDate(dayOf(item.time))}
              </span>
            ) : null}
            {item.tags.filter(Boolean).slice(0, 2).map((t) => (
              <span key={t} className="rounded-full border border-ink-800 px-2 py-0.5 text-ink-500">
                {t}
              </span>
            ))}
            {showDomain ? <span className="text-ink-600">{item.domain}</span> : null}
          </div>
        </div>
      </div>
    </article>
  )
}

function HighlightList({ items }: { items: RecapHighlight[] }) {
  return (
    <ol className="space-y-2.5">
      {items.map((h, i) => (
        <li key={h.url + i} className="flex gap-2.5">
          <span
            className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md font-mono text-[10px]"
            style={{
              color: groupVar(h.group),
              backgroundColor: `color-mix(in srgb, ${groupVar(h.group)} 16%, transparent)`,
            }}
          >
            {i + 1}
          </span>
          <span className="min-w-0">
            <a
              href={h.url}
              target="_blank"
              rel="noopener noreferrer"
              className="block text-[13px] font-500 leading-snug text-ink-100 hover:text-honey-200"
            >
              {h.title}
            </a>
            <span className="font-mono text-[10.5px] text-ink-500">{h.why}</span>
          </span>
        </li>
      ))}
    </ol>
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
  const searchRef = useRef<HTMLInputElement>(null)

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

  const go = useCallback(
    (next: string) => {
      if (!next) return
      setLoading(true)
      setError('')
      loadDay(next)
        .then((d) => {
          setDoc(d)
          setDate(next)
          history.replaceState(null, '', `?d=${next}`)
        })
        .catch((err) => setError(String(err?.message || err)))
        .finally(() => setLoading(false))
    },
    [],
  )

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

  const visible = useMemo(() => {
    if (!doc) return []
    const q = query.trim().toLowerCase()
    return doc.groups
      .map((g) => ({
        ...g,
        items: g.items.filter((it) => {
          if (filter !== 'all' && it.group !== filter) return false
          if (!q) return true
          return (it.title + ' ' + it.summary + ' ' + it.sources.join(' ')).toLowerCase().includes(q)
        }),
      }))
      .filter((g) => g.items.length)
  }, [doc, filter, query])

  const shown = visible.reduce((n, g) => n + g.items.length, 0)
  const total = doc?.total ?? 0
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

  return (
    <div className="flex min-h-screen flex-col bg-ink-950 text-ink-100">
      <a className="skip-link" href="#main">
        Lompat ke isi
      </a>
      <RecapHeader />

      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-5 sm:py-8">
        <div className="mb-6">
          <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink-500">
            Rekap harian, catatan satu hari
          </p>
          <h1 className="mt-2 font-display text-[28px] font-700 leading-tight tracking-tight text-ink-50 sm:text-[38px]">
            {doc ? longDate(doc.date) : loading ? 'Memuat rekap' : 'Rekap tidak tersedia'}
          </h1>
          <p className="mt-2 max-w-[70ch] text-[13.5px] leading-relaxed text-ink-400">
            {doc
              ? `${doc.total} kejadian dari ${doc.sources.length} sumber, dikelompokkan jadi ${doc.groups.length} bagian. Data dikumpulkan otomatis dari API publik dan RSS.`
              : 'Semua kejadian hari ini dari berita dunia, Indonesia, pasar, tech, AI, sains, repo, dan tulisan.'}
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => step(1)}
              disabled={!hasOlder}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-ink-700 text-ink-300 transition-colors hover:border-ink-500 hover:text-ink-100 disabled:opacity-30"
              aria-label="Hari sebelumnya"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <span
              className="rounded-full border px-3 py-1.5 font-mono text-[11.5px]"
              style={{
                borderColor: 'var(--color-ink-700)',
                color: 'var(--color-ink-200)',
              }}
            >
              {index && date === index.dates[0] ? 'terbaru, ' + shortDate(date) : shortDate(date)}
            </span>
            <button
              type="button"
              onClick={() => step(-1)}
              disabled={!hasNewer}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-ink-700 text-ink-300 transition-colors hover:border-ink-500 hover:text-ink-100 disabled:opacity-30"
              aria-label="Hari berikutnya"
            >
              <ArrowRight className="h-4 w-4" />
            </button>
            {doc ? (
              <span className="font-mono text-[11px] text-ink-500">
                diperbarui {stamp(doc.generated_at)} WIB
              </span>
            ) : null}
          </div>
        </div>

        {error ? (
          <p className="rounded-xl border border-honey-700/50 bg-honey-500/5 px-4 py-3 text-[13px] text-honey-200">
            Data belum bisa dimuat: {error}
          </p>
        ) : null}

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_330px] lg:items-start">
          <aside className="flex flex-col gap-4 lg:order-2 lg:sticky lg:top-[68px]">
            {doc && doc.narrative.length ? (
              <section className="rounded-xl border border-ink-800 bg-ink-900/40 p-4">
                <h2 className="mb-2.5 flex items-center gap-2 text-[12px] font-600 uppercase tracking-[0.08em] text-ink-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-honey-400" />
                  Ringkasan
                </h2>
                <div className="space-y-2">
                  {doc.narrative.map((n, idx) => (
                    <p key={idx} className="text-[13px] leading-relaxed text-ink-300">
                      {n.title ? <b className="text-ink-100">{n.title} </b> : null}
                      {n.body}
                    </p>
                  ))}
                </div>
              </section>
            ) : null}

            {doc && doc.highlights.length ? (
              <section className="rounded-xl border border-ink-800 bg-ink-900/40 p-4">
                <h2 className="mb-3 flex items-center gap-2 text-[12px] font-600 uppercase tracking-[0.08em] text-ink-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-honey-400" />
                  Sorotan hari ini
                </h2>
                <HighlightList items={doc.highlights} />
              </section>
            ) : null}

            <details className="rounded-xl border border-ink-800 bg-ink-900/40 p-4">
              <summary className="cursor-pointer text-[12px] font-600 uppercase tracking-[0.08em] text-ink-300">
                Arsip dan sumber
              </summary>
              <div className="mt-3 space-y-4">
                <div>
                  <div className="mb-2 font-mono text-[10.5px] uppercase tracking-[0.1em] text-ink-500">
                    Arsip
                  </div>
                  <ul className="space-y-1">
                    {(index?.entries ?? []).map((e) => (
                      <li key={e.date}>
                        <a
                          href={`?d=${e.date}`}
                          onClick={(ev) => {
                            ev.preventDefault()
                            go(e.date)
                          }}
                          aria-current={e.date === date ? 'page' : undefined}
                          className={`flex items-center justify-between rounded-md px-2 py-1 text-[12.5px] transition-colors ${
                            e.date === date ? 'bg-ink-800 text-ink-50' : 'text-ink-300 hover:bg-ink-800/60'
                          }`}
                        >
                          <span>{shortDate(e.date)}</span>
                          <span className="font-mono text-[11px] text-ink-500">{e.total}</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
                {doc ? (
                  <div>
                    <div className="mb-2 font-mono text-[10.5px] uppercase tracking-[0.1em] text-ink-500">
                      Sumber hari ini ({doc.sources.length})
                    </div>
                    <p className="text-[11.5px] leading-relaxed text-ink-400">{doc.sources.join(', ')}</p>
                  </div>
                ) : null}
              </div>
            </details>
          </aside>

          <div className="lg:order-1">
            <div className="mb-4 flex flex-wrap items-baseline gap-x-8 gap-y-3 border-y border-ink-800 py-3">
              {[
                ['Kejadian', total, 'Jumlah baris di halaman ini, sudah digabung per cerita.'],
                ['Sumber', doc?.sources.length ?? 0, 'Penerbit dan API yang ikut menyumbang hari ini.'],
                ['Kelompok', doc?.groups.length ?? 0, 'Bagian tematik di kolom utama.'],
                [
                  'Terbit lebih awal',
                  lateCount,
                  'Kejadian dari sumber yang mengumumkan dengan jeda, misalnya batch arXiv atau blog mingguan.',
                ],
              ].map(([label, value, hint]) => (
                <div key={String(label)} className="flex items-baseline gap-2" title={String(hint)}>
                  <b className="font-display text-[20px] font-700 tracking-tight text-ink-50">{value}</b>
                  <span className="text-[11.5px] text-ink-500">{label}</span>
                </div>
              ))}
            </div>

            <div className="mb-3 flex flex-wrap items-center gap-2">
              <Chip active={filter === 'all'} onClick={() => setFilter('all')}>
                Semua
                <span className="font-mono text-[10.5px] opacity-70">{total}</span>
              </Chip>
              {groups
                .filter((g) => doc?.groups.some((dg) => dg.id === g.id))
                .map((g) => {
                  const count = doc?.groups.find((dg) => dg.id === g.id)?.count ?? 0
                  return (
                    <Chip
                      key={g.id}
                      active={filter === g.id}
                      color={groupVar(g.id)}
                      onClick={() => setFilter(filter === g.id ? 'all' : g.id)}
                    >
                      {g.label}
                      <span className="font-mono text-[10.5px] opacity-70">{count}</span>
                    </Chip>
                  )
                })}
            </div>

            <div className="mb-5 flex flex-wrap items-center gap-2">
              <div className="relative min-w-[180px] flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-500" />
                <input
                  ref={searchRef}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Cari kejadian"
                  aria-label="Cari kejadian"
                  className="w-full rounded-lg border border-ink-700 bg-ink-900/60 py-2 pl-8 pr-3 text-[13px] text-ink-100 placeholder:text-ink-600"
                />
              </div>
              <div className="flex rounded-lg border border-ink-700 p-0.5">
                {(['kelompok', 'waktu'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMode(m)}
                    aria-selected={mode === m}
                    className={`rounded-md px-3 py-2 text-[12px] font-500 transition-colors sm:py-1.5 ${
                      mode === m ? 'bg-ink-800 text-ink-50' : 'text-ink-400 hover:text-ink-200'
                    }`}
                  >
                    {m === 'kelompok' ? 'Kelompok' : 'Urut waktu'}
                  </button>
                ))}
              </div>
              <span className="ml-auto font-mono text-[11px] text-ink-500">
                {shown === total ? `${shown} kejadian` : `${shown} dari ${total}`}
              </span>
            </div>

            {loading ? (
              <p className="py-10 text-center text-[13px] text-ink-500">Memuat rekap...</p>
            ) : null}

            {!loading && shown === 0 && !error ? (
              <p className="rounded-xl border border-ink-800 px-4 py-6 text-center text-[13px] text-ink-400">
                Tidak ada yang cocok. Coba kata kunci lain atau pilih kelompok berbeda.
              </p>
            ) : null}

            {mode === 'waktu' ? (
              <section className="flex flex-col gap-2">
                <h2 className="mb-1 flex items-center gap-2 text-[12px] font-600 uppercase tracking-[0.08em] text-ink-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-honey-400" />
                  Urut waktu
                  <span className="rounded-full border border-ink-700 px-2 py-0.5 font-mono text-[10.5px] text-ink-400">
                    {timeMode.length}
                  </span>
                </h2>
                {timeMode.map((it) => (
                  <ItemRow key={it.id} item={it} date={doc?.date ?? ''} showGroup />
                ))}
              </section>
            ) : (
              <div className="flex flex-col gap-6">
                {visible.map((g) => (
                  <section key={g.id} className="flex flex-col gap-2">
                    <h2 className="mb-1 flex flex-wrap items-center gap-2 text-[12px] font-600 uppercase tracking-[0.08em] text-ink-300">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: groupVar(g.id) }}
                        aria-hidden="true"
                      />
                      {g.label}
                      <span className="rounded-full border border-ink-700 px-2 py-0.5 font-mono text-[10.5px] text-ink-400">
                        {g.items.length}
                      </span>
                      <span className="hidden text-[11px] font-400 normal-case tracking-normal text-ink-500 sm:inline">
                        {g.note}
                      </span>
                    </h2>
                    {g.items.map((it) => (
                      <ItemRow key={it.id} item={it} date={doc?.date ?? ''} />
                    ))}
                  </section>
                ))}
              </div>
            )}

            {doc ? (
              <p className="mt-6 border-t border-ink-800 pt-3 text-[11px] leading-relaxed text-ink-600">
                Sumber: berita utama lewat RSS, Hacker News, arXiv, Hugging Face, GitHub. Judul yang sama
                dari beberapa penerbit digabung jadi satu baris. Halaman ini statis, tanpa cookie dan
                tanpa pelacakan.
              </p>
            ) : null}
          </div>
        </div>
      </main>

      <footer className="mt-auto border-t border-ink-800 bg-ink-950">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-3 text-[11px] text-ink-500 sm:px-5">
          <span>paimonchan.io</span>
          <a href="/" className="transition-colors hover:text-ink-200">
            Kembali ke gateway
          </a>
        </div>
      </footer>
    </div>
  )
}
