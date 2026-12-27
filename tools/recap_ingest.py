#!/usr/bin/env python3
"""Rekap harian: kumpulkan kejadian hari ini dari banyak sumber, kelompokkan, tulis JSON.

Jalan dari root repo gateway:
    python3 tools/recap_ingest.py                 # hari ini
    python3 tools/recap_ingest.py --days 3        # tiga hari terakhir
    python3 tools/recap_ingest.py --date 2026-12-05

Output:
    public/data/recap/index.json          daftar tanggal + ringkasan angka
    public/data/recap/YYYY-MM-DD.json     isi rekap satu hari

Stdlib saja (urllib, xml.etree, json) plus `gh` CLI untuk pencarian repo GitHub.
"""
from __future__ import annotations

import argparse
import json
import math
from time import sleep as _sleep
import re
import subprocess
import sys
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import date, datetime, time, timedelta, timezone
from html import unescape
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "data" / "recap"
# Zona kerja user: WIB (UTC+7). Server ini jalan di UTC+8, jadi jangan pakai
# waktu lokal server untuk menentukan batas "hari ini".
TZ = timezone(timedelta(hours=7))
UA = "Mozilla/5.0 (compatible; paimonchan-recap/2.0; +https://paimonchan.github.io/)"
TIMEOUT = 25

# ------------------------------------------------------------------ kelompok
GROUPS = [
    ("dunia",     "Dunia",           "Peristiwa internasional dari kantor berita utama."),
    ("indonesia", "Indonesia",       "Berita dalam negeri."),
    ("bisnis",    "Bisnis & Pasar",  "Pasar, perusahaan, ekonomi."),
    ("tech",      "Tech",            "Produk, industri, dan diskusi teknis."),
    ("ai",        "AI & Riset",      "Model, paper, dan riset."),
    ("video",     "Video AI",         "Model, demo, dan paper video generatif."),
    ("sains",     "Sains & Antariksa", "Temuan dan misi."),
    ("repo",      "Repo & Tools",    "Proyek yang baru naik."),
    ("tulisan",   "Tulisan",         "Esai dan catatan panjang."),
]
GROUP_IDS = [g[0] for g in GROUPS]
GROUP_LABEL = {g[0]: g[1] for g in GROUPS}

# Batas item per kelompok supaya halaman tetap murah dibaca.
GROUP_LIMIT = {"dunia": 12, "indonesia": 10, "bisnis": 7, "tech": 14,
               "ai": 12, "video": 10, "sains": 9, "repo": 7, "tulisan": 5}

# Pipeline tag Hugging Face yang dipakai kelompok Video AI. text-to-video dan
# image-to-video saja tidak cukup: video-to-video berisi LoRA tukar karakter dan
# upsampler, video-text-to-text menangkap model pemaham video. video-classification
# tidak diambil karena isinya classifier lama (VideoMAE, XClip), bukan model
# generatif. Tag audio-to-video, video-segmentation, video-object-tracking, dan
# zero-shot-video-classification sudah dicek dan nol model di Hugging Face.
VIDEO_HF_TAGS = ("text-to-video", "image-to-video", "video-to-video", "video-text-to-text")

# Umur maksimal model video di daftar trending. Tanpa batas ini isinya model
# lama yang suka-nya sudah menumpuk berbulan-bulan (LTX-Video dari Oktober 2024,
# HunyuanVideo dari Desember 2024), dan kelompoknya jadi sama tiap hari. Dengan
# batas 30 hari isinya model yang baru muncul dan sudah ramai.
VIDEO_HF_AGE = 30

# Kata khas video generatif untuk item dari sumber umum. "video" telanjang tidak
# dipakai: CNN Indonesia punya banyak judul "VIDEO: ..." yang isinya klip berita
# biasa, bukan video AI. Saringan ini juga hanya berlaku untuk kelompok tech, ai,
# dan sains, supaya berita dunia tidak ikut tergeser.
VIDEO_KW = re.compile(
    r"video generation|generative video|text-to-video|image-to-video|video-to-video|"
    r"video diffusion|video model|video llm|\bsora\b|\bveo\b|\bkling\b|seedance|"
    r"hunyuan|wan\s?2|\bltx\b|cogvideo|\bmochi\b|minimax[\s-]?h3|\brunway\b|"
    r"pika labs|luma dream|ai video|aivideo", re.I)

# name, url, group, max, bobot (bobot dipakai buat urutan di dalam kelompok)
# name, url, group, max item, bobot urutan, toleransi mundur (hari)
# Toleransi mundur dipakai sumber yang terbitnya jarang: Nature mingguan, Import AI
# mingguan, blog HF beberapa hari sekali. Item yang lebih tua tetap masuk tapi UI
# menandai tanggal aslinya.
FEEDS = [
    ("BBC World",       "https://feeds.bbci.co.uk/news/world/rss.xml",  "dunia", 20, 10, 0),
    ("Al Jazeera",      "https://www.aljazeera.com/xml/rss/all.xml",    "dunia", 20, 8, 0),
    ("NYT World",       "https://rss.nytimes.com/services/xml/rss/nyt/World.xml", "dunia", 20, 9, 0),
    ("NPR World",       "https://feeds.npr.org/1004/rss.xml",           "dunia", 12, 7, 1),

    ("Antara",          "https://www.antaranews.com/rss/terkini.xml",   "indonesia", 20, 9, 0),
    ("CNN Indonesia",   "https://www.cnnindonesia.com/rss",             "indonesia", 25, 8, 0),
    ("Tempo",           "https://rss.tempo.co/nasional",                "indonesia", 20, 8, 1),

    ("Bloomberg",       "https://feeds.bloomberg.com/markets/news.rss", "bisnis", 20, 9, 0),
    ("CNBC Markets",    "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=100003114", "bisnis", 20, 8, 1),

    ("The Verge",       "https://www.theverge.com/rss/index.xml",       "tech", 15, 8, 1),
    ("Ars Technica",    "https://feeds.arstechnica.com/arstechnica/index", "tech", 15, 8, 1),
    ("TechCrunch",      "https://techcrunch.com/feed/",                 "tech", 15, 7, 1),

    ("HF Blog",         "https://huggingface.co/blog/feed.xml",         "ai", 10, 7, 3),
    ("Import AI",       "https://importai.substack.com/feed",           "ai", 6, 7, 7),

    ("Nature",          "https://www.nature.com/nature.rss",            "sains", 12, 9, 3),
    ("Phys.org",        "https://phys.org/rss-feed/",                   "sains", 12, 7, 1),
    ("ScienceDaily",    "https://www.sciencedaily.com/rss/top/science.xml", "sains", 12, 6, 3),
    ("NASA",            "https://www.nasa.gov/rss/dyn/breaking_news.rss", "sains", 8, 7, 1),
    ("SpaceNews",       "https://spacenews.com/feed/",                  "sains", 8, 6, 3),

    ("Simon Willison",  "https://simonwillison.net/atom/everything/",   "tulisan", 10, 8, 3),
    ("Krebs on Security", "https://krebsonsecurity.com/feed/",          "tulisan", 6, 7, 6),
    ("Jim Nielsen",     "https://blog.jim-nielsen.com/feed.xml",        "tulisan", 6, 6, 3),
    ("Astral Codex Ten", "https://www.astralcodexten.com/feed",         "tulisan", 6, 6, 3),
]

# ------------------------------------------------------------------ teks
DASH_MAP = {
    "\u2014": "-", "\u2013": "-", "\u2012": "-", "\u2015": "-",   # em/en dash
    "\u2026": " ",                                               # elipsis
    "\u00b7": "-", "\u2022": "-", "\u2027": "-",                  # bullet
    "\u2192": "->", "\u2190": "<-", "\u21d2": "=>",               # panah
    "\u2018": "'", "\u2019": "'", "\u201c": '"', "\u201d": '"',   # kutip melengkung
    "\u00a0": " ", "\u200b": "", "\u2032": "'", "\u2033": '"',
    "\u00ab": '"', "\u00bb": '"', "\u2039": "'", "\u203a": "'",
}


TRAILING = " \t,;:-(" + chr(34) + chr(39) + "\u201c\u201d\u2018\u2019"


def trim(text: str, limit: int) -> str:
    """Potong teks tanpa penanda elipsis. Utamakan akhir kalimat, kalau tidak ada
    potong di batas kata lalu rapikan sisa tanda baca yang menggantung."""
    if len(text) <= limit:
        return text
    cut = text[:limit]
    stop = max(cut.rfind(". "), cut.rfind("! "), cut.rfind("? "))
    if stop >= limit * 0.5:
        return cut[:stop + 1]
    cut = cut.rsplit(" ", 1)[0].rstrip(TRAILING)
    # Buang potongan yang masih menggantung di dalam tanda buka, mis. "(Source".
    tail = re.search(r"\s\([^()]*$", cut)
    if tail:
        cut = cut[:tail.start()].rstrip(TRAILING)
    return cut


def tidy(text: str, limit: int = 0) -> str:
    """Bersihkan teks: hapus tag, entitas, dan tanda baca khas AI."""
    s = text or ""
    s = re.sub(r"<!\[CDATA\[(.*?)\]\]>", r"\1", s, flags=re.S)
    s = re.sub(r"<[^>]+>", " ", s)
    s = unescape(s)
    for bad, good in DASH_MAP.items():
        s = s.replace(bad, good)
    s = unicodedata.normalize("NFKC", s)
    # Sisa titik beruntun dari sumber (mis. "(Source...") jangan lolos ke halaman.
    s = re.sub(r"\.{2,}", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    # Sisa tanda buka yang tidak pernah ditutup (potongan feed) dibuang.
    s = re.sub(r"\s[([{][^)\]}]*$", "", s).strip()
    if limit and len(s) > limit:
        s = trim(s, limit)
    return s.strip(" \t")


def iso(dt: datetime) -> str:
    return dt.astimezone(TZ).replace(microsecond=0).isoformat()


def day_bounds(d: date):
    start = datetime.combine(d, time.min, tzinfo=TZ)
    return start, start + timedelta(days=1)


# ------------------------------------------------------------------ ambil
def fetch(url: str, timeout: int = TIMEOUT, attempts: int = 3) -> bytes:
    """Ambil URL dengan percobaan ulang: beberapa server suka memutus koneksi di tengah."""
    last: Exception | None = None
    for attempt in range(1, attempts + 1):
        req = urllib.request.Request(url, headers={
            "User-Agent": UA,
            "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml, */*",
            "Accept-Language": "en,id;q=0.8",
            "Connection": "close",
        })
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except Exception as exc:      # noqa: BLE001 - apa pun, coba lagi
            last = exc
            if attempt < attempts:
                _sleep(1.5 * attempt)
    raise last if last else RuntimeError("fetch gagal")


def fetch_json(url: str, timeout: int = TIMEOUT):
    return json.loads(fetch(url, timeout).decode("utf-8", "replace"))


def parse_date(raw: str) -> datetime | None:
    raw = (raw or "").strip()
    if not raw:
        return None
    for fmt in ("%a, %d %b %Y %H:%M:%S %z", "%a, %d %b %Y %H:%M:%S %Z",
                "%Y-%m-%dT%H:%M:%S%z", "%Y-%m-%dT%H:%M:%SZ", "%Y-%m-%dT%H:%M:%S.%f%z",
                "%a, %d %b %Y %H:%M %z", "%Y-%m-%d %H:%M:%S"):
        try:
            dt = datetime.strptime(raw.replace("GMT", "+0000").replace("Z", "+0000"), fmt)
            return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
        except ValueError:
            continue
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if len(raw) <= 10:
            dt = datetime.combine(dt.date(), time.min)
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def node_text(node, *names) -> str:
    """Ambil teks anak pertama yang namanya cocok (namespace diabaikan)."""
    for child in node:
        tag = child.tag.split("}")[-1]
        if tag in names and (child.text or "").strip():
            return child.text
    return ""


def node_link(node) -> str:
    for child in node:
        if child.tag.split("}")[-1] != "link":
            continue
        if child.text and child.text.strip().startswith("http"):
            return child.text.strip()
        href = child.attrib.get("href", "")
        rel = child.attrib.get("rel", "alternate")
        if href and rel in ("alternate", ""):
            return href
    return ""


def parse_feed(body: bytes) -> list[dict]:
    try:
        root = ET.fromstring(body)
    except ET.ParseError:
        return []
    out = []
    for node in root.iter():
        if node.tag.split("}")[-1] not in ("item", "entry"):
            continue
        title = node_text(node, "title")
        link = node_link(node)
        if not title or not link:
            continue
        summary = node_text(node, "description", "summary", "content")
        out.append({
            "title": title,
            "url": link,
            "summary": summary,
            "published": node_text(node, "pubDate", "published", "updated", "date"),
        })
    return out


def src_feeds(day: date) -> list[dict]:
    events = []
    for name, url, group, cap, weight, lookback in FEEDS:
        try:
            rows = parse_feed(fetch(url))
        except Exception as exc:
            print(f"    {name:16} gagal: {type(exc).__name__} {exc}", file=sys.stderr)
            continue
        kept = 0
        for row in rows:
            dt = parse_date(row["published"])
            if dt is not None:
                age = (day - dt.astimezone(TZ).date()).days
                if age < 0 or age > lookback:
                    continue
            title = tidy(row["title"], 200)
            if not title:
                continue
            events.append(make_event(
                eid=f"feed:{abs(hash((name, row['url']))) % 10**12}",
                group=group, title=title, summary=tidy(row["summary"], 240),
                url=row["url"], source=name, time=iso(dt) if dt else None,
                weight=weight, domain=domain_of(row["url"])))
            kept += 1
            if kept >= cap:
                break
        if not kept:
            print(f"    {name:16} 0 item untuk {day}", file=sys.stderr)
    return events


def domain_of(url: str) -> str:
    host = re.sub(r"^https?://", "", url or "").split("/")[0]
    return re.sub(r"^www\.", "", host)


def make_event(*, eid, group, title, summary, url, source, time=None, weight=5,
               domain="", metric=None, tags=None, extra=None) -> dict:
    return {
        "id": eid,
        "group": group,
        "title": title,
        "summary": summary,
        "url": url,
        "sources": [source],
        "domain": domain,
        "time": time,
        "metric": metric,
        "tags": [t for t in (tags or []) if t],
        "weight": weight,
        "extra": extra or {},
    }


def src_hn(day: date) -> list[dict]:
    start, end = day_bounds(day)
    url = ("https://hn.algolia.com/api/v1/search_by_date?tags=story"
           f"&numericFilters=created_at_i%3E{int(start.timestamp())},"
           f"created_at_i%3C{int(end.timestamp())}&hitsPerPage=1000")
    hits = [h for h in fetch_json(url).get("hits", [])
            if (h.get("points") or 0) >= 60]
    hits.sort(key=lambda h: h.get("points") or 0, reverse=True)
    out = []
    for h in hits[:16]:
        link = h.get("url") or f"https://news.ycombinator.com/item?id={h['objectID']}"
        out.append(make_event(
            eid=f"hn:{h['objectID']}", group="tech",
            title=tidy(h.get("title") or "", 200),
            summary=tidy(h.get("story_text") or "", 200),
            url=link, source="Hacker News",
            time=iso(datetime.fromtimestamp(h["created_at_i"], timezone.utc)),
            weight=9, domain=domain_of(link),
            metric={"label": "poin HN", "value": h.get("points") or 0},
            extra={"komentar": h.get("num_comments") or 0,
                   "diskusi": f"https://news.ycombinator.com/item?id={h['objectID']}"}))
    return out


def src_arxiv(day: date) -> list[dict]:
    url = ("https://export.arxiv.org/api/query?search_query=cat:cs.AI+OR+cat:cs.CL+OR+cat:cs.LG"
           "&sortBy=submittedDate&sortOrder=descending&max_results=80")
    ns = {"a": "http://www.w3.org/2005/Atom", "arxiv": "http://arxiv.org/schemas/atom"}
    try:
        root = ET.fromstring(fetch(url))
    except Exception:
        return []
    out = []
    for e in root.findall("a:entry", ns):
        pub = e.findtext("a:published", default="", namespaces=ns)
        dt = parse_date(pub)
        if dt is None or (day - dt.astimezone(TZ).date()).days > 5:
            break
        link = e.findtext("a:id", default="", namespaces=ns)
        cats = [c.attrib.get("term", "") for c in e.findall("arxiv:primary_category", ns)]
        out.append(make_event(
            eid=f"arxiv:{link.rsplit('/', 1)[-1]}", group="ai",
            title=tidy(e.findtext("a:title", default="", namespaces=ns), 200),
            summary=tidy(e.findtext("a:summary", default="", namespaces=ns), 260),
            url=link, source="arXiv", time=iso(dt), weight=6, domain="arxiv.org",
            tags=cats, extra={"penulis": [a.findtext("a:name", default="", namespaces=ns)
                                          for a in e.findall("a:author", ns)][:4]}))
        if len(out) >= 12:
            break
    return out


def src_hf_papers(day: date) -> list[dict]:
    try:
        items = fetch_json("https://huggingface.co/api/daily_papers?limit=40")
    except Exception:
        return []
    out = []
    for it in items:
        p = it.get("paper", {})
        pub = (p.get("publishedAt") or "")[:10]
        if pub:
            try:
                pd = date.fromisoformat(pub)
            except ValueError:
                continue
            if (day - pd).days > 3 or pd > day:
                continue
        out.append(make_event(
            eid=f"hfp:{p.get('id','')}", group="ai",
            title=tidy(it.get("title") or p.get("title") or "", 200),
            summary=tidy(it.get("summary") or p.get("summary") or "", 260),
            url=f"https://huggingface.co/papers/{p.get('id','')}",
            source="HF Daily Papers", time=None, weight=7, domain="huggingface.co",
            tags=[t for t in (p.get("tags") or [])][:4],
            metric={"label": "upvote", "value": it.get("upvotes") or p.get("upvotes") or 0},
            extra={"penulis": [a.get("name") for a in (p.get("authors") or [])][:4]}))
    return out[:8]


def src_hf_trending(day: date) -> list[dict]:
    try:
        data = fetch_json("https://huggingface.co/api/trending?limit=20")
    except Exception:
        return []
    items = data if isinstance(data, list) else data.get("recentlyTrending", [])
    out = []
    for it in items:
        rd = it.get("repoData") or it
        name = rd.get("id") or ""
        if not name:
            continue
        out.append(make_event(
            eid=f"hfm:{name}", group="ai", title=name,
            summary=tidy((rd.get("cardData") or {}).get("short_description") or "", 200),
            url=f"https://huggingface.co/{name}", source="HF Trending", weight=6,
            domain="huggingface.co", tags=[rd.get("pipeline_tag") or ""],
            metric={"label": "suka", "value": rd.get("likes") or 0},
            extra={"unduhan": rd.get("downloads") or 0}))
    return out[:8]


def src_hf_video(day: date) -> list[dict]:
    """Model video di Hugging Face dari empat pipeline tag, urut skor trending."""
    out: list[dict] = []
    seen: set[str] = set()
    for tag in VIDEO_HF_TAGS:
        url = (f"https://huggingface.co/api/models?pipeline_tag={tag}"
               "&sort=trendingScore&direction=-1&limit=20&full=false")
        try:
            rows = fetch_json(url)
        except Exception as exc:
            print(f"    HF video {tag:18} gagal: {type(exc).__name__} {exc}", file=sys.stderr)
            continue
        for m in rows[:20]:
            name = m.get("id") or ""
            if not name or name in seen:
                continue
            created = (m.get("createdAt") or "")[:10]
            try:
                cday = date.fromisoformat(created)
            except ValueError:
                continue
            if cday > day or (day - cday).days > VIDEO_HF_AGE:
                continue
            seen.add(name)
            out.append(make_event(
                eid=f"hfvideo:{name}", group="video", title=name,
                summary=tidy((m.get("cardData") or {}).get("short_description") or "", 200),
                url=f"https://huggingface.co/{name}", source="HF Video",
                time=(m.get("createdAt") or None), weight=6, domain="huggingface.co",
                tags=[tag], metric={"label": "suka", "value": m.get("likes") or 0},
                extra={"unduhan": m.get("downloads") or 0}))
    return out


def src_arxiv_video(day: date) -> list[dict]:
    """Paper video generatif di arXiv, dicari lewat kata kunci bukan kategori."""
    q = 'all:"video generation" OR all:"video diffusion" OR all:"text-to-video"'
    url = ("https://export.arxiv.org/api/query?search_query=" + urllib.parse.quote(q)
           + "&sortBy=submittedDate&sortOrder=descending&max_results=40")
    ns = {"a": "http://www.w3.org/2005/Atom", "arxiv": "http://arxiv.org/schemas/atom"}
    # arXiv membatasi satu permintaan per tiga detik dan src_arxiv sudah memanggil
    # sekali sebelumnya. Tanpa jeda ini permintaan kedua kena 429 dan kelompok
    # Video AI kehilangan seluruh paper-nya.
    _sleep(3.5)
    try:
        root = ET.fromstring(fetch(url, attempts=4))
    except Exception as exc:
        print(f"    arXiv video       gagal: {type(exc).__name__} {exc}", file=sys.stderr)
        return []
    out: list[dict] = []
    for e in root.findall("a:entry", ns):
        pub = e.findtext("a:published", default="", namespaces=ns)
        dt = parse_date(pub)
        if dt is None or (day - dt.astimezone(TZ).date()).days > 5:
            break
        link = e.findtext("a:id", default="", namespaces=ns)
        cats = [c.attrib.get("term", "") for c in e.findall("arxiv:primary_category", ns)]
        out.append(make_event(
            eid=f"arxiv:{link.rsplit('/', 1)[-1]}", group="video",
            title=tidy(e.findtext("a:title", default="", namespaces=ns), 200),
            summary=tidy(e.findtext("a:summary", default="", namespaces=ns), 260),
            url=link, source="arXiv", time=iso(dt), weight=6, domain="arxiv.org",
            tags=cats, extra={"penulis": [a.findtext("a:name", default="", namespaces=ns)
                                          for a in e.findall("a:author", ns)][:4]}))
        if len(out) >= 12:
            break
    return out


def reclassify_video(events: list[dict]) -> int:
    """Item dari sumber umum yang judulnya jelas soal video generatif pindah ke
    kelompok video. Dijalankan sebelum cluster supaya judul kembar dari sumber
    berbeda (mis. paper yang sama di HF Daily Papers dan arXiv) tetap menyatu."""
    n = 0
    for e in events:
        if e["group"] in ("tech", "ai", "sains") and VIDEO_KW.search(e["title"] or ""):
            e["group"] = "video"
            n += 1
    return n


def src_github(day: date) -> list[dict]:
    since = (day - timedelta(days=1)).isoformat()
    try:
        r = subprocess.run(
            ["gh", "search", "repos", "--created", f">={since}", "--sort", "stars",
             "--limit", "25", "--json",
             "fullName,stargazersCount,description,language,url,createdAt"],
            capture_output=True, text=True, timeout=45)
        rows = json.loads(r.stdout or "[]")
    except Exception as exc:
        print(f"    GitHub           gagal: {exc}", file=sys.stderr)
        return []
    out = []
    for row in rows[:10]:
        out.append(make_event(
            eid=f"gh:{row['fullName']}", group="repo", title=row["fullName"],
            summary=tidy(row.get("description") or "", 200),
            url=row.get("url") or f"https://github.com/{row['fullName']}",
            source="GitHub", time=row.get("createdAt"), weight=7, domain="github.com",
            tags=[row.get("language") or ""],
            metric={"label": "bintang", "value": row.get("stargazersCount") or 0}))
    return out


# ------------------------------------------------------------------ kelompokkan
STOP = set("""a an the of to in on for and or with at by from is are was were be been
this that these those it its as into over after before about new says say said will
akan dan atau di ke dari untuk pada dengan yang ini itu para lebih sudah belum
live update video watch photos how why what when where who
january february march april may june july august september october november december
januari februari maret mei juni juli agustus oktober desember
""".split())


def tokens(title: str) -> set[str]:
    words = re.findall(r"[a-z0-9]+", title.lower())
    return {w for w in words
            if len(w) > 2 and w not in STOP and not (w.isdigit() and len(w) == 4)}


def jaccard(a: set[str], b: set[str]) -> float:
    if not a or not b:
        return 0.0
    return len(a & b) / len(a | b)


def cluster(events: list[dict]) -> list[dict]:
    """Gabungkan headline yang sama dari beberapa sumber jadi satu kejadian."""
    events = sorted(events, key=lambda e: (e["time"] or "", e["weight"]), reverse=True)
    out: list[dict] = []
    toks: list[set[str]] = []
    for e in events:
        t = tokens(e["title"])
        best, best_score = -1, 0.0
        for i, other in enumerate(toks):
            if out[i]["group"] != e["group"] and e["group"] not in ("dunia", "indonesia", "bisnis"):
                continue
            score = jaccard(t, other)
            if score > best_score:
                best, best_score = i, score
        shared = len(t & toks[best]) if best >= 0 else 0
        overlap = shared / max(1, min(len(t), len(toks[best]))) if best >= 0 else 0.0
        if best >= 0 and shared >= 3 and (best_score >= 0.5 or overlap >= 0.55):
            keep = out[best]
            for src in e["sources"]:
                if src not in keep["sources"]:
                    keep["sources"].append(src)
                    keep["weight"] += 2
            keep["metric"] = keep["metric"] or e["metric"]
            if not keep["summary"] and e["summary"]:
                keep["summary"] = e["summary"]
            if not keep["time"] and e["time"]:
                keep["time"] = e["time"]
            keep["tags"] = (keep["tags"] + [t2 for t2 in e["tags"] if t2 not in keep["tags"]])[:6]
            keep["extra"].setdefault("lainnya", []).append(
                {"source": e["sources"][0], "url": e["url"], "title": e["title"]})
        else:
            out.append(e)
            toks.append(t)
    return out


def attention_map(items: list[dict]) -> dict[str, float]:
    """Skor perhatian 0-1 per label angka. Nilai mentah tidak bisa dibandingkan
    langsung (poin HN ribuan, upvote paper belasan), jadi tiap jenis dinormalkan
    ke nilai tertingginya sendiri."""
    top: dict[str, int] = {}
    for e in items:
        if e["metric"] and e["metric"]["value"]:
            top[e["metric"]["label"]] = max(top.get(e["metric"]["label"], 0), e["metric"]["value"])
    return {e["id"]: (e["metric"]["value"] / top[e["metric"]["label"]])
            for e in items
            if e["metric"] and e["metric"]["value"] and top.get(e["metric"]["label"])}


def score_of(e: dict, attention: dict[str, float] | None = None) -> float:
    """Skor sorotan: jumlah sumber yang memberitakan, bobot sumber, dan
    perhatian publik yang sudah dinormalkan."""
    base = len(e["sources"]) * 4 + e["weight"] * 0.6
    if attention:
        base += attention.get(e["id"], 0.0) * 4
    return base


# Batas item dari satu sumber di dalam satu kelompok. Tanpa ini, satu sumber
# bisa menyapu habis jatah slot kelompoknya sendiri.
PER_SOURCE_CAP = 4


def pick_group(events: list[dict], gid: str, limit: int,
               attention: dict[str, float] | None = None,
               per_source: int = PER_SOURCE_CAP) -> list[dict]:
    """Ambil item satu kelompok: pilih pakai skor, tampilkan urut waktu.

    Dua aturan, keduanya lahir dari kasus nyata:

    1. Skor, bukan waktu. Urutan lama memakai waktu terbit, jadi bobot cerita
       tidak pernah dihitung: pada 11 Des 2026 sebuah cerita HN 1.120 poin
       terbuang demi item hiburan yang terbit dua jam lebih baru, dan pada 12 Des
       cerita HN 1.459 poin juga ikut terbuang. Skornya dari score_of: jumlah
       sumber, perhatian publik, bobot sumber.
    2. Giliran per sumber, dibatasi per_source. Penyeleksian murni skor membuat
       arXiv hilang sama sekali dari AI dan Riset pada 12 Des (0 dari 12 slot,
       digantikan enam sumber Hugging Face), karena paper arXiv tidak punya angka
       upvote sementara item HF punya ribuan suka. Dengan giliran, tiap sumber
       mengisi satu slot per putaran, urut skor, jadi tidak ada sumber yang hilang
       selama masih ada slot. Sisa slot setelah cap terpakai diisi kandidat
       terbaik apa pun supaya kelompok yang sumbernya cuma satu tetap penuh.

    Urutan tampil tetap dari yang terbaru supaya enak dibaca.
    """
    pool = [e for e in events if e["group"] == gid]
    pool.sort(key=lambda e: (len(e["sources"]), score_of(e, attention), e["time"] or ""),
              reverse=True)

    by_source: dict[str, list[dict]] = {}
    for e in pool:
        by_source.setdefault(e["sources"][0] if e["sources"] else "", []).append(e)
    # Sumber terkuat duluan, supaya yang layak dapat giliran lebih awal.
    urut = sorted(by_source.items(), key=lambda kv: score_of(kv[1][0], attention), reverse=True)

    picked: list[dict] = []
    tally: dict[str, int] = {}
    putaran = 0
    while len(picked) < limit:
        nambah = False
        for src, items in urut:
            if len(picked) >= limit:
                break
            if putaran < len(items) and tally.get(src, 0) < per_source:
                picked.append(items[putaran])
                tally[src] = tally.get(src, 0) + 1
                nambah = True
        if not nambah:
            break
        putaran += 1

    # Cap dilepas hanya kalau kelompok belum penuh, misalnya GitHub di Repo.
    for e in pool:
        if len(picked) >= limit:
            break
        if e not in picked:
            picked.append(e)

    picked.sort(key=lambda e: e["time"] or "", reverse=True)
    return picked


def build_highlights(events: list[dict], limit: int = 6) -> list[dict]:
    attention = attention_map(events)
    ranked = sorted(events, key=lambda e: score_of(e, attention), reverse=True)
    picked: list[dict] = []
    per_group: dict[str, int] = {}
    seen_tokens: list[set[str]] = []
    for e in ranked:
        if per_group.get(e["group"], 0) >= 2:
            continue
        t = tokens(e["title"])
        # Cerita yang sama bisa muncul di dua kelompok berbeda (mis. tech dan
        # bisnis) dan tidak digabung cluster karena kelompoknya beda. Di daftar
        # sorotan, satu judul cukup sekali.
        if any(len(t & s) >= 3 and len(t & s) / max(1, min(len(t), len(s))) >= 0.55
               for s in seen_tokens):
            continue
        per_group[e["group"]] = per_group.get(e["group"], 0) + 1
        picked.append(e)
        seen_tokens.append(t)
        if len(picked) >= limit:
            break
    out = []
    for e in picked:
        why = []
        if len(e["sources"]) > 1:
            why.append(f"{len(e['sources'])} sumber")
        if e["metric"] and e["metric"]["value"]:
            why.append(f"{e['metric']['value']} {e['metric']['label']}")
        why.append(e["sources"][0] if e["sources"] else "")
        out.append({"group": e["group"], "title": e["title"], "url": e["url"],
                    "why": ", ".join([w for w in why if w])})
    return out


def build_narrative(groups: list[dict], all_items: list[dict]) -> list[dict]:
    """Ringkasan heuristik dari kelompok yang benar-benar tampil di halaman.
    Cron boleh menimpa slot ini dengan tulisan model."""
    if not all_items:
        return []
    lines = []

    total = len(all_items)
    news = [e for e in all_items if e["group"] in ("dunia", "indonesia", "bisnis")]
    multi = sorted([e for e in all_items if len(e["sources"]) > 1],
                   key=lambda e: len(e["sources"]), reverse=True)
    if multi:
        top = multi[0]
        lines.append('Paling banyak diberitakan: "' + top["title"] + '" dari ' +
                     f"{len(top['sources'])} sumber ({', '.join(top['sources'][:4])}).")
    if news:
        lines.append(f"{len(news)} dari {total} kejadian hari ini datang dari berita dunia, "
                     "Indonesia, dan pasar.")
    busiest = max(groups, key=lambda g: g["count"]) if groups else None
    if busiest:
        lines.append(f"Kelompok paling padat: {busiest['label']}, {busiest['count']} kejadian.")
    attention = attention_map(all_items)
    loud = max(all_items, key=lambda e: attention.get(e["id"], 0.0))
    if attention.get(loud["id"]):
        lines.append(f'Angka tertinggi hari ini: "{loud["title"]}" '
                     f'({loud["metric"]["value"]} {loud["metric"]["label"]}).')
    return [{"body": line} for line in lines]


# ------------------------------------------------------------------ susun
def build(day: date, keep_previous: bool = True) -> dict:
    events: list[dict] = []
    for fn in (src_feeds, src_hn, src_hf_papers, src_arxiv, src_hf_trending,
               src_hf_video, src_arxiv_video, src_github):
        try:
            got = fn(day)
            print(f"  {fn.__name__:16} {len(got):3}", file=sys.stderr)
            events += got
        except Exception as exc:
            print(f"  {fn.__name__:16} GAGAL {type(exc).__name__}: {exc}", file=sys.stderr)

    dipindah = reclassify_video(events)
    print(f"  {'ke video':16} {dipindah} item dari sumber umum", file=sys.stderr)

    merged = cluster(events)
    print(f"  {'cluster':16} {len(events)} -> {len(merged)}", file=sys.stderr)

    attention = attention_map(merged)
    groups = []
    for gid, label, note in GROUPS:
        items = pick_group(merged, gid, GROUP_LIMIT.get(gid, 8), attention)
        if items:
            groups.append({"id": gid, "label": label, "note": note, "count": len(items),
                           "items": items})

    doc = {
        "date": day.isoformat(),
        "generated_at": iso(datetime.now(timezone.utc)),
        "total": sum(g["count"] for g in groups),
        "sources": sorted({s for g in groups for e in g["items"] for s in e["sources"]}),
        "groups": groups,
        "narrative": build_narrative(groups, [e for g in groups for e in g["items"]]),
        "highlights": build_highlights(merged),
    }
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / f"{day.isoformat()}.json").write_text(
        json.dumps(doc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"  tulis {OUT}/{day.isoformat()}.json ({doc['total']} kejadian, "
          f"{len(doc['sources'])} sumber)", file=sys.stderr)
    return doc


def write_index() -> None:
    dates = sorted((p.stem for p in OUT.glob("*.json")
                    if p.stem != "index" and re.fullmatch(r"\d{4}-\d{2}-\d{2}", p.stem)),
                   reverse=True)
    entries = []
    for d in dates:
        try:
            doc = json.loads((OUT / f"{d}.json").read_text(encoding="utf-8"))
            entries.append({"date": d, "total": doc.get("total", 0),
                            "groups": {g["id"]: g["count"] for g in doc.get("groups", [])}})
        except Exception:
            continue
    (OUT / "index.json").write_text(json.dumps(
        {"updated": iso(datetime.now(timezone.utc)), "dates": dates, "entries": entries},
        ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"index.json: {len(dates)} tanggal", file=sys.stderr)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--date", default=None)
    ap.add_argument("--days", type=int, default=1)
    a = ap.parse_args()
    end = date.fromisoformat(a.date) if a.date else datetime.now(TZ).date()
    for i in range(a.days):
        d = end - timedelta(days=i)
        print(f"== {d} ==", file=sys.stderr)
        build(d)
    write_index()


if __name__ == "__main__":
    main()
