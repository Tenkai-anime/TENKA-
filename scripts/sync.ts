// TENKAİ AI: kural tabanlı katalog otomasyonu. Yalnızca veritabanını günceller, koda dokunmaz.
import { initializeApp, cert } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { fetchAnime } from '../src/lib/anilist.ts'
import type { Anime, Episode } from '../src/types.ts'
import { airedCount, missingEpisodes, retry, safeUrl, usable, youtubeId } from '../src/lib/logic.ts'
import { channelPlaylists, findEpisodes, matchesTitle, minLength, toSource, type Playlist } from '../src/lib/youtube.ts'

if (!process.env.FIREBASE_SERVICE_ACCOUNT) throw new Error('FIREBASE_SERVICE_ACCOUNT tanımlı değil')
initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) })
const db = getFirestore()
const stats = { at: Date.now(), ok: true, updated: 0, newEpisodes: 0, added: 0, brokenLinks: 0, reads: 0, writes: 0, videos: 0, videoRejected: 0, youtube: 'kapalı' as string }
const pause = () => new Promise(r => setTimeout(r, 2500)) // AniList istek sınırına saygı

async function task(id: string, fn: () => Promise<void>) {
  const ref = db.doc(`tasks/${id}`)
  try { await retry(fn); const old = await ref.get(); stats.reads++; if (old.exists) { await ref.delete(); stats.writes++ } }
  catch (e: any) {
    stats.ok = false
    const attempts = ((await ref.get()).data()?.attempts ?? 0) + 1
    await ref.set({ at: Date.now(), error: String(e.message).slice(0, 300), attempts }); stats.writes++
  }
}
async function alive(url: string) {
  const id = youtubeId(url)
  const res = await fetch(id ? `https://www.youtube.com/oembed?format=json&url=https://youtu.be/${id}` : url, { method: id ? 'GET' : 'HEAD', redirect: 'follow', signal: AbortSignal.timeout(15000) })
  return res.ok
}

// Yeni animeleri ekler (yalnızca bilgi; video eklemez). AniList toplu kopyalamayı yasakladığı için sınırlıdır.
const MAX_TOTAL = 200, MAX_PER_RUN = 20
const ids = async (name: string) => (await db.collection(name).select().get()).docs.map(d => Number(d.id))
const known = new Set(await ids('anime')), removed = new Set(await ids('removed')); stats.reads += known.size + removed.size
const sequels = new Set<number>()
async function addAll(list: Anime[]) {
  for (const a of list) {
    if (known.size >= MAX_TOTAL || stats.added >= MAX_PER_RUN) return
    if (known.has(a.id) || removed.has(a.id) || a.status === 'NOT_YET_RELEASED') continue
    await db.doc(`anime/${a.id}`).create({ ...a, published: true, addedAt: Date.now() })
    known.add(a.id); stats.writes++; stats.added++
  }
}
await task('yeni-animeler', async () => addAll(await fetchAnime({ sort: 'TRENDING_DESC' })))

const catalog = (await db.collection('anime').limit(MAX_TOTAL).get()).docs; stats.reads += catalog.length

for (let i = 0; i < catalog.length; i += 50) {
  const group = catalog.slice(i, i + 50)
  await task(`guncelle-${i / 50}`, async () => {
    const fresh = await fetchAnime({ ids: group.map(d => Number(d.id)) }); await pause()
    for (const doc of group) {
      const old = doc.data(), a = fresh.find(x => x.id === Number(doc.id))
      if (!a) continue
      for (const r of a.related ?? []) if (r.relation === 'SEQUEL' && !known.has(r.id)) sequels.add(r.id)
      if (!old.locked) {
        const changed = Object.fromEntries(Object.entries(a).filter(([k, v]) => v !== '' && JSON.stringify(old[k]) !== JSON.stringify(v)))
        if (Object.keys(changed).length) { await doc.ref.set(changed, { merge: true }); stats.writes++; stats.updated++ }
      }
      const aired = airedCount(a)
      if (!aired) continue
      const existing = await doc.ref.collection('episodes').select().get(); stats.reads += existing.size || 1
      // Video kaynağı eklenmez: bölüm yalnızca "kaynak yok" olarak görünür.
      for (const n of missingEpisodes(aired, existing.docs.map(d => Number(d.id)))) {
        await doc.ref.collection('episodes').doc(String(n)).create({ number: n, title: '', airDate: '', sources: [], subtitle: '', published: true })
        stats.writes++; stats.newEpisodes++
      }
    }
  })
}

await task('devam-sezonlari', async () => { if (sequels.size) await addAll(await fetchAnime({ ids: [...sequels].slice(0, 50) })) })

await task('video-baglantilari', async () => {
  // Her çalışmada en fazla 30 bölüm, sırayla.
  const eps = (await db.collectionGroup('episodes').get()).docs.filter(d => d.data().sources?.length); stats.reads += eps.length
  const start = eps.length ? (Math.floor(Date.now() / 21600000) * 30) % eps.length : 0
  for (const d of eps.slice(start, start + 30)) {
    let changed = false
    const sources = []
    for (const s of d.data().sources) {
      // Ağ hatasında durum değiştirilmez.
      const ok = safeUrl(s.url) ? await alive(s.url).catch(() => null) : false
      if (ok === null) { sources.push(s); continue }
      sources.push({ ...s, status: ok ? 'ok' : 'broken', checkedAt: Date.now() }); changed = true
      if (!ok) {
        stats.brokenLinks++
        await db.doc(`errors/link-${d.ref.path.replaceAll('/', '-')}`).set({ at: Date.now(), page: d.ref.path, message: `Video bağlantısı çalışmıyor: ${s.label}` }); stats.writes++
      }
    }
    if (changed) { await d.ref.update({ sources }); stats.writes++ }
  }
})

// YouTube: yalnızca resmi kanallardaki tam bölümler, Türkiye ve gömme kontrolünden geçerse kaydedilir.
// Mevcut kullanılabilir kaynağı olan bölüme dokunulmaz. Anahtar yoksa adım atlanır.
const YT_CHANNELS = ['@AnimeonTMSOfficialChannel']
const YT_ANIME_PER_RUN = 20
await task('youtube-videolar', async () => {
  const key = process.env.YOUTUBE_API_KEY
  if (!key) { stats.youtube = 'anahtar yok, atlandı'; return }
  stats.youtube = 'çalıştı'
  const lists: Playlist[] = []
  for (const h of YT_CHANNELS) lists.push(...await channelPlaylists(h, key))
  if (!lists.length) throw new Error('YouTube kanal listeleri alınamadı')
  const docs = (await db.collection('anime').get()).docs; stats.reads += docs.length
  // Her gün farklı bir parça işlenir; böylece bütün katalog birkaç günde taranır.
  const offset = (Math.floor(Date.now() / 86400000) * YT_ANIME_PER_RUN) % Math.max(docs.length, 1)
  for (const doc of docs.slice(offset, offset + YT_ANIME_PER_RUN)) {
    const a = doc.data() as Anime
    const eps = (await doc.ref.collection('episodes').get()).docs; stats.reads += eps.length || 1
    const need = eps.map(d => d.data() as Episode).filter(e => !usable(e.sources ?? []).length)
    if (!need.length) continue
    const matched = lists.filter(l => matchesTitle(l.title, [a.title, ...(a.altTitles ?? [])])).slice(0, 4)
    if (!matched.length) continue
    const r = await findEpisodes(matched, key, minLength(a.duration))
    stats.videoRejected += r.rejected.length
    const now = Date.now()
    for (const f of r.found) {
      const e = need.find(x => x.number === f.number)
      if (!e) continue
      const kept = (e.sources ?? []).filter(s => s.status !== 'broken')
      await doc.ref.collection('episodes').doc(String(f.number)).set({ sources: [...kept, toSource(f, a.id, now)] }, { merge: true })
      stats.videos++; stats.writes++
    }
  }
})

await db.collection('runs').add(stats)
console.log(stats)
if (!stats.ok) process.exitCode = 1
