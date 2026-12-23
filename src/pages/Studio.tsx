import { useState } from 'react'
import { State, useAsync } from '../components/ui.tsx'
import * as db from '../data/store.ts'
import { fetchAnime, GENRES, GENRE_TR, type Query } from '../lib/anilist.ts'
import { jikanEpisodes, mergeAnime, planEpisodes, status } from '../lib/importer.ts'
import { channelPlaylists, checkVideo, findEpisodes, matchesTitle, minLength, toSource, type Found, type Playlist } from '../lib/youtube.ts'
import { audioName, usable, youtubeId } from '../lib/logic.ts'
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

const CHANNELS = '@ItsAnimeJP, @AnimeonTMSOfficialChannel, @MuseAsia, @AniOneAsia'
type Result = { a: Anime; found: Found[] }
const dub = (f: Found) => !!f.audio && !f.audio.startsWith('ja')

export function VideoFinder() {
  const [key, setKey] = useState(() => { try { return localStorage.getItem('yt') ?? '' } catch { return '' } })
  const [channels, setChannels] = useState(CHANNELS)
  const [lists, setLists] = useState<Playlist[]>([])
  const cat = useAsync(() => db.catalog(true), [])
  const [anime, setAnime] = useState(0), [episode, setEpisode] = useState(0), [list, setList] = useState(''), [link, setLink] = useState('')
  const [results, setResults] = useState<Result[]>([]), [picked, setPicked] = useState<Record<string, boolean>>({}), [preview, setPreview] = useState('')
  const [busy, setBusy] = useState(false), [log, setLog] = useState<string[]>([])
  const note = (t: string) => setLog(l => [t, ...l])
  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn() } catch (e: any) { note(`Hata: ${e.message}`) } finally { setBusy(false) } }
  const eps = useAsync(() => anime ? db.episodes(anime, true) : Promise.resolve([] as Episode[]), [anime])
  const current = cat.data?.find(a => a.id === anime)

  const loadLists = async () => {
    if (lists.length) return lists
    try { localStorage.setItem('yt', key) } catch { /* yalnızca kolaylık */ }
    const all: Playlist[] = []
    for (const h of channels.split(',').map(s => s.trim()).filter(Boolean)) {
      try { const l = await channelPlaylists(h, key); all.push(...l); note(`${h}: ${l.length} oynatma listesi`) } catch (e: any) { note(e.message) }
    }
    if (!all.length) throw new Error('Hiçbir kanaldan liste alınamadı.')
    const unique = [...new Map(all.map(l => [l.id, l])).values()]
    setLists(unique)
    return unique
  }
  const add = (r: Result) => {
    setResults(x => [...x.filter(y => y.a.id !== r.a.id), r])
    // Japonca dışı ses işaretsiz gelir.
    setPicked(p => ({ ...p, ...Object.fromEntries(r.found.map(f => [`${r.a.id}:${f.videoId}`, !dub(f)])) }))
  }
  const search = async (a: Anime, all: Playlist[], only = 0, chosen = '') => {
    const match = chosen ? all.filter(l => l.id === chosen) : all.filter(l => matchesTitle(l.title, [a.title, ...(a.altTitles ?? [])])).slice(0, 4)
    if (!match.length) return 0
    const r = await findEpisodes(match, key, minLength(a.duration))
    const have = await db.episodes(a.id, true)
    const found = r.found.filter(f => (!only || f.number === only) && have.some(e => e.number === f.number && !usable(e.sources).length))
    r.rejected.slice(0, 10).forEach(x => note(`Alınmadı: ${x}`))
    if (found.length) add({ a, found })
    return found.length
  }
  /** Eski kayıtlarda bölüm süresi yoksa AniList'ten alınır. */
  const withDuration = async (items: Anime[]) => {
    const need = items.filter(a => !a.duration).map(a => a.id), extra = new Map<number, Anime>()
    for (let i = 0; i < need.length; i += 50) (await fetchAnime({ ids: need.slice(i, i + 50) })).forEach(a => extra.set(a.id, a))
    return items.map(a => ({ ...a, duration: a.duration || extra.get(a.id)?.duration, altTitles: a.altTitles ?? extra.get(a.id)?.altTitles }))
  }
  const scanOne = () => run(async () => {
    setResults([])
    const [a] = await withDuration([current!])
    const n = await search(a, await loadLists(), episode, list)
    note(n ? `${a.title}: ${n} tam bölüm doğrulandı.` : `${a.title}: uygun video bulunamadı. Listeyi elle seçmeyi deneyin.`)
  })
  const scanAll = () => run(async () => {
    setResults([])
    const all = await loadLists()
    let total = 0
    for (const a of await withDuration(cat.data ?? [])) total += await search(a, all)
    note(`Tarama bitti: ${total} doğrulanmış video bulundu.`)
  })
  const verifyLink = () => run(async () => {
    const id = youtubeId(link)
    if (!id) throw new Error('Geçerli bir YouTube bağlantısı yapıştırın.')
    const [a] = await withDuration([current!])
    const all = await loadLists()
    add({ a, found: [await checkVideo(id, episode, [...new Set(all.map(l => l.channelId))], key, minLength(a.duration))] })
    setLink('')
  })
  /** Kanalda olup katalogda olmayan bir diziyi ekler. */
  const importList = () => run(async () => {
    const l = lists.find(x => x.id === list)!
    const name = l.title.replace(/[\[(【|].*$/, '').replace(/full episodes?|english sub(bed)?/gi, '').trim()
    const match = (await fetchAnime({ search: name, sort: 'SEARCH_MATCH' }))[0]
    if (!match) throw new Error(`AniList'te "${name}" bulunamadı.`)
    if (!confirm(`"${l.title}" listesi → "${match.title}" (${match.year || '?'}). Doğru anime mi? Kataloğa eklenecek.`)) return
    await importOne(match, cat.data?.find(a => a.id === match.id), note)
    cat.reload(); setAnime(match.id)
    note('Anime eklendi. Şimdi "Bu animede ara" ile videoları bulun.')
  })
  const chosen = results.map(r => ({ a: r.a, found: r.found.filter(f => picked[`${r.a.id}:${f.videoId}`]) })).filter(r => r.found.length)
  const total = chosen.reduce((n, r) => n + r.found.length, 0)
  const approve = () => run(async () => {
    for (const r of chosen) {
      const have = await db.episodes(r.a.id, true)
      const next = r.found.flatMap(f => { const e = have.find(x => x.number === f.number); return e ? [{ ...e, sources: [...e.sources.filter(s => s.status !== 'broken'), toSource(f, r.a.id, Date.now())] }] : [] })
      const saved = cat.data!.find(a => a.id === r.a.id)!
      await db.importAnime(saved, next, `Video eklendi: ${r.a.title} (${next.length})`)
      note(`✓ ${r.a.title}: ${next.length} video kaydedildi`)
    }
    setResults([]); setPreview(''); eps.reload()
  })
  return <>
    <p className="muted">Yalnızca yazdığınız resmi kanallar aranır. Fragman, kesit, Türkiye'den açılmayan ve gömülemeyen videolar alınmaz. Onaylamadan hiçbir şey kaydedilmez.</p>
    <div className="stack">
      <label>YouTube Data API anahtarı (yalnızca bu tarayıcıda saklanır)<input type="password" value={key} onChange={e => setKey(e.target.value)} autoComplete="off" /></label>
      <label>Resmi kanallar (virgülle)<input value={channels} onChange={e => { setChannels(e.target.value); setLists([]) }} /></label>
    </div>
    <div className="chips">
      <select aria-label="Anime" value={anime} onChange={e => { setAnime(Number(e.target.value)); setEpisode(0) }}><option value={0}>Anime / sezon seçin</option>{cat.data?.map(a => <option key={a.id} value={a.id}>{a.title}{a.year ? ` (${a.year})` : ''}</option>)}</select>
      <select aria-label="Bölüm" value={episode} onChange={e => setEpisode(Number(e.target.value))}><option value={0}>Tüm bölümler</option>{eps.data?.map(e => <option key={e.number} value={e.number}>{e.number}. bölüm{usable(e.sources).length ? ' ✓' : ''}</option>)}</select>
      <select aria-label="Oynatma listesi" value={list} onChange={e => setList(e.target.value)}><option value="">Listeyi otomatik eşleştir</option>{lists.map(l => <option key={l.id} value={l.id}>{l.channel} — {l.title}</option>)}</select>
    </div>
    <div className="chips">
      <button className="btn" disabled={busy || !key || !anime} onClick={scanOne}>Bu animede ara</button>
      <button className="btn ghost" disabled={busy || !key} onClick={scanAll}>Tüm katalogda ara</button>
      <button className="chip" disabled={busy || !key} onClick={() => run(async () => { await loadLists() })}>Kanal listelerini getir</button>
      {list && <button className="chip" disabled={busy} onClick={importList}>Bu listedeki animeyi kataloğa ekle</button>}
    </div>
    {!!anime && !!episode && <div className="chips"><input aria-label="Video bağlantısı" placeholder="Resmi kanaldan YouTube bağlantısı" value={link} onChange={e => setLink(e.target.value)} /><button className="chip" disabled={busy || !key || !link} onClick={verifyLink}>Doğrula</button></div>}
    {preview && <iframe className="preview" title="Önizleme" src={`https://www.youtube-nocookie.com/embed/${preview}`} allow="autoplay; fullscreen; encrypted-media" allowFullScreen />}
    {!!results.length && <><ul className="rows">{results.map(r => <li key={r.a.id}><b>{r.a.title}</b><div className="full">{r.found.map(f => { const k = `${r.a.id}:${f.videoId}`; return <p key={k}><label><input type="checkbox" checked={!!picked[k]} onChange={() => setPicked({ ...picked, [k]: !picked[k] })} /> {f.number}. bölüm → {f.title} · {f.channel} · {f.minutes} dk · Ses: {audioName(f.audio)}{dub(f) ? ' (dublaj olabilir)' : ''}</label> <button className="chip" onClick={() => setPreview(f.videoId)}>Önizle</button></p> })}</div></li>)}</ul>
      <button className="btn" disabled={busy || !total} onClick={approve}>Onayla ve {total} videoyu kaydet</button></>}
    {busy && <p className="muted">Çalışıyor…</p>}
    <ul className="rows" aria-live="polite">{log.map((l, i) => <li key={i}>{l}</li>)}</ul>
    <Broken />
  </>
}

function Broken() {
  const q = useAsync(async () => (await db.list('errors', 'at', 100)).filter((e: any) => /[Vv]ideo/.test(e.message)), [])
  return <><h3>Başarısız video bağlantıları</h3><State q={q} empty="Bildirilen bozuk video yok."><ul className="rows">{q.data?.map((e: any) => <li key={e.id}>{e.message} · {e.page} · {new Date(e.at).toLocaleDateString('tr-TR')}</li>)}</ul></State></>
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
  const sum = (k: 'count' | 'verified' | 'links') => q.data?.reduce((n, r) => n + r[k], 0) ?? 0
  return <><p className="muted">Açıldığında her anime için bölümler okunur (ücretsiz okuma kotasından düşer). "Oynatma testi" otomatik yapılmaz; videoyu açıp kontrol edin.</p>
    <State q={q} empty="Katalog boş."><p><b>{q.data?.length}</b> anime · <b>{sum('count')}</b> bölüm · <b>{q.data?.filter(r => r.verified).length}</b> videolu anime · <b>{sum('verified')}</b> videolu bölüm · <b>{sum('links')}</b> doğrulanmış/kayıtlı video kaynağı</p>
      {!!missing.length && <button className="btn" disabled={busy} onClick={() => confirm(`${Math.min(missing.length, 20)} animenin eksik bölüm bilgileri tamamlansın mı? Video ve posterlere dokunulmaz.`) && fill()}>Eksikleri tamamla ({Math.min(missing.length, 20)})</button>}
      <ul className="rows" aria-live="polite">{log.map((l, i) => <li key={i}>{l}</li>)}</ul>
      <div className="table"><table><thead><tr><th>Anime</th><th>Bilgi</th><th>Sezon</th><th>Bölümler</th><th>Video</th><th>Oynatma testi</th></tr></thead>
        <tbody>{q.data?.map(r => <tr key={r.a.id}><td>{r.a.title}</td><td>{mark(r.info)}</td><td>{mark(r.season)}</td><td>{mark(r.episodes)} ({r.count}/{r.expected || '?'})</td><td>{r.verified ? `${r.verified} eklendi` : 'Bulunamadı'}</td><td>Yapılmadı</td></tr>)}</tbody></table></div></State></>
}
