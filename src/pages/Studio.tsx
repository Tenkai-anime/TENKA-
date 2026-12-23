import { useState } from 'react'
import { State, useAsync } from '../components/ui.tsx'
import * as db from '../data/store.ts'
import { fetchAnime, GENRES, GENRE_TR, type Query } from '../lib/anilist.ts'
import { jikanEpisodes, mergeAnime, planEpisodes, status } from '../lib/importer.ts'
import { channelPlaylists, findEpisodes, type Found } from '../lib/youtube.ts'
import type { Anime, Episode } from '../types.ts'

const SOURCES: Record<string, string> = { POPULARITY_DESC: 'En popüler', TRENDING_DESC: 'Trend', SCORE_DESC: 'En yüksek puan', START_DATE_DESC: 'En yeni' }

/** Bir animeyi ve bölüm bilgilerini yazar; yeni bölüm sayısını döndürür. */
async function importOne(a: Anime, old: Anime | undefined, note: (t: string) => void) {
  const existing = await db.episodes(a.id, true)
  let info: Awaited<ReturnType<typeof jikanEpisodes>> = []
  try { info = await jikanEpisodes(a.idMal ?? 0) } catch (e: any) { note(`${a.title}: ${e.message}; bölüm adları eksik kalabilir.`) }
  const eps = planEpisodes(a, info, existing)
  await db.importAnime(mergeAnime(a, old, Date.now()), eps, `${old ? 'Tamamlama' : 'Toplu ekleme'}: ${a.title}`)
  const added = eps.filter(e => !existing.some(x => x.number === e.number)).length
  note(`✓ ${a.title}: ${added} yeni, ${eps.length - added} güncellenen bölüm`)
  return added
}

/** Sezon zinciri: önceki ve sonraki sezonlar da listeye katılır. */
async function withSeasons(list: Anime[], max: number) {
  const all = new Map(list.map(a => [a.id, a]))
  for (let round = 0; round < 6 && all.size < max; round++) {
    const ids = [...new Set([...all.values()].flatMap(a => (a.related ?? []).filter(r => r.relation !== 'SIDE_STORY').map(r => r.id)))].filter(id => !all.has(id)).slice(0, Math.min(50, max - all.size))
    if (!ids.length) break
    const more = await fetchAnime({ ids })
    if (!more.length) break
    more.forEach(a => all.set(a.id, a))
  }
  return [...all.values()].filter(a => a.status !== 'NOT_YET_RELEASED')
}

export function BulkAdd() {
  const [sort, setSort] = useState('POPULARITY_DESC'), [genre, setGenre] = useState(''), [amount, setAmount] = useState(20), [seasons, setSeasons] = useState(true), [page, setPage] = useState(1)
  const [preview, setPreview] = useState<{ a: Anime; exists: boolean; pick: boolean }[]>([])
  const [busy, setBusy] = useState(false), [log, setLog] = useState<string[]>([])
  const note = (t: string) => setLog(l => [t, ...l])
  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn() } catch (e: any) { note(`Hata: ${e.message}`) } finally { setBusy(false) } }
  const prepare = () => run(async () => {
    setLog([]); setPreview([])
    const have = new Set((await db.catalog(true)).map(a => a.id))
    const q: Query = { sort, genre: genre || undefined }
    let list: Anime[] = []
    for (let p = page; list.length < amount && p < page + 12; p++) {
      const got = await fetchAnime({ ...q, page: p })
      list.push(...got.filter(a => !have.has(a.id) && a.status !== 'NOT_YET_RELEASED'))
      if (got.length < 24) break
    }
    list = list.slice(0, amount)
    if (seasons) list = await withSeasons(list, amount * 2)
    setPreview(list.map(a => ({ a, exists: have.has(a.id), pick: !have.has(a.id) })))
    if (!list.length) note('Yeni anime bulunamadı. Başlangıç sayfasını artırın.')
  })
  const chosen = preview.filter(p => p.pick)
  const approve = () => run(async () => {
    let anime = 0, episodes = 0, failed = 0
    const saved = new Map((await db.catalog(true)).map(a => [a.id, a]))
    for (const { a } of chosen) {
      try { episodes += await importOne(a, saved.get(a.id), note); anime++ }
      catch (e: any) { failed++; note(`✗ ${a.title}: ${e.message}`) }
    }
    note(`Bitti: ${anime} anime, ${episodes} yeni bölüm eklendi, ${failed} hata. Video eklemek için "Video Bul" sekmesini kullanın.`)
    setPreview([])
  })
  return <>
    <p className="muted">Önce önizleme çıkar, onaylamadan hiçbir şey yazılmaz. AniList toplu kopyalamayı yasakladığı ve ücretsiz kota sınırlı olduğu için parça parça ekleyin.</p>
    <div className="chips">
      <select aria-label="Kaynak" value={sort} onChange={e => setSort(e.target.value)}>{Object.entries(SOURCES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      <select aria-label="Kategori" value={genre} onChange={e => setGenre(e.target.value)}><option value="">Tüm türler</option>{GENRES.map(g => <option key={g} value={g}>{GENRE_TR[g]}</option>)}</select>
      <select aria-label="Adet" value={amount} onChange={e => setAmount(Number(e.target.value))}>{[10, 20, 40].map(n => <option key={n} value={n}>{n} anime</option>)}</select>
      <label>Başlangıç sayfası <input type="number" min={1} max={100} value={page} onChange={e => setPage(Number(e.target.value) || 1)} style={{ width: 80 }} /></label>
      <label><input type="checkbox" checked={seasons} onChange={e => setSeasons(e.target.checked)} /> Diğer sezonları da al</label>
      <button className="btn" disabled={busy} onClick={prepare}>Önizle</button>
    </div>
    {!!preview.length && <><div className="chips"><b>{chosen.length} anime seçili</b> · yaklaşık {chosen.reduce((n, p) => n + Math.min(p.a.episodes || 12, 300), 0)} yazma<button className="btn" disabled={busy || !chosen.length} onClick={approve}>Onayla ve ekle</button></div>
      <div className="pickgrid">{preview.map((p, i) => <label key={p.a.id} className={p.pick ? 'on' : ''}><img src={p.a.cover || undefined} alt="" loading="lazy" /><span><input type="checkbox" checked={p.pick} onChange={() => setPreview(preview.map((x, j) => j === i ? { ...x, pick: !x.pick } : x))} /> {p.a.title}</span><small>{p.a.year || '—'} · {p.a.episodes || '?'} bölüm{p.exists ? ' · zaten var' : ''}</small></label>)}</div></>}
    {busy && <p className="muted">Çalışıyor… Sayfayı kapatmayın.</p>}
    <ul className="rows" aria-live="polite">{log.map((l, i) => <li key={i}>{l}</li>)}</ul>
  </>
}

export function VideoFinder() {
  const [key, setKey] = useState(() => { try { return localStorage.getItem('yt') ?? '' } catch { return '' } })
  const [channels, setChannels] = useState('@MuseAsia, @AniOneAsia')
  const [results, setResults] = useState<{ a: Anime; found: Found[]; eps: Episode[]; pick: boolean }[]>([])
  const [busy, setBusy] = useState(false), [log, setLog] = useState<string[]>([])
  const note = (t: string) => setLog(l => [t, ...l])
  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn() } catch (e: any) { note(`Hata: ${e.message}`) } finally { setBusy(false) } }
  const scan = () => run(async () => {
    setLog([]); setResults([])
    try { localStorage.setItem('yt', key) } catch { /* yalnızca kolaylık */ }
    const lists = []
    for (const h of channels.split(',').map(s => s.trim()).filter(Boolean)) {
      try { const l = await channelPlaylists(h, key); lists.push(...l); note(`${h}: ${l.length} oynatma listesi`) } catch (e: any) { note(e.message) }
    }
    if (!lists.length) return
    let rejected = 0, total = 0
    for (const a of await db.catalog(true)) {
      const r = await findEpisodes([a.title, ...(a.altTitles ?? [])], lists, key); rejected += r.rejected
      if (!r.found.length) continue
      const eps = await db.episodes(a.id, true)
      const fresh = r.found.filter(f => eps.some(e => e.number === f.number && !e.sources.length))
      if (fresh.length) { total += fresh.length; setResults(x => [...x, { a, found: fresh, eps, pick: true }]) }
    }
    note(`Tarama bitti: ${total} doğrulanmış video bulundu. ${rejected} video Türkiye'den açılmadığı veya gömülemediği için alınmadı.`)
  })
  const approve = () => run(async () => {
    let count = 0
    for (const r of results.filter(r => r.pick)) {
      const eps = r.found.map(f => ({ ...r.eps.find(e => e.number === f.number)!, sources: [{ label: f.channel, type: 'youtube' as const, url: `https://www.youtube.com/watch?v=${f.videoId}` }] }))
      await db.importAnime(r.a, eps, `Video eklendi: ${r.a.title} (${eps.length})`); count += eps.length
    }
    note(`${count} video kaynağı eklendi.`); setResults([])
  })
  return <>
    <p className="muted">Yazdığınız resmi kanallardaki oynatma listeleri katalogla eşleştirilir. Yalnızca Türkiye'den açılabilen ve gömülmesine izin verilen videolar önerilir. Eşleşmeyi onaylamadan önce kontrol edin.</p>
    <div className="stack">
      <label>YouTube Data API anahtarı (yalnızca bu tarayıcıda saklanır)<input type="password" value={key} onChange={e => setKey(e.target.value)} autoComplete="off" /></label>
      <label>Resmi kanallar (virgülle)<input value={channels} onChange={e => setChannels(e.target.value)} /></label>
      <button className="btn" disabled={busy || !key} onClick={scan}>Video ara</button>
    </div>
    {!!results.length && <><ul className="rows">{results.map((r, i) => <li key={r.a.id}><label><input type="checkbox" checked={r.pick} onChange={() => setResults(results.map((x, j) => j === i ? { ...x, pick: !x.pick } : x))} /> <b>{r.a.title}</b> · {r.found.length} bölüm</label>
      <details className="full"><summary>Eşleşmeleri gör</summary>{r.found.map(f => <p key={f.videoId}>{f.number}. bölüm → <a href={`https://youtu.be/${f.videoId}`} target="_blank" rel="noreferrer">{f.title}</a> ({f.channel}, {f.minutes} dk)</p>)}</details></li>)}</ul>
      <button className="btn" disabled={busy} onClick={approve}>Seçilenleri onayla ve ekle</button></>}
    {busy && <p className="muted">Çalışıyor…</p>}
    <ul className="rows" aria-live="polite">{log.map((l, i) => <li key={i}>{l}</li>)}</ul>
  </>
}

export function Report() {
  const q = useAsync(async () => {
    const out = []
    for (const a of await db.catalog(true)) out.push({ a, ...status(a, await db.episodes(a.id, true)) })
    return out
  }, [])
  const [busy, setBusy] = useState(false), [log, setLog] = useState<string[]>([])
  const note = (t: string) => setLog(l => [t, ...l])
  const missing = q.data?.filter(r => !r.episodes) ?? []
  const fill = async () => {
    setBusy(true)
    try {
      const batch = missing.slice(0, 20)
      const fresh = await fetchAnime({ ids: batch.map(r => r.a.id) })
      for (const { a } of batch) {
        const f = fresh.find(x => x.id === a.id)
        if (f) try { await importOne(f, a, note) } catch (e: any) { note(`✗ ${a.title}: ${e.message}`) }
      }
      q.reload()
    } catch (e: any) { note(`Hata: ${e.message}`) } finally { setBusy(false) }
  }
  const mark = (ok: boolean) => ok ? 'Tam' : 'Eksik'
  const sum = (k: 'count' | 'verified' | 'official') => q.data?.reduce((n, r) => n + r[k], 0) ?? 0
  return <><p className="muted">Açıldığında her anime için bölümler okunur (ücretsiz okuma kotasından düşer). "Oynatma testi" otomatik yapılmaz; videoyu açıp kontrol edin.</p>
    <State q={q} empty="Katalog boş."><p><b>{q.data?.length}</b> anime · <b>{sum('count')}</b> bölüm · <b>{sum('verified')}</b> videolu bölüm · <b>{sum('official')}</b> resmi platform bağlantısı</p>
      {!!missing.length && <button className="btn" disabled={busy} onClick={() => confirm(`${Math.min(missing.length, 20)} animenin eksik bölüm bilgileri tamamlansın mı? Video ve posterlere dokunulmaz.`) && fill()}>Eksikleri tamamla ({Math.min(missing.length, 20)})</button>}
      <ul className="rows" aria-live="polite">{log.map((l, i) => <li key={i}>{l}</li>)}</ul>
      <div className="table"><table><thead><tr><th>Anime</th><th>Bilgi</th><th>Sezon</th><th>Bölümler</th><th>Video</th><th>Oynatma testi</th></tr></thead>
        <tbody>{q.data?.map(r => <tr key={r.a.id}><td>{r.a.title}</td><td>{mark(r.info)}</td><td>{mark(r.season)}</td><td>{mark(r.episodes)} ({r.count}/{r.expected || '?'})</td><td>{r.verified ? `${r.verified} eklendi` : 'Bulunamadı'}</td><td>Yapılmadı</td></tr>)}</tbody></table></div></State></>
}
