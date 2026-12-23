import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Card, Empty, Hero, Progress, SignIn, State, useAsync, useUser } from '../components/ui.tsx'
import * as db from '../data/store.ts'
import { showcase } from '../lib/media.ts'
import type { Collection, Entry, User } from '../types.ts'

const ERRORS: Record<string, string> = { 'auth/invalid-credential': 'E-posta veya şifre hatalı.', 'auth/email-already-in-use': 'Bu e-posta zaten kayıtlı.', 'auth/weak-password': 'Şifre en az 6 karakter olmalı.', 'auth/too-many-requests': 'Çok fazla deneme. Biraz bekleyin.' }
const form = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string> }

const strength = (p: string) => [p.length >= 6, p.length >= 10, /\d/.test(p) && /\p{L}/u.test(p), /[^\p{L}\d]/u.test(p)].filter(Boolean).length
const TITLES = { login: ['Tekrar hoş geldin', 'Kaldığın yerden devam et.'], register: ['Aramıza katıl', 'Favorilerini, listelerini ve izleme geçmişini sakla.'], reset: ['Şifreni sıfırla', 'E-postana bir bağlantı gönderelim.'] }
export function Login() {
  const user = useUser()
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login')
  const [msg, setMsg] = useState(''), [busy, setBusy] = useState(false), [show, setShow] = useState(false), [pass, setPass] = useState('')
  const nav = useNavigate(), art = useAsync(showcase, [])
  const change = (m: typeof mode) => { setMode(m); setMsg(''); setPass('') }
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    const f = form(e); setMsg('')
    if (mode === 'register' && f.pass !== f.again) return setMsg('Şifreler aynı değil.')
    setBusy(true)
    try {
      if (mode === 'reset') { await db.resetPassword(f.email); setMsg('Sıfırlama bağlantısı gönderildi. Gelen kutunu kontrol et.') }
      else { mode === 'login' ? await db.login(f.email, f.pass) : await db.register(f.name.trim(), f.email, f.pass); nav('/') }
    } catch (x: any) { setMsg(ERRORS[x.code] ?? x.message) } finally { setBusy(false) }
  }
  const password = (name: string, label: string, onChange?: (v: string) => void) => <label>{label}
    <span className="field"><input name={name} type={show ? 'text' : 'password'} required minLength={6} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} onChange={e => onChange?.(e.target.value)} />
      <button type="button" aria-pressed={show} onClick={() => setShow(!show)}>{show ? 'Gizle' : 'Göster'}</button></span></label>
  return <div className="auth">
    <div className="wall" aria-hidden="true">{art.data?.slice(0, 12).map(a => <img key={a.id} src={a.cover} alt="" />)}<div><b>TENKAİ</b>Anime Dünyasının Yeni Nesil Merkezi
      <ul><li>✓ Favoriler ve koleksiyonlar</li><li>✓ Kaldığın yerden devam</li><li>✓ Puan ver, yorum yap</li></ul></div></div>
    {user ? <div className="signed"><em>{user.name[0]?.toUpperCase()}</em><h1>{user.name}</h1><p className="muted">{user.admin ? '♛ Owner' : user.mod ? 'Moderatör' : 'Üye'} olarak giriş yaptın.</p><Link className="btn" to="/">Ana sayfaya git</Link><Link className="btn ghost" to="/profil">Profilim</Link><button className="chip" onClick={() => db.logout()}>Çıkış yap</button></div>
    : <form key={mode} onSubmit={submit}>
      {mode !== 'reset' && <div className="seg">{(['login', 'register'] as const).map(m => <button type="button" key={m} className={mode === m ? 'on' : ''} aria-pressed={mode === m} onClick={() => change(m)}>{m === 'login' ? 'Giriş Yap' : 'Kayıt Ol'}</button>)}</div>}
      <h1>{TITLES[mode][0]}</h1><p className="muted">{TITLES[mode][1]}</p>
      {mode === 'register' && <label>Kullanıcı adı<input name="name" required maxLength={40} autoComplete="username" /></label>}
      <label>E-posta<input name="email" type="email" required autoComplete="email" placeholder="ornek@eposta.com" /></label>
      {mode !== 'reset' && password('pass', 'Şifre', setPass)}
      {mode === 'register' && <><div className="meter" data-level={strength(pass)} role="img" aria-label={`Şifre gücü ${strength(pass)} / 4`}><i /><i /><i /><i /></div>{password('again', 'Şifre (tekrar)')}</>}
      <button className="btn" disabled={busy}>{busy ? 'Bekle…' : { login: 'Giriş yap', register: 'Hesap oluştur', reset: 'Bağlantı gönder' }[mode]}</button>
      {msg && <p className="notice" role="alert">{msg}</p>}
      <button type="button" className="link" onClick={() => change(mode === 'reset' ? 'login' : 'reset')}>{mode === 'reset' ? '← Girişe dön' : 'Şifremi unuttum'}</button>
    </form>}
  </div>
}

export function Profile() {
  const user = useUser()
  return user ? <ProfileView key={user.uid} user={user} /> : <SignIn title="Profil" />
}
function ProfileView({ user }: { user: User }) {
  const nav = useNavigate()
  const [tab, setTab] = useState('Genel'), [msg, setMsg] = useState('')
  const q = useAsync(async () => {
    const [profile, history, favorites, watchlist, lists] = await Promise.all([db.getProfile(user.uid), db.library(user.uid, 'history'), db.library(user.uid, 'favorites'), db.library(user.uid, 'watchlist'), db.collections(user.uid)])
    return { profile, history, favorites, watchlist, lists }
  }, [user.uid])
  const art = useAsync(showcase, [])
  const act = async (fn: () => Promise<unknown>, ok: string) => { setMsg(''); try { await fn(); setMsg(ok); q.reload() } catch { setMsg('İşlem yapılamadı.') } }
  const d = q.data
  if (!d) return <State q={q}>{null}</State>
  const p = d.profile, name = p.name ?? user.name
  const banner = p.banner || art.data?.find(a => a.banner)?.banner
  return <>
    <section className="cover" style={{ backgroundImage: banner ? `linear-gradient(0deg,#0e0820 5%,transparent 70%),url(${banner})` : undefined }} />
    <section className="idcard">{p.avatar ? <img className="avatar" src={p.avatar} alt="" /> : <em className="avatar">{name[0]?.toUpperCase()}</em>}
      <div><h1>{name}</h1><span className="tag">{user.admin ? '♛ Owner' : user.mod ? 'Moderatör' : 'Üye'}</span><p className="muted">{p.bio || 'Henüz bir biyografi yok.'}</p></div></section>
    <div className="stats four">{[['Favori', d.favorites.length, '/favorilerim'], ['İzleme listesi', d.watchlist.length, '/listelerim'], ['İzlenen', d.history.length, '/gecmis'], ['Koleksiyon', d.lists.length, '/listelerim']].map(([l, n, to]) => <Link key={l} to={String(to)}><b>{n}</b>{l}</Link>)}</div>
    <div className="chips tabs">{['Genel', 'Profili düzenle', 'Hesap ayarları'].map(t => <button key={t} className={t === tab ? 'chip on' : 'chip'} onClick={() => { setTab(t); setMsg('') }}>{t}</button>)}</div>
    {msg && <p role="status">{msg}</p>}
    {tab === 'Genel' && <section className="panel"><h2>Son izlediklerin</h2>{d.history.length ? <div className="row">{d.history.slice(0, 10).map(e => <div key={e.animeId}><Card a={{ id: e.animeId, title: e.title, cover: e.cover }} /><Progress e={e} /></div>)}</div> : <Empty title="Henüz bir şey izlemedin." />}</section>}
    {tab === 'Profili düzenle' && <form className="panel stack" onSubmit={e => { const f = form(e); act(() => db.saveProfile({ name: f.name, bio: f.bio }), 'Profil kaydedildi.') }}>
      <label>Kullanıcı adı<input name="name" defaultValue={name} required maxLength={40} /></label>
      <label>Biyografi<textarea name="bio" defaultValue={p.bio} maxLength={200} rows={3} /></label>
      <button className="btn">Kaydet</button>
      <h3>Avatar seç</h3><div className="picker">{art.data?.slice(0, 18).map(a => <button type="button" key={a.id} aria-label={a.title} className={p.avatar === a.cover ? 'on' : ''} onClick={() => act(() => db.saveProfile({ avatar: a.cover }), 'Avatar değişti.')}><img src={a.cover} alt="" loading="lazy" /></button>)}</div>
      <h3>Kapak görseli seç</h3><div className="picker wide">{art.data?.filter(a => a.banner).slice(0, 8).map(a => <button type="button" key={a.id} aria-label={a.title} className={p.banner === a.banner ? 'on' : ''} onClick={() => act(() => db.saveProfile({ banner: a.banner }), 'Kapak değişti.')}><img src={a.banner} alt="" loading="lazy" /></button>)}</div>
    </form>}
    {tab === 'Hesap ayarları' && <section className="panel stack">
      <dl><dt>E-posta</dt><dd>{user.email}</dd><dt>E-posta doğrulama</dt><dd>{db.verified() ? '✓ Doğrulandı' : 'Doğrulanmadı'}</dd><dt>Kullanıcı kimliği (UID)</dt><dd><code>{user.uid}</code></dd></dl>
      <div className="chips">{!db.verified() && <button className="chip" onClick={() => act(db.sendVerification, 'Doğrulama e-postası gönderildi.')}>Doğrulama gönder</button>}
        <button className="chip" onClick={() => act(() => db.resetPassword(user.email), 'Şifre sıfırlama e-postası gönderildi.')}>Şifre değiştir</button>
        <button className="chip" onClick={() => db.logout().then(() => nav('/'))}>Çıkış yap</button></div>
    </section>}
  </>
}

export function Favorites() {
  const user = useUser()
  const q = useAsync(async () => user ? db.library(user.uid, 'favorites') : [], [user?.uid])
  const [find, setFind] = useState(''), [sort, setSort] = useState('new')
  if (!user) return <SignIn title="Favorilerim" />
  const items = (q.data ?? []).filter(e => e.title.toLocaleLowerCase('tr').includes(find.toLocaleLowerCase('tr'))).sort((a, b) => sort === 'az' ? a.title.localeCompare(b.title) : sort === 'old' ? a.at - b.at : b.at - a.at)
  return <><Hero title="Favorilerim" text={`${q.data?.length ?? 0} anime kalbinde`} image={undefined} />
    <div className="chips"><input value={find} onChange={e => setFind(e.target.value)} placeholder="Favorilerde ara" aria-label="Favorilerde ara" /><select aria-label="Sıralama" value={sort} onChange={e => setSort(e.target.value)}><option value="new">Son eklenen</option><option value="old">İlk eklenen</option><option value="az">A → Z</option></select></div>
    <State q={q}>{items.length ? <div className="grid big">{items.map(e => <div className="slot" key={e.animeId}><Card a={{ id: e.animeId, title: e.title, cover: e.cover }} /><button className="heart on" aria-label="Favorilerden çıkar" onClick={() => db.removeEntry(user.uid, 'favorites', e.animeId).then(q.reload)}>♥</button></div>)}</div> : <Empty title={find ? 'Eşleşen favori yok.' : 'Henüz favorin yok.'} />}</State></>
}

export function Lists() {
  const user = useUser()
  const q = useAsync(async () => { if (!user) return null; const [watch, lists] = await Promise.all([db.library(user.uid, 'watchlist'), db.collections(user.uid)]); return { watch, lists } }, [user?.uid])
  const [open, setOpen] = useState(''), [msg, setMsg] = useState('')
  if (!user) return <SignIn title="Listelerim" />
  const act = async (fn: () => Promise<unknown>) => { setMsg(''); try { await fn(); q.reload() } catch { setMsg('İşlem yapılamadı.') } }
  const lists = q.data?.lists ?? []
  const watch: Collection = { id: '', name: 'İzleme Listem', at: 0, items: (q.data?.watch ?? []).map(e => ({ id: e.animeId, title: e.title, cover: e.cover })) }
  const current = lists.find(c => c.id === open) ?? watch
  return <><Hero title="Listelerim" text="Animelerini kendi koleksiyonlarında topla.">
      <form className="bigsearch" onSubmit={e => { const el = e.currentTarget, f = form(e); act(async () => { const id = String(Date.now()); await db.saveCollection(user.uid, { id, name: f.name.trim(), items: [], at: Date.now() }); el.reset(); setOpen(id) }) }}><input name="name" required maxLength={40} placeholder="Yeni koleksiyon adı" aria-label="Yeni koleksiyon adı" /><button className="btn">Oluştur</button></form>
    </Hero>{msg && <p role="alert">{msg}</p>}
    <State q={q}><div className="folders">{[watch, ...lists].map(c => <button key={c.id} className={c.id === current.id ? 'on' : ''} onClick={() => setOpen(c.id)}>
        <span>{c.items.slice(0, 3).map(i => <img key={i.id} src={i.cover || undefined} alt="" />)}</span><b>{c.name}</b><small>{c.items.length} anime</small></button>)}</div>
      <div className="head"><h2>{current.name}</h2>{current.id && <div className="chips">
        <button className="chip" onClick={() => { const name = prompt('Yeni ad', current.name)?.trim(); if (name) act(() => db.saveCollection(user.uid, { ...current, name: name.slice(0, 40) })) }}>Yeniden adlandır</button>
        <button className="chip" onClick={() => confirm('Koleksiyon silinsin mi?') && act(async () => { await db.deleteCollection(user.uid, current.id); setOpen('') })}>Sil</button></div>}</div>
      {current.items.length ? <div className="grid">{current.items.map(i => <div className="slot" key={i.id}><Card a={i} /><button className="heart" aria-label="Listeden çıkar" onClick={() => act(() => current.id ? db.saveCollection(user.uid, { ...current, items: current.items.filter(x => x.id !== i.id) }) : db.removeEntry(user.uid, 'watchlist', i.id))}>✕</button></div>)}</div>
        : <Empty title="Bu liste boş. Anime sayfasından ekleyebilirsin." />}
    </State></>
}

const day = (t: number) => { const d = new Date(t).toDateString(), now = new Date(); return d === now.toDateString() ? 'Bugün' : d === new Date(now.getTime() - 86400000).toDateString() ? 'Dün' : new Date(t).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }) }
export function History() {
  const user = useUser()
  const q = useAsync(async () => user ? db.library(user.uid, 'history') : [], [user?.uid])
  if (!user) return <SignIn title="İzleme Geçmişi" />
  const groups = new Map<string, Entry[]>()
  for (const e of q.data ?? []) groups.set(day(e.at), [...(groups.get(day(e.at)) ?? []), e])
  return <><Hero title="İzleme Geçmişi" text="Kaldığın yerden devam et." />
    <State q={q}>{groups.size ? <div className="timeline">{[...groups].map(([d, items]) => <section key={d}><h2>{d}</h2>{items.map(e => <article key={e.animeId} className="panel">
      <img src={e.cover || undefined} alt="" />
      <div><Link to={`/anime/${e.animeId}`}><b>{e.title}</b></Link><small>{e.episode}. bölüm · {new Date(e.at).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}</small><Progress e={e} /></div>
      <div className="chips"><Link className="btn" to={`/izle/${e.animeId}/${e.episode}`}>▶ Devam et</Link><button className="chip" onClick={() => db.removeEntry(user.uid, 'history', e.animeId).then(q.reload)}>Kaldır</button></div>
    </article>)}</section>)}</div> : <Empty title="Geçmişin boş." />}</State></>
}

export function Announcements() {
  const q = useAsync(() => db.list('announcements'), [])
  return <><Hero title="Duyurular" text="TENKAİ'den haberler ve güncellemeler." />
    <State q={q}>{q.data?.length ? <div className="timeline">{q.data.map((a, i) => <article key={a.id} className="panel post">{i === 0 && <span className="tag">Yeni</span>}<h2>{a.title}</h2><small>{new Date(a.at).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' })}</small><p>{a.body}</p></article>)}</div> : <Empty title="Henüz duyuru yok." to="/" action="Ana sayfaya dön" />}</State></>
}

const TOPICS = [['Hesap', '👤', 'Giriş, şifre, profil'], ['Video', '▶', 'Oynatma sorunları'], ['Altyazı', '💬', 'Eksik veya hatalı altyazı'], ['Öneri', '✨', 'İstek ve fikirler'], ['Diğer', '❔', 'Başka bir konu']]
const FAQ = [['Bir bölümde neden "kaynak yok" yazıyor?', 'Bölümün bilgisi eklenmiş ama yayın hakkı olan bir video henüz bağlanmamış.'], ['Şifremi unuttum, ne yapmalıyım?', 'Giriş sayfasında "Şifremi unuttum" seçeneğini kullan.'], ['Kaldığım yer neden kaydedilmiyor?', 'Giriş yapmış olmalısın. YouTube videolarında süre bilgisi tutulmaz.']]
export function Support() {
  const user = useUser()
  const [topic, setTopic] = useState('Hesap'), [msg, setMsg] = useState('')
  const q = useAsync(async () => user ? db.tickets(user.uid) : [], [user?.uid])
  const send = (e: FormEvent<HTMLFormElement>) => {
    const el = e.currentTarget, f = form(e)
    if (!user) return
    db.add('support', { uid: user.uid, email: user.email, category: topic, message: f.message, status: 'açık', at: Date.now() }).then(() => { el.reset(); setMsg('Talebin alındı.'); q.reload() }, () => setMsg('Gönderilemedi.'))
  }
  return <><Hero title="Destek Merkezi" text="Konunu seç, mesajını bırak, yanıtı buradan takip et." />
    <div className="topics">{TOPICS.map(([k, i, t]) => <button key={k} className={k === topic ? 'on' : ''} aria-pressed={k === topic} onClick={() => setTopic(k)}><i>{i}</i><b>{k}</b><small>{t}</small></button>)}</div>
    <div className="split">
      <div>{user ? <form className="panel stack" onSubmit={send}><h2>Yeni talep · {topic}</h2><label>Mesajın<textarea name="message" required maxLength={1000} rows={6} placeholder="Sorunu kısaca anlat…" /></label><button className="btn">Gönder</button>{msg && <p role="status">{msg}</p>}</form> : <SignIn title="Destek talebi" />}
        <section className="panel"><h2>Sık sorulanlar</h2>{FAQ.map(([a, b]) => <details key={a}><summary>{a}</summary><p>{b}</p></details>)}</section></div>
      {user && <aside><section className="panel"><h3>Taleplerim</h3><State q={q} empty="Henüz talebin yok.">{q.data?.map(t => <article key={t.id} className="ticket"><span className={`tag s-${t.status === 'yanıtlandı' ? 'ok' : t.status === 'kapalı' ? 'off' : 'open'}`}>{t.status ?? 'açık'}</span> <small>{t.category} · {new Date(t.at).toLocaleDateString('tr-TR')}</small><p>{t.message}</p>{t.reply && <p className="answer"><b>TENKAİ:</b> {t.reply}</p>}</article>)}</State></section></aside>}
    </div></>
}
