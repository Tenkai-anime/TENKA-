import { lazy, Suspense, useEffect, useState, type FormEvent } from 'react'
import { Link, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { UserContext } from './components/ui.tsx'
import { watchUser } from './data/store.ts'
import { Home, Browse, Genres } from './pages/catalog.tsx'
import { Detail, Watch } from './pages/anime.tsx'
import { Login, Profile, Library, Announcements, Support } from './pages/account.tsx'
import type { User } from './types.ts'
const Control = lazy(() => import('./pages/Control.tsx'))

const NAV = [['/', 'Ana Sayfa'], ['/kesfet', 'Keşfet'], ['/animeler', 'Animeler'], ['/turler', 'Türler'], ['/listelerim', 'Listelerim'], ['/favorilerim', 'Favorilerim'], ['/gecmis', 'İzleme Geçmişi'], ['/duyurular', 'Duyurular'], ['/destek', 'Destek']]
export default function App() {
  const [user, setUser] = useState<User | null>(null)
  const [open, setOpen] = useState(false)
  const nav = useNavigate(), { pathname } = useLocation()
  useEffect(() => watchUser(setUser), [])
  useEffect(() => { setOpen(false); window.scrollTo(0, 0) }, [pathname])
  const search = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const q = String(new FormData(e.currentTarget).get('q')).trim(); if (q) nav(`/kesfet?q=${encodeURIComponent(q)}`) }
  return <UserContext.Provider value={user}>
    <aside className={open ? 'open' : ''}>
      <Link to="/" className="logo"><b>⛩ TENKA<i>İ</i></b><small>Anime Dünyasının Yeni Nesil Merkezi</small></Link>
      <nav>{NAV.map(([to, label]) => <NavLink key={to} to={to} end>{label}</NavLink>)}{user?.admin && <NavLink to="/control">🔒 TENKAİ CONTROL</NavLink>}</nav>
    </aside>
    <div className="page">
      <header>
        <button className="menu" aria-label="Menü" aria-expanded={open} onClick={() => setOpen(!open)}>☰</button>
        <form onSubmit={search} role="search"><input name="q" placeholder="Anime ara..." aria-label="Anime ara" /></form>
        {user ? <Link to="/profil" className="chip">{user.name}</Link> : <Link to="/giris" className="btn">Giriş</Link>}
      </header>
      <main>
        {user?.blocked && <p className="error">Hesabınız kısıtlandı.</p>}
        <Suspense fallback={<p className="muted">Yükleniyor…</p>}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/kesfet" element={<Browse />} />
            <Route path="/animeler" element={<Browse fixedSort="POPULARITY_DESC" />} />
            <Route path="/turler" element={<Genres />} />
            <Route path="/anime/:id" element={<Detail />} />
            <Route path="/izle/:id/:ep" element={<Watch />} />
            <Route path="/giris" element={<Login />} />
            <Route path="/profil" element={<Profile />} />
            <Route path="/listelerim" element={<Library kind="watchlist" title="Listelerim" />} />
            <Route path="/favorilerim" element={<Library kind="favorites" title="Favorilerim" />} />
            <Route path="/gecmis" element={<Library kind="history" title="İzleme Geçmişi" />} />
            <Route path="/duyurular" element={<Announcements />} />
            <Route path="/destek" element={<Support />} />
            <Route path="/control" element={user?.admin ? <Control /> : <h1>Sayfa bulunamadı</h1>} />
            <Route path="*" element={<h1>Sayfa bulunamadı</h1>} />
          </Routes>
        </Suspense>
        <footer>Anime bilgileri ve görseller: <a href="https://anilist.co" target="_blank" rel="noreferrer">AniList</a></footer>
      </main>
    </div>
  </UserContext.Provider>
}
