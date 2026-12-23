import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import Community from '../components/Community.tsx'
import Player from '../components/Player.tsx'
import { Empty, State, useAsync, useUser } from '../components/ui.tsx'
import { fetchAnime, GENRE_TR } from '../lib/anilist.ts'
import { collections, saveCollection, episodes, getAnime, getEntry, removeEntry, saveEntry } from '../data/store.ts'
import type { Anime, Kind } from '../types.ts'

/** TENKAİ kataloğundaki düzenlenmiş kayıt, AniList bilgisinden önceliklidir. */
async function load(id: number): Promise<Anime> {
  const own = await getAnime(id).catch(() => undefined)
  if (own) return own
  const [a] = await fetchAnime({ ids: [id] })
  if (!a) throw new Error('Anime bulunamadı.')
  return a
}
function Toggle({ kind, anime, label }: { kind: Kind; anime: Anime; label: string }) {
  const user = useUser(), nav = useNavigate()
  const q = useAsync(async () => user ? !!(await getEntry(user.uid, kind, anime.id)) : false, [user?.uid, anime.id])
  const [error, setError] = useState('')
  const click = async () => {
    if (!user) return nav('/giris')
    try {
      if (q.data) await removeEntry(user.uid, kind, anime.id)
      else await saveEntry(user.uid, kind, { animeId: anime.id, title: anime.title, cover: anime.cover, at: Date.now() })
      q.reload()
    } catch { setError('Kaydedilemedi.') }
  }
  return <><button className={q.data ? 'chip on' : 'chip'} onClick={click}>{q.data ? '✓ ' : '+ '}{label}</button>{error && <span className="error">{error}</span>}</>
}
const REL: Record<string, string> = { PREQUEL: 'Önceki sezon', SEQUEL: 'Sonraki sezon', SIDE_STORY: 'Yan hikâye' }
const STATUS: Record<string, string> = { FINISHED: 'Tamamlandı', RELEASING: 'Yayında', NOT_YET_RELEASED: 'Yakında', CANCELLED: 'İptal', HIATUS: 'Ara verildi' }
function AddToList({ anime }: { anime: Anime }) {
  const user = useUser()
  const q = useAsync(async () => user ? collections(user.uid) : [], [user?.uid])
  const [msg, setMsg] = useState('')
  if (!user || !q.data?.length) return null
  const add = async (id: string) => {
    const c = q.data!.find(x => x.id === id); if (!c) return
    if (c.items.some(i => i.id === anime.id)) return setMsg('Zaten bu listede.')
    try { await saveCollection(user.uid, { ...c, items: [...c.items, { id: anime.id, title: anime.title, cover: anime.cover }] }); setMsg(`${c.name} listesine eklendi.`); q.reload() } catch { setMsg('Eklenemedi.') }
  }
  return <><select aria-label="Koleksiyona ekle" value="" onChange={e => add(e.target.value)}><option value="">+ Koleksiyona ekle</option>{q.data.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>{msg && <span className="muted">{msg}</span>}</>
}
export function Detail() {
  const id = Number(useParams().id)
  const q = useAsync(() => load(id), [id]), eps = useAsync(() => episodes(id).catch(() => []), [id])
  const [find, setFind] = useState('')
  const a = q.data, shown = (eps.data ?? []).filter(e => !find || `${e.number} ${e.title}`.toLowerCase().includes(find.toLowerCase()))
  const first = eps.data?.find(e => e.sources.length)
  return <State q={q}>{a && <>
    <section className="cinema" style={{ backgroundImage: a.banner ? `linear-gradient(0deg,#07040f 2%,#07040f99 40%,#07040f22),url(${a.banner})` : undefined }}>
      <img src={a.cover || undefined} alt={a.title} />
      <div><h1>{a.title}</h1>
        <div className="meta">{!!a.score && <span>★ {a.score.toFixed(1)}</span>}{!!a.year && <span>{a.year}</span>}<span>{a.episodes || '?'} bölüm</span>{a.status && <span>{STATUS[a.status] ?? a.status}</span>}</div>
        <div className="chips">{a.genres.map(g => <Link key={g} className="chip" to={`/kesfet?tur=${g}`}>{GENRE_TR[g] ?? g}</Link>)}</div>
        <div className="chips">{first && <Link className="btn" to={`/izle/${id}/${first.number}`}>▶ İzlemeye başla</Link>}<Toggle kind="favorites" anime={a} label="Favori" /><Toggle kind="watchlist" anime={a} label="Listem" /><AddToList anime={a} /></div>
      </div>
    </section>
    <div className="split">
      <div>
        <section className="panel"><h2>Hikâye</h2><p>{a.description || 'Açıklama henüz yok.'}</p></section>
        <section className="panel"><div className="head"><h2>Bölümler</h2>{(eps.data?.length ?? 0) > 12 && <input value={find} onChange={e => setFind(e.target.value)} placeholder="Bölüm ara" aria-label="Bölüm ara" />}</div>
          <State q={eps} empty="Bu anime için henüz bölüm eklenmedi."><div className="eps tall">{shown.map(e => {
            const body = <>{e.thumbnail ? <img src={e.thumbnail} alt="" loading="lazy" /> : <b>{e.number}</b>}<span>{e.number}. {e.title || 'Bölüm'}<small>{e.airDate && `${new Date(e.airDate).toLocaleDateString('tr-TR')} · `}{e.sources.length ? '▶ İzlenebilir' : e.watchUrl ? `${e.watchSite || 'Resmi site'} üzerinde ↗` : 'Video yok'}</small></span></>
            return e.sources.length ? <Link key={e.number} to={`/izle/${id}/${e.number}`}>{body}</Link>
              : e.watchUrl ? <a key={e.number} href={e.watchUrl} target="_blank" rel="noreferrer">{body}</a>
              : <div key={e.number} className="off">{body}</div>
          })}</div></State></section>
      </div>
      <aside>
        <section className="panel"><h3>Bilgiler</h3><dl><dt>Durum</dt><dd>{STATUS[a.status ?? ''] ?? '—'}</dd><dt>Yıl</dt><dd>{a.year || '—'}</dd><dt>Bölüm</dt><dd>{a.episodes || '?'}</dd>{!!a.nextAiringAt && <><dt>Sıradaki</dt><dd>{a.nextEpisode}. bölüm · {new Date(a.nextAiringAt * 1000).toLocaleDateString('tr-TR')}</dd></>}</dl></section>
        {!!a.related?.length && <section className="panel"><h3>Sezonlar ve ilgili yapımlar</h3>{a.related.map(r => <Link key={r.id} className="news" to={`/anime/${r.id}`}>{r.title}<small>{REL[r.relation]}</small></Link>)}</section>}
      </aside>
    </div>
    <Community animeId={id} />
  </>}</State>
}
export function Watch() {
  const p = useParams(), id = Number(p.id), n = Number(p.ep)
  const user = useUser(), nav = useNavigate()
  const q = useAsync(async () => {
    const [anime, eps, saved] = await Promise.all([load(id), episodes(id), user ? getEntry(user.uid, 'history', id) : undefined])
    return { anime, eps, start: saved?.episode === n ? saved.position ?? 0 : 0 }
  }, [id, n, user?.uid])
  const [auto, setAuto] = useState(true)
  const d = q.data, ep = d?.eps.find(e => e.number === n), next = d?.eps.find(e => e.number > n && e.sources.length)
  const progress = (position: number, duration: number) => { if (user && d) saveEntry(user.uid, 'history', { animeId: id, title: d.anime.title, cover: d.anime.cover, episode: n, position, duration, at: Date.now() }).catch(() => {}) }
  const prev = d?.eps.filter(e => e.number < n && e.sources.length).at(-1)
  return <State q={q}>{d && (ep ? <div className="watch">
    <div>
      <Player key={`${id}-${n}`} episode={ep} start={d.start} onProgress={progress} onEnded={() => auto && next && nav(`/izle/${id}/${next.number}`)} />
      <div className="nowbar"><div><h1>{n}. Bölüm{ep.title && ` · ${ep.title}`}</h1><Link to={`/anime/${id}`}>← {d.anime.title}</Link></div>
        <div className="chips"><label className="switch"><input type="checkbox" checked={auto} onChange={e => setAuto(e.target.checked)} /> Otomatik geçiş</label>{prev && <Link className="btn ghost" to={`/izle/${id}/${prev.number}`}>← Önceki</Link>}{next && <Link className="btn" to={`/izle/${id}/${next.number}`}>Sonraki →</Link>}</div></div>
    </div>
    <aside className="panel playlist"><h3>Bölümler</h3><div>{d.eps.filter(e => e.sources.length || e.number === n).map(e => <Link key={e.number} className={e.number === n ? 'on' : ''} aria-current={e.number === n} to={`/izle/${id}/${e.number}`}><b>{e.number}</b>{e.title || 'Bölüm'}</Link>)}</div></aside>
  </div> : <Empty title="Bölüm bulunamadı." to={`/anime/${id}`} action="Anime sayfasına dön" />)}</State>
}
