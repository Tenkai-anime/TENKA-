import { Link } from 'react-router-dom'
import { useAsync } from './ui.tsx'
import { GENRES, GENRE_TR } from '../lib/anilist.ts'
import { genreArt, showcase } from '../lib/media.ts'

export default function GenreCards({ limit }: { limit?: number }) {
  const q = useAsync(showcase, [])
  const art = genreArt(GENRES, q.data ?? [])
  return <div className={limit ? 'cats strip' : 'cats'}>{GENRES.slice(0, limit).map((g, i) =>
    <Link key={g} to={`/kesfet?tur=${g}`} style={{ '--h': (i * 47) % 360, backgroundImage: art[g] ? `url(${art[g]})` : undefined } as React.CSSProperties}><span>{GENRE_TR[g]}</span></Link>)}</div>
}
