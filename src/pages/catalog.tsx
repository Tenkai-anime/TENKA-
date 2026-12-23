import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Card, Grid, State, useAsync } from '../components/ui.tsx'
import { fetchAnime, GENRES, GENRE_TR } from '../lib/anilist.ts'
import { catalog } from '../data/store.ts'

export function Home() {
  const trending = useAsync(() => fetchAnime({ sort: 'TRENDING_DESC' }), [])
  const popular = useAsync(() => fetchAnime({ sort: 'POPULARITY_DESC' }), [])
  const own = useAsync(() => catalog(), [])
  const slides = (trending.data ?? []).filter(a => a.banner).slice(0, 5)
  const [i, setI] = useState(0)
  useEffect(() => {
    if (slides.length < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const t = setInterval(() => setI(n => n + 1), 7000); return () => clearInterval(t)
  }, [slides.length, i])
  const hero = slides[i % Math.max(slides.length, 1)]
  return <div className="home"><div>
    {hero && <section className="hero" style={{ backgroundImage: `linear-gradient(90deg,#0b0714 15%,transparent 80%),url(${hero.banner})` }}>
      <span className="chip on">Trend</span><h1>{hero.title}</h1><p>{hero.description?.slice(0, 160)}…</p>
      <div className="chips"><Link className="btn" to={`/anime/${hero.id}`}>Detaylar →</Link>
        <button className="chip" aria-label="Önceki" onClick={() => setI(i + slides.length - 1)}>‹</button><button className="chip" aria-label="Sonraki" onClick={() => setI(i + 1)}>›</button></div>
    </section>}
    {!!own.data?.length && <><h2>Yeni Eklenenler</h2><div className="row">{[...own.data].sort((a, b) => (b.addedAt ?? 0) - (a.addedAt ?? 0)).slice(0, 24).map(a => <Card key={a.id} a={a} />)}</div></>}
    <h2>Popüler Animeler</h2><State q={popular}><div className="row">{popular.data?.map(a => <Card key={a.id} a={a} />)}</div></State>
    <h2>Trend Animeler</h2><State q={trending}><div className="row">{trending.data?.map(a => <Card key={a.id} a={a} />)}</div></State>
  </div>
  <aside className="rank"><h3>⚡ Şu Anda Trend</h3>{trending.data?.slice(0, 5).map((a, n) => <Link key={a.id} to={`/anime/${a.id}`}><b>{n + 1}</b><img src={a.cover || undefined} alt="" /><span>{a.title}<small>★ {a.score}</small></span></Link>)}</aside></div>
}

const SEASONS = { WINTER: 'Kış', SPRING: 'İlkbahar', SUMMER: 'Yaz', FALL: 'Sonbahar' }
export function Browse({ fixedSort }: { fixedSort?: string }) {
  const [p, setP] = useSearchParams()
  const q = { search: p.get('q') || undefined, genre: p.get('tur') || undefined, season: p.get('sezon') || undefined, year: Number(p.get('yil')) || undefined, page: Number(p.get('s')) || 1, sort: fixedSort }
  const r = useAsync(() => fetchAnime(q), [p.toString(), fixedSort])
  const set = (k: string, v: string) => { const n = new URLSearchParams(p); v ? n.set(k, v) : n.delete(k); if (k !== 's') n.delete('s'); setP(n) }
  const now = new Date().getFullYear()
  return <><h1>{q.search ? `"${q.search}" sonuçları` : fixedSort ? 'Animeler' : 'Keşfet'}</h1>
    <div className="chips">
      <select aria-label="Tür" value={q.genre ?? ''} onChange={e => set('tur', e.target.value)}><option value="">Tüm türler</option>{GENRES.map(g => <option key={g} value={g}>{GENRE_TR[g]}</option>)}</select>
      <select aria-label="Sezon" value={q.season ?? ''} onChange={e => set('sezon', e.target.value)}><option value="">Tüm sezonlar</option>{Object.entries(SEASONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      <select aria-label="Yıl" value={q.year ?? ''} onChange={e => set('yil', e.target.value)}><option value="">Tüm yıllar</option>{Array.from({ length: 30 }, (_, i) => now + 1 - i).map(y => <option key={y}>{y}</option>)}</select>
    </div>
    <State q={r} empty="Sonuç bulunamadı."><Grid items={r.data ?? []} /></State>
    <div className="chips">{q.page > 1 && <button className="chip" onClick={() => set('s', String(q.page - 1))}>← Önceki</button>}{r.data?.length === 24 && <button className="chip" onClick={() => set('s', String(q.page + 1))}>Sonraki →</button>}</div>
  </>
}
export const Genres = () => <><h1>Türler</h1><div className="genres">{GENRES.map(g => <Link key={g} to={`/kesfet?tur=${g}`}>{GENRE_TR[g]}</Link>)}</div></>
