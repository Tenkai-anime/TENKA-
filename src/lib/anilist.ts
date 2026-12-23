import type { Anime } from '../types.ts'
const FIELDS = `id idMal duration synonyms streamingEpisodes{title thumbnail url site} title{romaji english} coverImage{large extraLarge} bannerImage description(asHtml:false) genres averageScore episodes status season seasonYear isAdult nextAiringEpisode{episode airingAt} relations{edges{relationType node{id type title{romaji english}}}}`
export function mapMedia(m: any): Anime {
  return {
    id: m.id, idMal: m.idMal || 0, duration: m.duration || 0, altTitles: [m.title.romaji, m.title.english, ...(m.synonyms || [])].filter(Boolean).slice(0, 8), official: (m.streamingEpisodes || []).slice(0, 100).map((e: any) => ({ title: e.title || '', thumbnail: e.thumbnail || '', url: e.url || '', site: e.site || '' })), title: m.title.english || m.title.romaji, cover: m.coverImage?.extraLarge || m.coverImage?.large || '', banner: m.bannerImage || '',
    description: (m.description || '').replace(/<[^>]+>/g, ''), genres: m.genres || [], score: m.averageScore ? m.averageScore / 10 : 0, episodes: m.episodes || 0,
    status: m.status || '', season: m.season || '', year: m.seasonYear || 0, nextEpisode: m.nextAiringEpisode?.episode || 0, nextAiringAt: m.nextAiringEpisode?.airingAt || 0,
    related: (m.relations?.edges || []).filter((e: any) => e.node.type === 'ANIME' && ['PREQUEL', 'SEQUEL', 'SIDE_STORY'].includes(e.relationType)).map((e: any) => ({ id: e.node.id, title: e.node.title.english || e.node.title.romaji, relation: e.relationType }))
  }
}
export type Query = { search?: string; genre?: string; season?: string; year?: number; sort?: string; page?: number; ids?: number[] }
const cache = new Map<string, Anime[]>()
export async function fetchAnime(q: Query = {}): Promise<Anime[]> {
  const vars: Record<string, unknown> = { page: q.page || 1, sort: [q.search ? 'SEARCH_MATCH' : q.sort || 'TRENDING_DESC'] }
  if (q.search) vars.search = q.search
  if (q.genre) vars.genre = q.genre
  if (q.season) vars.season = q.season
  if (q.year) vars.year = q.year
  if (q.ids) vars.ids = q.ids
  const key = JSON.stringify(vars); if (cache.has(key)) return cache.get(key)!
  const res = await fetch('https://graphql.anilist.co', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ variables: vars, query: `query($page:Int,$sort:[MediaSort],$search:String,$genre:String,$season:MediaSeason,$year:Int,$ids:[Int]){Page(page:$page,perPage:${q.ids ? 50 : 24}){media(type:ANIME,isAdult:false,sort:$sort,search:$search,genre:$genre,season:$season,seasonYear:$year,id_in:$ids){${FIELDS}}}}` })
  })
  if (!res.ok) throw new Error(res.status === 429 ? 'AniList istek sınırı aşıldı, biraz sonra tekrar deneyin.' : `AniList hatası (${res.status})`)
  const list = (await res.json()).data.Page.media.map(mapMedia)
  cache.set(key, list); return list
}
export const GENRES = ['Action', 'Adventure', 'Comedy', 'Drama', 'Ecchi', 'Fantasy', 'Horror', 'Mahou Shoujo', 'Mecha', 'Music', 'Mystery', 'Psychological', 'Romance', 'Sci-Fi', 'Slice of Life', 'Sports', 'Supernatural', 'Thriller']
export const GENRE_TR: Record<string, string> = { Action: 'Aksiyon', Adventure: 'Macera', Comedy: 'Komedi', Drama: 'Dram', Ecchi: 'Ecchi', 'Mahou Shoujo': 'Büyülü Kız', Mecha: 'Mecha', Music: 'Müzik', Psychological: 'Psikolojik', Fantasy: 'Fantastik', Horror: 'Korku', Mystery: 'Gizem', Romance: 'Romantik', 'Sci-Fi': 'Bilim Kurgu', 'Slice of Life': 'Günlük Yaşam', Sports: 'Spor', Supernatural: 'Doğaüstü', Thriller: 'Gerilim' }
