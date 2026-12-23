import { fetchAnime } from './anilist.ts'
import type { Anime } from '../types.ts'
/** Sayfa süslemelerinde kullanılan mevcut AniList görselleri (iki istek, önbellekli). */
export async function showcase(): Promise<Anime[]> {
  const [a, b] = await Promise.all([fetchAnime({ sort: 'POPULARITY_DESC' }), fetchAnime({ sort: 'TRENDING_DESC' })])
  return [...new Map([...a, ...b].map(x => [x.id, x])).values()]
}
/** Her türe, mümkünse birbirinden farklı bir kapak seçer. */
export function genreArt(genres: string[], list: Anime[]) {
  const used = new Set<number>(), out: Record<string, string> = {}
  for (const g of genres) {
    const all = list.filter(a => a.genres.includes(g)), a = all.find(x => !used.has(x.id)) ?? all[0]
    if (a) { used.add(a.id); out[g] = a.banner || a.cover }
  }
  return out
}
