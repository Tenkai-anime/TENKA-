// TENKAİ AI: kural tabanlı katalog otomasyonu. Yalnızca veritabanını günceller, koda dokunmaz.
import { initializeApp, cert } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { fetchAnime } from '../src/lib/anilist.ts'
import type { Anime, Episode } from '../src/types.ts'
import { airedCount, missingEpisodes, retry, safeUrl, usable } from '../src/lib/logic.ts'

if (!process.env.FIREBASE_SERVICE_ACCOUNT) throw new Error('FIREBASE_SERVICE_ACCOUNT tanımlı değil')
initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) })
const db = getFirestore()

interface FeedItem {
  title: string
  link: string
  infoHash?: string
  pubDate?: string
}

const stats = {
  at: Date.now(),
  ok: true,
  updated: 0,
  newEpisodes: 0,
  added: 0,
  brokenLinks: 0,
  reads: 0,
  writes: 0,
  videos: 0,
  videoRejected: 0,
  rss: 'kapalı' as string,
}

const pause = () => new Promise(r => setTimeout(r, 2500)) // AniList istek sınırına saygı

async function task(id: string, fn: () => Promise<void>) {
  const ref = db.doc(`tasks/${id}`)
  try {
    await retry(fn)
    const old = await ref.get()
    stats.reads++
    if (old.exists) {
      await ref.delete()
      stats.writes++
    }
  } catch (e: any) {
    stats.ok = false
    const attempts = ((await ref.get()).data()?.attempts ?? 0) + 1
    await ref.set({ at: Date.now(), error: String(e.message).slice(0, 300), attempts })
    stats.writes++
  }
}

async function alive(url: string) {
  if (url.startsWith('magnet:')) return true
  const res = await fetch(url, {
    method: 'HEAD',
    redirect: 'follow',
    signal: AbortSignal.timeout(15000),
  })
  return res.ok
}

function decodeXml(text: string): string {
  return text
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .trim()
}

function extractTag(xml: string, tag: string): string {
  const cdata = new RegExp(`<${tag}[^>]*><!\\[CDATA\\[([\\s\\S]*?)\\]\\]></${tag}>`, 'i').exec(xml)
  if (cdata?.[1]) return cdata[1].trim()
  const plain = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i').exec(xml)
  return plain?.[1] ? decodeXml(plain[1]) : ''
}

function parseRssItems(xml: string): FeedItem[] {
  const items: FeedItem[] = []
  const matches = xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)
  for (const m of matches) {
    const block = m[1]
    const title = extractTag(block, 'title')
    const link = extractTag(block, 'link')
    const infoHash = extractTag(block, 'nyaa:infoHash') || undefined
    const pubDate = extractTag(block, 'pubDate') || undefined
    if (title && link) items.push({ title, link, infoHash, pubDate })
  }
  return items
}

function extractEpisodeNumber(title: string): number | null {
  const patterns = [
    /(?:^|[\s_\-\[\(])(?:ep|e|episode)?\s*[-#]?\s*(\d{1,4})(?:v\d+)?(?=[\s_\-\]\)\.]|$)/i,
    /\s-\s(\d{1,4})(?:v\d+)?(?=\s|\[|\(|$)/i,
  ]
  for (const p of patterns) {
    const match = p.exec(title)
    if (match?.[1]) {
      const n = Number(match[1])
      if (Number.isFinite(n) && n > 0 && n < 2000) return n
    }
  }
  return null
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function matchesAnimeTitle(itemTitle: string, candidates: string[]): boolean {
  const normItem = normalizeText(itemTitle)
  return candidates.some(c => {
    const normCand = normalizeText(c)
    return normCand.length >= 3 && normItem.includes(normCand)
  })
}

async function fetchNyaaRss(query: string): Promise<FeedItem[]> {
  const url = `https://nyaa.si/?page=rss&c=1_2&f=0&q=${encodeURIComponent(query)}`
  const res = await fetch(url, {
    headers: { 'User-Agent': 'TENKAI-Sync/1.0' },
    signal: AbortSignal.timeout(20000),
  })
  if (!res.ok) throw new Error(`Nyaa RSS hatası: ${res.status}`)
  const xml = await res.text()
  return parseRssItems(xml)
}

// Yeni animeleri ekler (yalnızca bilgi; kaynak eklemez). AniList toplu kopyalamayı yasakladığı için sınırlıdır.
const MAX_TOTAL = 200, MAX_PER_RUN = 20
const ids = async (name: string) => (await db.collection(name).select().get()).docs.map(d => Number(d.id))
const known = new Set(await ids('anime')), removed = new Set(await ids('removed'))
stats.reads += known.size + removed.size
const sequels = new Set<number>()

async function addAll(list: Anime[]) {
  for (const a of list) {
    if (known.size >= MAX_TOTAL || stats.added >= MAX_PER_RUN) return
    if (known.has(a.id) || removed.has(a.id) || a.status === 'NOT_YET_RELEASED') continue
    await db.doc(`anime/${a.id}`).create({ ...a, published: true, addedAt: Date.now() })
    known.add(a.id)
    stats.writes++
    stats.added++
  }
}

await task('yeni-animeler', async () => addAll(await fetchAnime({ sort: 'TRENDING_DESC' })))

const catalog = (await db.collection('anime').limit(MAX_TOTAL).get()).docs
stats.reads += catalog.length

for (let i = 0; i < catalog.length; i += 50) {
  const group = catalog.slice(i, i + 50)
  await task(`guncelle-${i / 50}`, async () => {
    const fresh = await fetchAnime({ ids: group.map(d => Number(d.id)) })
    await pause()
    for (const doc of group) {
      const old = doc.data(), a = fresh.find(x => x.id === Number(doc.id))
      if (!a) continue
      for (const r of a.related ?? []) if (r.relation === 'SEQUEL' && !known.has(r.id)) sequels.add(r.id)
      if (!old.locked) {
        const changed = Object.fromEntries(
          Object.entries(a).filter(([k, v]) => v !== '' && JSON.stringify(old[k]) !== JSON.stringify(v))
        )
        if (Object.keys(changed).length) {
          await doc.ref.set(changed, { merge: true })
          stats.writes++
          stats.updated++
        }
      }
      const aired = airedCount(a)
      if (!aired) continue
      const existing = await doc.ref.collection('episodes').select().get()
      stats.reads += existing.size || 1
      for (const n of missingEpisodes(aired, existing.docs.map(d => Number(d.id)))) {
        await doc.ref.collection('episodes').doc(String(n)).create({
          number: n,
          title: '',
          airDate: '',
          sources: [],
          subtitle: '',
          published: true,
        })
        stats.writes++
        stats.newEpisodes++
      }
    }
  })
}

await task('devam-sezonlari', async () => {
  if (sequels.size) await addAll(await fetchAnime({ ids: [...sequels].slice(0, 50) }))
})

await task('video-baglantilari', async () => {
  const eps = (await db.collectionGroup('episodes').get()).docs.filter(d => d.data().sources?.length)
  stats.reads += eps.length
  const start = eps.length ? (Math.floor(Date.now() / 21600000) * 30) % eps.length : 0
  for (const d of eps.slice(start, start + 30)) {
    let changed = false
    const sources = []
    for (const s of d.data().sources) {
      const ok = s.url?.startsWith('magnet:') || safeUrl(s.url) ? await alive(s.url).catch(() => null) : false
      if (ok === null) {
        sources.push(s)
        continue
      }
      sources.push({ ...s, status: ok ? 'ok' : 'broken', checkedAt: Date.now() })
      changed = true
      if (!ok) {
        stats.brokenLinks++
        await db.doc(`errors/link-${d.ref.path.replaceAll('/', '-')}`).set({
          at: Date.now(),
          page: d.ref.path,
          message: `Kaynak bağlantısı çalışmıyor: ${s.label}`,
        })
        stats.writes++
      }
    }
    if (changed) {
      await d.ref.update({ sources })
      stats.writes++
    }
  }
})

// Nyaa.si RSS: yalnızca kullanılabilir kaynağı eksik bölümler için eşleşen kayıtları ekler.
const RSS_ANIME_PER_RUN = 20
await task('nyaa-kaynaklar', async () => {
  stats.rss = 'çalıştı'
  const docs = (await db.collection('anime').get()).docs
  stats.reads += docs.length
  const offset = (Math.floor(Date.now() / 86400000) * RSS_ANIME_PER_RUN) % Math.max(docs.length, 1)

  for (const doc of docs.slice(offset, offset + RSS_ANIME_PER_RUN)) {
    const a = doc.data() as Anime
    const eps = (await doc.ref.collection('episodes').get()).docs
    stats.reads += eps.length || 1
    const need = eps.map(d => d.data() as Episode).filter(e => !usable(e.sources ?? []).length)
    if (!need.length) continue

    const queryTitle = a.title || a.altTitles?.[0]
    if (!queryTitle) continue

    let items: FeedItem[] = []
    try {
      items = await fetchNyaaRss(queryTitle)
    } catch {
      stats.videoRejected++
      continue
    }

    const candidates = [a.title, ...(a.altTitles ?? [])].filter(Boolean)
    const now = Date.now()

    for (const item of items) {
      if (!matchesAnimeTitle(item.title, candidates)) {
        stats.videoRejected++
        continue
      }
      const epNum = extractEpisodeNumber(item.title)
      if (!epNum) {
        stats.videoRejected++
        continue
      }
      const target = need.find(e => e.number === epNum)
      if (!target) continue

      const url = item.infoHash
        ? `magnet:?xt=urn:btih:${item.infoHash}&dn=${encodeURIComponent(item.title)}`
        : item.link

      const kept = (target.sources ?? []).filter(s => s.status !== 'broken')
      const alreadyExists = kept.some(s => s.url === url)
      if (alreadyExists) continue

      const newSource = {
        label: item.infoHash ? 'Nyaa Magnet' : 'Nyaa Torrent',
        url,
        provider: 'nyaa',
        title: item.title,
        status: 'ok',
        addedAt: now,
      }

      await doc.ref.collection('episodes').doc(String(epNum)).set(
        { sources: [...kept, newSource] },
        { merge: true }
      )
      stats.videos++
      stats.writes++
    }
  }
})

await db.collection('runs').add(stats)
console.log(stats)
if (!stats.ok) process.exitCode = 1
