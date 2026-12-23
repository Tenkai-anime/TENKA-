import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { Anime, User } from '../types.ts'

export const UserContext = createContext<User | null>(null)
export const useUser = () => useContext(UserContext)
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [state, set] = useState<{ data?: T; error?: string; loading: boolean }>({ loading: true })
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let live = true; set({ loading: true })
    fn().then(data => live && set({ data, loading: false }), e => live && set({ error: e.message, loading: false }))
    return () => { live = false }
  }, [...deps, tick])
  return { ...state, reload: () => setTick(t => t + 1) }
}
export function State({ q, empty, children }: { q: { loading: boolean; error?: string; data?: unknown }; empty?: string; children: ReactNode }) {
  if (q.loading) return <p className="muted">Yükleniyor…</p>
  if (q.error) return <p className="error" role="alert">{q.error}</p>
  if (empty && Array.isArray(q.data) && !q.data.length) return <p className="muted">{empty}</p>
  return <>{children}</>
}
export function Card({ a }: { a: Pick<Anime, 'id' | 'title' | 'cover' | 'score' | 'episodes'> }) {
  return <Link className="card" to={`/anime/${a.id}`}>
    {a.cover ? <img src={a.cover} alt="" loading="lazy" /> : <div className="noimg">天</div>}
    {!!a.score && <span className="score">★ {a.score.toFixed(1)}</span>}
    <span className="info"><strong>{a.title}</strong>{!!a.episodes && <small>{a.episodes} Bölüm</small>}</span><i className="go">▶</i>
  </Link>
}
export const Grid = ({ items }: { items: Parameters<typeof Card>[0]['a'][] }) => <div className="grid">{items.map(a => <Card key={a.id} a={a} />)}</div>
export function Progress({ e }: { e: { position?: number; duration?: number } }) {
  if (!e.duration || !e.position) return null
  const pct = Math.min(100, Math.round(e.position / e.duration * 100))
  return <div className="bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${pct}%` }} /><span>%{pct}</span></div>
}

export const Hero = ({ title, text, image, children }: { title: string; text?: string; image?: string; children?: ReactNode }) =>
  <section className="phead" style={image ? { backgroundImage: `linear-gradient(90deg,#0b0618 25%,#0b061888 60%,#0b061833),url(${image})` } : undefined}><h1>{title}</h1>{text && <p>{text}</p>}{children}</section>
export const Empty = ({ title, to = '/kesfet', action = 'Anime keşfet' }: { title: string; to?: string; action?: string }) =>
  <div className="blank"><b>⛩</b><p>{title}</p><Link className="btn" to={to}>{action} →</Link></div>
export const SignIn = ({ title }: { title: string }) => <Empty title={`${title} için giriş yapmalısın.`} to="/giris" action="Giriş yap" />
