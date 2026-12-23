// Yalnızca resmi YouTube kanalları, resmi Data API ile. Video indirilmez; oynatma YouTube'un kendi oynatıcısıyla yapılır.
import { episodeNumber } from './importer.ts'

export type Found = { number: number; videoId: string; title: string; channel: string; minutes: number; playlist: string; audio: string }
export type Playlist = { id: string; title: string; channel: string; channelId: string }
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
/** Tam bölüm için en kısa süre: bilinen bölüm süresinin dörtte üçü, bilinmiyorsa 18 dakika. */
export const minLength = (duration?: number) => duration ? Math.max(2, Math.floor(duration * 0.75)) : 18
/** Video eklenemiyorsa nedenini, eklenebiliyorsa boş metin döndürür. */
export function problem(v: any, min: number, country = 'TR') {
  const r = v.contentDetails?.regionRestriction
  if (v.status?.privacyStatus !== 'public') return 'herkese açık değil'
  if (!v.status.embeddable) return 'sitede gömülmesine izin verilmiyor'
  if (r?.blocked?.includes(country) || (r?.allowed && !r.allowed.includes(country))) return 'Türkiye\'den açılmıyor'
  if (v.snippet?.liveBroadcastContent && v.snippet.liveBroadcastContent !== 'none') return 'canlı yayın veya henüz yayınlanmadı'
  if (/trailer|teaser|preview|\bpv\b|fragman|tanıtım|recap|highlight|\bclips?\b|opening|ending/i.test(v.snippet?.title ?? '')) return 'fragman veya kesit'
  if (minutes(v.contentDetails?.duration ?? '') < min) return `tam bölüm değil (${minutes(v.contentDetails?.duration ?? '')} dk)`
  return ''
}
async function api(path: string, params: Record<string, string>, key: string) {
  const res = await fetch(`https://www.googleapis.com/youtube/v3/${path}?${new URLSearchParams({ ...params, key })}`)
  const body = await res.json()
  if (!res.ok) throw new Error(`YouTube: ${body.error?.message ?? res.status}`)
  return body
}
export async function channelPlaylists(handle: string, key: string): Promise<Playlist[]> {
  const channel = (await api('channels', { part: 'snippet', forHandle: handle }, key)).items?.[0]
  if (!channel) throw new Error(`Kanal bulunamadı: ${handle}`)
  const out: Playlist[] = []
  let pageToken = ''
  for (let i = 0; i < 20; i++) {
    const body = await api('playlists', { part: 'snippet', channelId: channel.id, maxResults: '50', pageToken }, key)
    out.push(...body.items.map((p: any) => ({ id: p.id, title: p.snippet.title, channel: channel.snippet.title, channelId: channel.id })))
    if (!(pageToken = body.nextPageToken ?? '')) break
  }
  return out
}
/** Verilen listelerdeki tam bölümleri döndürür. Yalnızca listenin sahibi olan kanalın videoları alınır. */
export async function findEpisodes(lists: Playlist[], key: string, min: number) {
  const found = new Map<number, Found>(), rejected = new Map<string, string>()
  for (const list of lists) {
    let pageToken = ''
    for (let i = 0; i < 6; i++) {
      const page = await api('playlistItems', { part: 'contentDetails', playlistId: list.id, maxResults: '50', pageToken }, key)
      const ids = page.items.map((x: any) => x.contentDetails.videoId)
      if (ids.length) for (const v of (await api('videos', { part: 'snippet,status,contentDetails', id: ids.join(',') }, key)).items) {
        const number = episodeNumber(v.snippet.title)
        if (!number || found.has(number)) continue
        const why = v.snippet.channelId !== list.channelId ? 'başka kanalın videosu' : problem(v, min)
        if (why) { rejected.set(v.id, `${v.snippet.title}: ${why}`); continue }
        found.set(number, { number, videoId: v.id, title: v.snippet.title, channel: list.channel, minutes: minutes(v.contentDetails.duration), playlist: list.title, audio: v.snippet.defaultAudioLanguage ?? '' })
      }
      if (!(pageToken = page.nextPageToken ?? '')) break
    }
  }
  return { found: [...found.values()].sort((a, b) => a.number - b.number), rejected: [...rejected.values()] }
}
/** Elle yapıştırılan bağlantı da aynı kontrollerden ve resmi kanal listesinden geçer. */
export async function checkVideo(videoId: string, number: number, channelIds: string[], key: string, min: number): Promise<Found> {
  const v = (await api('videos', { part: 'snippet,status,contentDetails', id: videoId }, key)).items?.[0]
  if (!v) throw new Error('Video bulunamadı veya erişilemiyor.')
  const why = !channelIds.includes(v.snippet.channelId) ? 'resmi kanal listenizde olmayan bir kanala ait' : problem(v, min)
  if (why) throw new Error(`Eklenemez: ${why}.`)
  return { number, videoId, title: v.snippet.title, channel: v.snippet.channelTitle, minutes: minutes(v.contentDetails.duration), playlist: 'elle eklendi', audio: v.snippet.defaultAudioLanguage ?? '' }
}
export const toSource = (f: Found, animeId: number, now: number) => ({
  label: f.channel, type: 'youtube' as const, url: `https://www.youtube.com/watch?v=${f.videoId}`, provider: 'YouTube', videoId: f.videoId,
  embedUrl: `https://www.youtube-nocookie.com/embed/${f.videoId}`, audio: f.audio, status: 'ok' as const, checkedAt: now, animeId, seasonId: animeId, episode: f.number
})
