// Yalnızca resmi YouTube kanalları, resmi Data API ile. Türkiye'den açılmayan veya gömülemeyen video eklenmez.
import { episodeNumber } from './importer.ts'

export type Found = { number: number; videoId: string; title: string; channel: string; minutes: number; playlist: string }
export const normalize = (s: string) => s.toLocaleLowerCase('en').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
/** Liste adı animenin adıyla başlamalı; başka sezon numarası taşıyan listeler elenir. */
export function matchesTitle(playlist: string, titles: string[]) {
  const p = ` ${normalize(playlist)} `
  return titles.map(normalize).filter(t => t.length > 3).some(t => {
    if (!p.startsWith(` ${t} `)) return false
    const rest = p.slice(t.length + 2)
    return !/^(season \d+|s\d+|\d+(st|nd|rd|th) season|part \d+|ii+|2|3|4)\b/.test(rest)
  })
}
export const minutes = (iso: string) => { const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?/); return m ? Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0) : 0 }
export function playable(v: any, country = 'TR') {
  const r = v.contentDetails?.regionRestriction
  return !!v.status?.embeddable && v.status.privacyStatus === 'public' && !(r?.blocked?.includes(country)) && !(r?.allowed && !r.allowed.includes(country))
}
async function api(path: string, params: Record<string, string>, key: string) {
  const res = await fetch(`https://www.googleapis.com/youtube/v3/${path}?${new URLSearchParams({ ...params, key })}`)
  const body = await res.json()
  if (!res.ok) throw new Error(`YouTube: ${body.error?.message ?? res.status}`)
  return body
}
type Playlist = { id: string; title: string; channel: string }
export async function channelPlaylists(handle: string, key: string): Promise<Playlist[]> {
  const channel = (await api('channels', { part: 'snippet', forHandle: handle }, key)).items?.[0]
  if (!channel) throw new Error(`Kanal bulunamadı: ${handle}`)
  const out: Playlist[] = []
  let pageToken = ''
  for (let i = 0; i < 20; i++) {
    const body = await api('playlists', { part: 'snippet', channelId: channel.id, maxResults: '50', pageToken }, key)
    out.push(...body.items.map((p: any) => ({ id: p.id, title: p.snippet.title, channel: channel.snippet.title })))
    if (!(pageToken = body.nextPageToken ?? '')) break
  }
  return out
}
export async function findEpisodes(titles: string[], playlists: Playlist[], key: string) {
  const found = new Map<number, Found>()
  const blocked = new Set<string>()
  for (const list of playlists.filter(p => matchesTitle(p.title, titles)).slice(0, 4)) {
    let pageToken = ''
    for (let i = 0; i < 6; i++) {
      const page = await api('playlistItems', { part: 'contentDetails', playlistId: list.id, maxResults: '50', pageToken }, key)
      const ids = page.items.map((x: any) => x.contentDetails.videoId)
      if (ids.length) for (const v of (await api('videos', { part: 'snippet,status,contentDetails', id: ids.join(',') }, key)).items) {
        const number = episodeNumber(v.snippet.title), length = minutes(v.contentDetails.duration)
        if (!number || length < 3 || found.has(number)) continue
        if (!playable(v)) { blocked.add(v.id); continue }
        found.set(number, { number, videoId: v.id, title: v.snippet.title, channel: list.channel, minutes: length, playlist: list.title })
      }
      if (!(pageToken = page.nextPageToken ?? '')) break
    }
  }
  return { found: [...found.values()].sort((a, b) => a.number - b.number), rejected: blocked.size }
}
