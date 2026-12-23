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
