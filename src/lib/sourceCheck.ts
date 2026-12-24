import type { Format } from './sources.ts'

export type Check = { ok: true } | { ok: false; reason: string }

const MEDIA_ERR: Record<number, string> = {
  1: 'oynatma iptal edildi',
  2: 'ağ hatası veya erişim engeli (CORS dahil)',
  3: 'video dosyası bozuk',
  4: 'biçim desteklenmiyor ya da bağlantı bir video değil'
}

/** Bağlantıyı gizli bir video öğesiyle gerçekten yüklemeye çalışır. Yalnızca yönetici kaydederken çalışır. */
export function checkPlayable(url: string, format: Format, timeoutMs = 15000): Promise<Check> {
  return new Promise(resolve => {
    const v = document.createElement('video')
    v.muted = true
    v.preload = 'metadata'
    let done = false
    let hls: { destroy(): void } | null = null
    let timer = 0
    const finish = (c: Check) => {
      if (done) return
      done = true
      clearTimeout(timer)
      hls?.destroy()
      v.removeAttribute('src')
      v.load()
      resolve(c)
    }
    timer = window.setTimeout(() => finish({ ok: false, reason: 'bağlantı zaman aşımına uğradı' }), timeoutMs)
    v.addEventListener('loadedmetadata', () => finish({ ok: true }))
    v.addEventListener('error', () => finish({ ok: false, reason: MEDIA_ERR[v.error?.code ?? 0] ?? 'video açılamadı' }))
    // MP4 ve yerel HLS (Safari) doğrudan video öğesiyle denenir.
    if (format === 'mp4' || v.canPlayType('application/vnd.apple.mpegurl') !== '') {
      v.src = url
      return
    }
    import('hls.js').then(({ default: Hls }) => {
      if (!Hls.isSupported()) return finish({ ok: false, reason: 'bu tarayıcı HLS desteklemiyor' })
      const h = new Hls()
      hls = h
      h.on(Hls.Events.MANIFEST_PARSED, () => finish({ ok: true }))
      h.on(Hls.Events.ERROR, (_: unknown, d: { fatal: boolean; details: string }) => {
        if (d.fatal) finish({ ok: false, reason: `HLS listesi okunamadı (${d.details})` })
      })
      h.loadSource(url)
      h.attachMedia(v)
    }).catch(() => finish({ ok: false, reason: 'HLS modülü yüklenemedi' }))
  })
}
