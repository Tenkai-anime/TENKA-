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
    <strong>{a.title}</strong>{!!a.episodes && <small>{a.episodes} Bölüm</small>}
  </Link>
}
export const Grid = ({ items }: { items: Parameters<typeof Card>[0]['a'][] }) => <div className="grid">{items.map(a => <Card key={a.id} a={a} />)}</div>
