import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Card, Progress, State, useAsync, useUser } from '../components/ui.tsx'
import * as db from '../data/store.ts'
import type { Kind } from '../types.ts'

const ERRORS: Record<string, string> = { 'auth/invalid-credential': 'E-posta veya şifre hatalı.', 'auth/email-already-in-use': 'Bu e-posta zaten kayıtlı.', 'auth/weak-password': 'Şifre en az 6 karakter olmalı.', 'auth/too-many-requests': 'Çok fazla deneme. Biraz bekleyin.' }
const form = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string> }
export function Login() {
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login')
  const [msg, setMsg] = useState(''), [busy, setBusy] = useState(false)
  const nav = useNavigate()
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    const f = form(e); setBusy(true); setMsg('')
    try {
      if (mode === 'reset') { await db.resetPassword(f.email); setMsg('Sıfırlama bağlantısı gönderildi.') }
      else { mode === 'login' ? await db.login(f.email, f.pass) : await db.register(f.name, f.email, f.pass); nav('/') }
    } catch (x: any) { setMsg(ERRORS[x.code] ?? x.message) } finally { setBusy(false) }
  }
  return <form className="box" onSubmit={submit}>
    <h1>{{ login: 'Giriş Yap', register: 'Üye Ol', reset: 'Şifre Sıfırla' }[mode]}</h1>
    {mode === 'register' && <label>Kullanıcı adı<input name="name" required maxLength={40} /></label>}
    <label>E-posta<input name="email" type="email" required /></label>
    {mode !== 'reset' && <label>Şifre<input name="pass" type="password" required minLength={6} /></label>}
    <button className="btn" disabled={busy}>Devam</button>
    {msg && <p role="alert">{msg}</p>}
    <div className="chips">{(['login', 'register', 'reset'] as const).filter(m => m !== mode).map(m => <button type="button" className="chip" key={m} onClick={() => { setMode(m); setMsg('') }}>{{ login: 'Giriş', register: 'Üye ol', reset: 'Şifremi unuttum' }[m]}</button>)}</div>
  </form>
}
export function Profile() {
  const user = useUser(), nav = useNavigate(), [msg, setMsg] = useState('')
  if (!user) return <p>Profil için giriş yapın.</p>
  return <form className="box" onSubmit={async e => { const f = form(e); try { await db.rename(f.name); setMsg('Kaydedildi.') } catch { setMsg('Kaydedilemedi.') } }}>
    <h1>Profil</h1><p className="muted">{user.email}</p><p className="muted">Kullanıcı kimliği (UID): <code style={{ userSelect: 'all' }}>{user.uid}</code></p>
    <label>Kullanıcı adı<input name="name" defaultValue={user.name} required maxLength={40} /></label>
    <button className="btn">Kaydet</button>{msg && <p>{msg}</p>}
    <button type="button" className="chip" onClick={() => db.logout().then(() => nav('/'))}>Çıkış yap</button>
  </form>
}
export function Library({ kind, title }: { kind: Kind; title: string }) {
  const user = useUser()
  const q = useAsync(async () => user ? db.library(user.uid, kind) : [], [user?.uid, kind])
  if (!user) return <p>{title} için giriş yapın.</p>
  return <><h1>{title}</h1><State q={q} empty="Henüz bir şey yok."><div className="grid">{q.data?.map(e => <div key={e.animeId}><Card a={{ id: e.animeId, title: e.episode ? `${e.title} · ${e.episode}. bölüm` : e.title, cover: e.cover }} /><Progress e={e} /></div>)}</div></State></>
}
export function Announcements() {
  const q = useAsync(() => db.list('announcements'), [])
  return <><h1>Duyurular</h1><State q={q} empty="Duyuru yok.">{q.data?.map(a => <article key={a.id} className="box"><h3>{a.title}</h3><p>{a.body}</p></article>)}</State></>
}
export function Support() {
  const user = useUser(), [msg, setMsg] = useState('')
  if (!user) return <p>Destek mesajı için giriş yapın.</p>
  return <form className="box" onSubmit={async e => { const el = e.currentTarget, f = form(e); try { await db.add('support', { uid: user.uid, email: user.email, message: f.message, at: Date.now() }); el.reset(); setMsg('Mesajınız iletildi.') } catch { setMsg('Gönderilemedi.') } }}>
    <h1>Destek</h1><label>Mesajınız<textarea name="message" required maxLength={1000} rows={5} /></label><button className="btn">Gönder</button>{msg && <p>{msg}</p>}
  </form>
}
