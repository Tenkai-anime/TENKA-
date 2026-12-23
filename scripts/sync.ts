// TENKAİ AI: kural tabanlı katalog otomasyonu. Yalnızca veritabanını günceller, koda dokunmaz.
import { initializeApp, cert } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { fetchAnime } from '../src/lib/anilist.ts'
import { airedCount, missingEpisodes, retry, safeUrl, youtubeId } from '../src/lib/logic.ts'

if (!process.env.FIREBASE_SERVICE_ACCOUNT) throw new Error('FIREBASE_SERVICE_ACCOUNT tanımlı değil')
initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) })
const db = getFirestore()
const stats = { at: Date.now(), ok: true, updated: 0, newEpisodes: 0, suggested: 0, brokenLinks: 0, reads: 0, writes: 0 }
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

const catalog = (await db.collection('anime').limit(500).get()).docs; stats.reads += catalog.length
const known = new Set(catalog.map(d => Number(d.id)))
const suggest = async (id: number, title: string, reason: string) => {
  if (known.has(id)) return
  const ref = db.doc(`suggestions/${id}`); stats.reads++
  if ((await ref.get()).exists) return
  await ref.set({ title, reason, at: Date.now() }); stats.writes++; stats.suggested++
}

for (let i = 0; i < catalog.length; i += 50) {
  const group = catalog.slice(i, i + 50)
  await task(`guncelle-${i / 50}`, async () => {
    const fresh = await fetchAnime({ ids: group.map(d => Number(d.id)) }); await pause()
    for (const doc of group) {
      const old = doc.data(), a = fresh.find(x => x.id === Number(doc.id))
      if (!a) continue
      for (const r of a.related ?? []) if (r.relation === 'SEQUEL') await suggest(r.id, r.title, `${old.title} devam sezonu`)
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

await task('yeni-animeler', async () => {
  for (const a of (await fetchAnime({ sort: 'TRENDING_DESC' })).filter(a => a.status === 'RELEASING').slice(0, 10)) await suggest(a.id, a.title, 'Şu an yayında ve trend')
})

await task('video-baglantilari', async () => {
  // Her çalışmada en fazla 30 bölüm, sırayla.
  const eps = (await db.collectionGroup('episodes').get()).docs.filter(d => d.data().sources?.length); stats.reads += eps.length
  const start = eps.length ? (Math.floor(Date.now() / 21600000) * 30) % eps.length : 0
  for (const d of eps.slice(start, start + 30)) for (const s of d.data().sources) {
    if (safeUrl(s.url) && !(await alive(s.url).catch(() => false))) {
      stats.brokenLinks++
      await db.doc(`errors/link-${d.ref.path.replaceAll('/', '-')}`).set({ at: Date.now(), page: d.ref.path, message: `Video bağlantısı çalışmıyor: ${s.label}` }); stats.writes++
    }
  }
})

await db.collection('runs').add(stats)
console.log(stats)
if (!stats.ok) process.exitCode = 1
