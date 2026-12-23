import { airedCount, safeUrl, usable } from './logic.ts'
import type { Anime, Episode } from '../types.ts'

export type EpisodeInfo = { number: number; title: string; airDate: string }
const pause = (ms: number) => new Promise(r => setTimeout(r, ms))
/** Bölüm adları ve yayın tarihleri: Jikan (MyAnimeList). İstek sınırına uyulur. */
export async function jikanEpisodes(idMal: number, maxPages = 3): Promise<EpisodeInfo[]> {
  const out: EpisodeInfo[] = []
  for (let page = 1; idMal && page <= maxPages; page++) {
    const res = await fetch(`https://api.jikan.moe/v4/anime/${idMal}/episodes?page=${page}`)
    if (res.status === 404) break
    if (!res.ok) throw new Error(`Bölüm bilgisi alınamadı (Jikan ${res.status})`)
    const body = await res.json()
    out.push(...body.data.map((e: any) => ({ number: e.mal_id, title: e.title || '', airDate: (e.aired || '').slice(0, 10) })))
    await pause(1100)
    if (!body.pagination?.has_next_page) break
  }
  return out
}
export const episodeNumber = (title: string) => {
  const m = title.match(/(\d{1,4})\.\s*bölüm/i) ?? title.match(/(?:episode|\bep\.?|bölüm|#)\s*0*(\d{1,4})(?!\d)/i)
  return Number(m?.[1] ?? 0)
}
/** Kayıtlı animede elle düzenlenen alanlar ve poster korunur. Uzun resmi liste belgeye yazılmaz. */
export function mergeAnime(fresh: Anime, old: Anime | undefined, now: number): Anime {
  const { official: _, ...f } = fresh
  return old ? { ...f, ...old, idMal: f.idMal, altTitles: f.altTitles, episodes: f.episodes || old.episodes, status: f.status } : { ...f, published: true, addedAt: now }
}

/** Yalnızca yeni veya eksik alanı dolan bölümleri döndürür; video ve altyazıya dokunmaz. */
export function planEpisodes(anime: Anime, info: EpisodeInfo[], existing: Episode[]): Episode[] {
  const official = new Map((anime.official ?? []).map(o => [episodeNumber(o.title), o]))
  const details = new Map(info.map(e => [e.number, e]))
  const total = Math.min(Math.max(airedCount(anime), ...info.map(e => e.number), 0), 300)
  const have = new Map(existing.map(e => [e.number, e]))
  const out: Episode[] = []
  for (let number = 1; number <= total; number++) {
    const old = have.get(number), d = details.get(number), o = official.get(number)
    const base: Episode = old ?? { number, title: '', airDate: '', sources: [], subtitle: '', published: true }
    const next: Episode = {
      ...base,
      title: base.title || d?.title || o?.title.replace(/^.*?\d+\s*[-–:]\s*/, '') || '',
      airDate: base.airDate || d?.airDate || '',
      thumbnail: base.thumbnail || o?.thumbnail || '',
      watchUrl: base.watchUrl || (o && safeUrl(o.url.replace(/^http:/, 'https:')) ? o.url.replace(/^http:/, 'https:') : ''),
      watchSite: base.watchSite || o?.site || ''
    }
    if (!old || (['title', 'airDate', 'thumbnail', 'watchUrl', 'watchSite'] as const).some(k => (old[k] ?? '') !== next[k])) out.push(next)
  }
  return out
}
export function status(a: Anime, eps: Episode[]) {
  const expected = airedCount(a), verified = eps.filter(e => usable(e.sources).length).length, links = eps.reduce((n, e) => n + usable(e.sources).length, 0)
  return {
    info: !!(a.title && a.cover && a.description && a.genres.length),
    season: !!(a.year || a.season),
    episodes: eps.length > 0 && eps.length >= expected && eps.every(e => e.title),
    count: eps.length, expected, verified, links
  }
}
