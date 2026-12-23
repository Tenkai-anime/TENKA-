import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Card, Grid, Hero, Progress, State, useAsync, useUser } from '../components/ui.tsx'
import { fetchAnime, GENRES, GENRE_TR } from '../lib/anilist.ts'
import GenreCards from '../components/GenreCards.tsx'
import { catalog, library, list, removeEntry, saveEntry } from '../data/store.ts'

const Head = ({ title, to }: { title: string; to: string }) => <div className="head"><h2>{title}</h2><Link to={to}>Tümünü Gör →</Link></div>
export function Home() {
  const user = useUser()
  const trending = useAsync(() => fetchAnime({ sort: 'TRENDING_DESC' }), [])
  const popular = useAsync(() => fetchAnime({ sort: 'POPULARITY_DESC' }), [])
  const own = useAsync(() => catalog(), [])
  const mine = useAsync(async () => user ? Promise.all([library(user.uid, 'history'), library(user.uid, 'favorites'), library(user.uid, 'watchlist')]) : null, [user?.uid])
  const news = useAsync(() => list('announcements', 'at', 3), [])
  const slides = (trending.data ?? []).filter(a => a.banner).slice(0, 5)
  const [i, setI] = useState(0)
  useEffect(() => {
    if (slides.length < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const t = setInterval(() => setI(n => n + 1), 7000); return () => clearInterval(t)
  }, [slides.length, i])
  const at = i % Math.max(slides.length, 1), hero = slides[at]
  const [history = [], favorites = [], watchlist = []] = mine.data ?? []
  const last = history[0]
  return <div className="home"><div>
    {hero ? <section className="hero" key={hero.id} style={{ backgroundImage: `linear-gradient(90deg,#0a0614 12%,#0a061499 45%,transparent 80%),url(${hero.banner})` }}>
      <span className="tag">★ Öne Çıkan Anime</span><h1>{hero.title}</h1><p>{(hero.description?.length ?? 0) > 150 ? `${hero.description!.slice(0, 150)}…` : hero.description}</p>
      <div className="meta">{!!hero.score && <span>★ {hero.score.toFixed(1)}</span>}{!!hero.year && <span>{hero.year}</span>}{!!hero.episodes && <span>{hero.episodes} bölüm</span>}</div>
      <div className="chips"><Link className="btn" to={`/anime/${hero.id}`}>▶ İncele</Link><Link className="btn ghost" to="/kesfet">Keşfet →</Link></div>
      <div className="pager">{at + 1} / {slides.length}<button className="round" aria-label="Önceki" onClick={() => setI(at + slides.length - 1)}>‹</button><button className="round" aria-label="Sonraki" onClick={() => setI(at + 1)}>›</button></div>
    </section> : <div className="hero" />}
    {!!own.data?.length && <section className="shelf"><Head title="Yeni Eklenenler" to="/animeler" /><div className="row">{[...own.data].sort((a, b) => (b.addedAt ?? 0) - (a.addedAt ?? 0)).slice(0, 24).map(a => <Card key={a.id} a={a} />)}</div></section>}
    <section className="shelf"><Head title="Kategoriler" to="/turler" /><GenreCards limit={8} /></section>
    <section className="shelf"><Head title="Trendler" to="/kesfet" /><State q={trending}><div className="row ranked">{trending.data?.slice(0, 10).map(a => { const fav = favorites.some(f => f.animeId === a.id); return <div className="slot" key={a.id}><Card a={a} />
      {user && <button className={fav ? 'heart on' : 'heart'} aria-label={fav ? 'Favorilerden çıkar' : 'Favorilere ekle'} aria-pressed={fav} onClick={() => (fav ? removeEntry(user.uid, 'favorites', a.id) : saveEntry(user.uid, 'favorites', { animeId: a.id, title: a.title, cover: a.cover, at: Date.now() })).then(mine.reload)}>♥</button>}</div> })}</div></State></section>
    <section className="shelf"><Head title="Popüler Animeler" to="/animeler" /><State q={popular}><div className="row">{popular.data?.map(a => <Card key={a.id} a={a} />)}</div></State></section>
    <section className="cta"><div><b>TENKA<i>İ</i></b><span>Hayal Et. Keşfet. İzle.</span></div><Link className="btn" to="/kesfet">Hemen Keşfet →</Link></section>
  </div>
  <aside className="rail">
    <section className="panel">{user ? <>
      <div className="who"><em>{user.name[0]?.toUpperCase()}</em><b>{user.name}<small>{user.admin ? '♛ Owner' : user.mod ? 'Moderatör' : 'Üye'}</small></b></div>
      <div className="nums"><span><b>{favorites.length}</b>Favori</span><span><b>{watchlist.length}</b>Listem</span><span><b>{history.length}</b>İzlenen</span></div>
      <Link className="btn ghost wide" to="/profil">Profilimi Düzenle</Link></> : <><h3>TENKAİ'ye katıl</h3><p className="muted">Favorilerini ve kaldığın yeri kaydet.</p><Link className="btn wide" to="/giris">Giriş / Üye ol</Link></>}</section>
    {last && <section className="panel"><h3>Devam Eden İzlemen</h3><div className="resume"><img src={last.cover || undefined} alt="" /><span>{last.title}<small>{last.episode}. bölüm</small></span></div><Progress e={last} /><Link className="btn wide" to={`/izle/${last.animeId}/${last.episode}`}>▶ Devam Et</Link></section>}
    {!!news.data?.length && <section className="panel"><h3>Duyurular</h3>{news.data.map(n => <Link key={n.id} to="/duyurular" className="news">{n.title}<small>{new Date(n.at).toLocaleDateString('tr-TR')}</small></Link>)}</section>}
    <section className="panel"><h3>Destek Merkezi</h3><p className="muted">Soruların mı var? Buradayız.</p><Link className="btn ghost wide" to="/destek">Destek Al →</Link></section>
  </aside></div>
}

const SEASONS = { WINTER: 'Kış', SPRING: 'İlkbahar', SUMMER: 'Yaz', FALL: 'Sonbahar' }
const SORTS = { TRENDING_DESC: 'Trend', POPULARITY_DESC: 'Popüler', SCORE_DESC: 'En yüksek puan', START_DATE_DESC: 'En yeni' }
export function Browse({ fixedSort }: { fixedSort?: string }) {
  const [p, setP] = useSearchParams()
  const q = { search: p.get('q') || undefined, genre: p.get('tur') || undefined, season: p.get('sezon') || undefined, year: Number(p.get('yil')) || undefined, page: Number(p.get('s')) || 1, sort: p.get('sira') || fixedSort }
  const r = useAsync(() => fetchAnime(q), [p.toString(), fixedSort])
  const set = (k: string, v: string) => { const n = new URLSearchParams(p); v ? n.set(k, v) : n.delete(k); if (k !== 's') n.delete('s'); setP(n) }
  const now = new Date().getFullYear()
  const spot = !fixedSort && !p.toString() ? r.data?.find(a => a.banner) : undefined
  const filters = <>
    <select aria-label="Sezon" value={q.season ?? ''} onChange={e => set('sezon', e.target.value)}><option value="">Tüm sezonlar</option>{Object.entries(SEASONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
    <select aria-label="Yıl" value={q.year ?? ''} onChange={e => set('yil', e.target.value)}><option value="">Tüm yıllar</option>{Array.from({ length: 30 }, (_, i) => now + 1 - i).map(y => <option key={y}>{y}</option>)}</select>
    {p.toString() && <button className="chip" onClick={() => setP({})}>✕ Temizle</button>}
  </>
  return <>
    {fixedSort
      ? <Hero title="Animeler" text="Tüm yapımları popülerliğe, puana veya yeniliğe göre sırala." />
      : <Hero title={q.search ? `"${q.search}" sonuçları` : 'Keşfet'} text="Sıradaki favorini bul." image={spot?.banner}>
          <form className="bigsearch" onSubmit={e => { e.preventDefault(); set('q', String(new FormData(e.currentTarget).get('q')).trim()) }}><input key={q.search} name="q" defaultValue={q.search} placeholder="Anime adı yaz…" aria-label="Keşfette ara" /><button className="btn">Ara</button></form>
          {spot && <Link className="chip" to={`/anime/${spot.id}`}>Vitrinde: {spot.title} →</Link>}
        </Hero>}
    {fixedSort
      ? <div className="chips segment">{Object.entries(SORTS).map(([k, v]) => <button key={k} className={(q.sort ?? '') === k ? 'chip on' : 'chip'} onClick={() => set('sira', k)}>{v}</button>)}{filters}</div>
      : <div className="filterbar"><div className="scroller">{['', ...GENRES].map(g => <button key={g} className={(q.genre ?? '') === g ? 'chip on' : 'chip'} onClick={() => set('tur', g)}>{g ? GENRE_TR[g] : 'Tümü'}</button>)}</div>
          <div className="chips"><select aria-label="Sıralama" value={q.sort ?? 'TRENDING_DESC'} onChange={e => set('sira', e.target.value)}>{Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>{filters}</div></div>}
    <State q={r} empty="Sonuç bulunamadı."><Grid items={r.data ?? []} /></State>
    <div className="chips">{q.page > 1 && <button className="chip" onClick={() => set('s', String(q.page - 1))}>← Önceki</button>}{r.data?.length === 24 && <button className="chip" onClick={() => set('s', String(q.page + 1))}>Sonraki →</button>}</div>
  </>
}
export const Genres = () => <><Hero title="Türler" text="Ruh haline göre bir kategori seç." /><GenreCards /></>
