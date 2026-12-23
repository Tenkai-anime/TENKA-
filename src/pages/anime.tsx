import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import Community from '../components/Community.tsx'
import Player from '../components/Player.tsx'
import { State, useAsync, useUser } from '../components/ui.tsx'
import { fetchAnime, GENRE_TR } from '../lib/anilist.ts'
import { episodes, getAnime, getEntry, removeEntry, saveEntry } from '../data/store.ts'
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
export function Detail() {
  const id = Number(useParams().id)
  const q = useAsync(() => load(id), [id]), eps = useAsync(() => episodes(id).catch(() => []), [id])
  const a = q.data
  return <State q={q}>{a && <>
    {a.banner && <img className="banner" src={a.banner} alt="" />}
    <div className="detail"><img src={a.cover || undefined} alt={a.title} /><div>
      <h1>{a.title}</h1>
      <p className="muted">★ {a.score || '—'} · {a.year || ''} · {a.episodes || '?'} bölüm{a.nextAiringAt ? ` · ${a.nextEpisode}. bölüm: ${new Date(a.nextAiringAt * 1000).toLocaleString('tr-TR')}` : ''}</p>
      <div className="chips">{a.genres.map(g => <Link key={g} className="chip" to={`/kesfet?tur=${g}`}>{GENRE_TR[g] ?? g}</Link>)}</div>
      <p>{a.description}</p>
      <div className="chips"><Toggle kind="favorites" anime={a} label="Favori" /><Toggle kind="watchlist" anime={a} label="Listem" /></div>
    </div></div>
    {!!a.related?.length && <><h2>Sezonlar ve ilgili yapımlar</h2><div className="chips">{a.related.map(r => <Link key={r.id} className="chip" to={`/anime/${r.id}`}>{REL[r.relation]}: {r.title}</Link>)}</div></>}
    <h2>Bölümler</h2>
    <State q={eps} empty="Bu anime için henüz bölüm eklenmedi."><div className="eps">{eps.data?.map(e => <Link key={e.number} to={`/izle/${id}/${e.number}`}>{e.number}. {e.title || 'Bölüm'}{!e.sources.length && <small>kaynak yok</small>}</Link>)}</div></State>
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
  const d = q.data, ep = d?.eps.find(e => e.number === n), next = d?.eps.find(e => e.number > n)
  const progress = (position: number, duration: number) => { if (user && d) saveEntry(user.uid, 'history', { animeId: id, title: d.anime.title, cover: d.anime.cover, episode: n, position, duration, at: Date.now() }).catch(() => {}) }
  return <State q={q}>{d && (ep ? <>
    <h1><Link to={`/anime/${id}`}>{d.anime.title}</Link> — {n}. Bölüm</h1>
    <Player key={`${id}-${n}`} episode={ep} start={d.start} onProgress={progress} onEnded={() => auto && next && nav(`/izle/${id}/${next.number}`)} />
    <div className="chips"><label><input type="checkbox" checked={auto} onChange={e => setAuto(e.target.checked)} /> Otomatik sonraki bölüm</label>{next && <Link className="btn" to={`/izle/${id}/${next.number}`}>Sonraki bölüm →</Link>}</div>
  </> : <p>Bölüm bulunamadı.</p>)}</State>
}
