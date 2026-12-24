import { isTorrentLike, safeUrl, youtubeId } from './logic.ts'

export type Format = 'mp4' | 'hls'

/** Yalnızca .mp4 ve .m3u8 (HLS) bağlantıları desteklenir. */
export function formatOf(url: string): Format | null {
  try {
    const p = new URL(url).pathname.toLowerCase()
    if (p.endsWith('.m3u8')) return 'hls'
    if (p.endsWith('.mp4')) return 'mp4'
  } catch { /* geçersiz adres */ }
  return null
}

/** "etiket | https://adres" satırını böler. */
export function splitSourceLine(line: string): { label: string; url: string } | null {
  const i = line.indexOf('|')
  if (i < 0) return null
  return { label: line.slice(0, i).trim(), url: line.slice(i + 1).trim() }
}

/** Yeni eklenen bir kaynağın biçimini denetler. Oynatılabilirlik ayrıca tarayıcıda denenir. */
export function validateNewSource(url: string): { format: Format } | { error: string } {
  if (!safeUrl(url)) return { error: 'Bağlantı https:// ile başlamalı.' }
  if (isTorrentLike({ url })) return { error: 'Torrent ve magnet bağlantıları kabul edilmez.' }
  if (youtubeId(url)) return { error: 'YouTube bağlantıları artık eklenemez.' }
  const format = formatOf(url)
  if (!format) return { error: 'Yalnızca .mp4 ya da .m3u8 (HLS) bağlantıları kabul edilir.' }
  return { format }
}
