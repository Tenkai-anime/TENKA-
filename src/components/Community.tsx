import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import * as db from '../data/store.ts'
import { State, useAsync, useUser } from './ui.tsx'
import type { Review } from '../types.ts'

export default function Community({ animeId }: { animeId: number }) {
  const user = useUser()
  const score = useAsync(() => db.rating(animeId, user?.uid), [animeId, user?.uid])
  const list = useAsync(() => db.reviews(animeId, user?.uid), [animeId, user?.uid])
  const [reply, setReply] = useState(''), [msg, setMsg] = useState('')
  const act = async (fn: () => Promise<unknown>, after: () => void = list.reload) => { setMsg(''); try { await fn(); after() } catch { setMsg('İşlem yapılamadı.') } }
  const send = (parent: string) => (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const el = e.currentTarget, text = String(new FormData(el).get('text')).trim()
    if (user && text) act(() => db.addReview({ animeId, uid: user.uid, name: user.name, text, parent, at: Date.now() }), () => { el.reset(); setReply(''); list.reload() })
  }
  const all = list.data ?? []
  const write = (parent: string) => <form className="write" onSubmit={send(parent)}><textarea name="text" aria-label={parent ? 'Yanıt' : 'Yorum'} placeholder={parent ? 'Yanıtın…' : 'Düşüncelerini yaz…'} maxLength={1000} rows={parent ? 2 : 3} required /><button className="btn">Gönder</button></form>
  const item = (r: (typeof all)[number]) => <article key={r.id} className="review">
    <b>{r.name}</b> <small>{new Date(r.at).toLocaleString('tr-TR')}</small><p>{r.text}</p>
    {user && <div className="chips">
      <button className={r.liked ? 'chip on' : 'chip'} onClick={() => act(() => db.like(r.id, user.uid, !r.liked))}>♥ {r.likes}</button>
      {!r.parent && <button className="chip" onClick={() => setReply(reply === r.id ? '' : r.id)}>Yanıtla</button>}
      {r.uid !== user.uid && <button className="chip" onClick={() => act(() => db.report(r as Review, user.uid), () => setMsg('Bildirildi.'))}>Bildir</button>}
      {(r.uid === user.uid || user.admin || user.mod) && <button className="chip" onClick={() => confirm('Yorum silinsin mi?') && act(() => db.deleteReview(r.id))}>Sil</button>}
    </div>}
    {reply === r.id && write(r.id)}
    <div className="replies">{all.filter(x => x.parent === r.id).map(item)}</div>
  </article>
  return <section className="panel community">
    <h2>Puan ve Yorumlar</h2>
    <State q={score}><div className="stars"><b>★ {score.data?.count ? score.data.average.toFixed(1) : '—'}</b><span className="muted">{score.data?.count ?? 0} oy</span>
      {user && <span>{Array.from({ length: 10 }, (_, i) => i + 1).map(n => <button key={n} className={score.data?.mine === n ? 'chip on' : 'chip'} aria-label={`${n} puan ver`} onClick={() => act(() => db.rate(animeId, user.uid, n), score.reload)}>{n}</button>)}</span>}</div></State>
    {user ? write('') : <p><Link to="/giris">Yorum yazmak ve puan vermek için giriş yapın →</Link></p>}
    {msg && <p role="status">{msg}</p>}
    <State q={list} empty="İlk yorumu sen yaz.">{all.filter(r => !r.parent).reverse().map(item)}</State>
  </section>
}
