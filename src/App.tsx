import { lazy, Suspense, useEffect, useState, type FormEvent } from 'react'
import { Link, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import Icon from './components/Icon.tsx'
import { UserContext } from './components/ui.tsx'
import { watchUser } from './data/store.ts'
import { Home, Browse, Genres } from './pages/catalog.tsx'
import { Detail, Watch } from './pages/anime.tsx'
import { Login, Profile, Lists, Favorites, History, Announcements, Support } from './pages/account.tsx'
import type { User } from './types.ts'
const Control = lazy(() => import('./pages/Control.tsx'))

const NAV = [['/', 'Ana Sayfa', 'home'], ['/kesfet', 'Keşfet', 'compass'], ['/animeler', 'Animeler', 'play'], ['/turler', 'Türler', 'grid'], ['/listelerim', 'Listelerim', 'list'], ['/favorilerim', 'Favorilerim', 'heart'], ['/gecmis', 'İzleme Geçmişi', 'clock'], ['/duyurular', 'Duyurular', 'bell'], ['/destek', 'Destek', 'help']]
export default function App() {
  const [session, setUser] = useState<User | null | undefined>(undefined)
  const user = session ?? null
  const [open, setOpen] = useState(false)
  const nav = useNavigate(), { pathname } = useLocation()
  useEffect(() => watchUser(setUser), [])
  useEffect(() => { setOpen(false); window.scrollTo(0, 0) }, [pathname])
  const search = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const q = String(new FormData(e.currentTarget).get('q')).trim(); if (q) nav(`/kesfet?q=${encodeURIComponent(q)}`) }
  return <UserContext.Provider value={user}>
    <aside className={open ? 'side open' : 'side'}>
      <Link to="/" className="logo"><b>⛩ TENKA<i>İ</i></b><small>Anime Dünyasının Yeni Nesil Merkezi</small></Link>
      <nav>{NAV.map(([to, label, icon]) => <NavLink key={to} to={to} end><Icon name={icon} />{label}</NavLink>)}
        {!user?.admin && user?.mod && <NavLink to="/control"><Icon name="spark" />Moderasyon</NavLink>}</nav>
      {user?.admin && <Link to="/control" className="studio"><b>TENKAİ <i>AI</i></b><small>İçerik Stüdyosu · Sadece Owner</small><span className="btn">Aç →</span></Link>}
    </aside>
    {open && <button className="shade" aria-label="Menüyü kapat" onClick={() => setOpen(false)} />}
    <div className="page">
      <header>
        <button className="menu" aria-label="Menü" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="menu" /></button>
        <form onSubmit={search} role="search"><Icon name="search" /><input name="q" placeholder="Anime ara..." aria-label="Anime ara" /></form>
        <Link to="/duyurular" className="round" aria-label="Duyurular"><Icon name="bell" /></Link>
        {user ? <Link to="/profil" className="me"><em>{user.name[0]?.toUpperCase()}</em><span>{user.name}<small>{user.admin ? 'Owner' : user.mod ? 'Moderatör' : 'Üye'}</small></span></Link> : <Link to="/giris" className="btn">Giriş</Link>}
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
            <Route path="/listelerim" element={<Lists />} />
            <Route path="/favorilerim" element={<Favorites />} />
            <Route path="/gecmis" element={<History />} />
            <Route path="/duyurular" element={<Announcements />} />
            <Route path="/destek" element={<Support />} />
            <Route path="/control" element={session === undefined ? <p className="muted">Yükleniyor…</p> : user?.admin || user?.mod ? <Control /> : <h1>Sayfa bulunamadı</h1>} />
            <Route path="*" element={<h1>Sayfa bulunamadı</h1>} />
          </Routes>
        </Suspense>
        <footer>Anime bilgileri ve görseller: <a href="https://anilist.co" target="_blank" rel="noreferrer">AniList</a></footer>
      </main>
    </div>
  </UserContext.Provider>
}
