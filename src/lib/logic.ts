export const youtubeId = (url: string) => url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/))([\w-]{11})(?![\w-])/)?.[1] ?? null
export const safeUrl = (url: string) => { try { return new URL(url).protocol === 'https:' } catch { return false } }
/** Yayınlanmış bölüm sayısı */
export function airedCount(a: { status?: string; episodes?: number; nextEpisode?: number }) {
  if (a.nextEpisode) return a.nextEpisode - 1
  return a.status === 'FINISHED' ? a.episodes ?? 0 : 0
}
export function missingEpisodes(aired: number, existing: number[], limit = 50) {
  const have = new Set(existing), out: number[] = []
  for (let n = 1; n <= aired && out.length < limit; n++) if (!have.has(n)) out.push(n)
  return out
}
export async function retry<T>(fn: () => Promise<T>, tries = 3, wait = 2000): Promise<T> {
  for (let i = 1; ; i++) {
    try { return await fn() } catch (e) { if (i >= tries) throw e; await new Promise(r => setTimeout(r, wait * 2 ** (i - 1))) }
  }
}

/** Kontrolde bozuk bulunan kaynak oynatılabilir sayılmaz. */
/** Torrent ve magnet bağlantıları hiçbir zaman oynatılabilir video sayılmaz. */
export const isTorrentLike = (s: { url: string; provider?: string }) => s.provider === 'nyaa' || /^magnet:/i.test(s.url) || /\.torrent(\?|#|$)/i.test(s.url)
export const usable = <T extends { url: string; status?: string; provider?: string }>(sources: T[]) => sources.filter(s => s.status !== 'broken' && safeUrl(s.url) && !isTorrentLike(s))
const LANG: Record<string, string> = { ja: 'Japonca', en: 'İngilizce', tr: 'Türkçe', ko: 'Korece', zh: 'Çince' }
export const audioName = (code?: string) => code ? LANG[code.split('-')[0]] ?? code : 'Belirtilmemiş'
