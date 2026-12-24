import { useEffect, useMemo, useRef, useState } from 'react'
import { audioName, usable, youtubeId } from '../lib/logic.ts'
import { formatOf } from '../lib/sources.ts'
import { reportError } from '../data/store.ts'
import type { Episode } from '../types.ts'

type Props = { episode: Episode; start?: number; onProgress: (s: number, duration: number) => void; onEnded: () => void }
type State = 'loading' | 'ready' | 'error'

let api: Promise<any> | null = null
/** YouTube'un resmi oynatıcı API'si bir kez yüklenir. */
function youtubeApi() {
  return api ??= new Promise((resolve, reject) => {
    const w = window as any
    if (w.YT?.Player) return resolve(w.YT)
    w.onYouTubeIframeAPIReady = () => resolve(w.YT)
    const s = document.createElement('script')
    s.src = 'https://www.youtube.com/iframe_api'
    s.onerror = () => { api = null; s.remove(); reject(new Error('YouTube oynatıcısı yüklenemedi')) }
    document.head.append(s)
  })
}

function YouTube({ id, start, set, onProgress, onEnded }: { id: string; start: number; set: (s: State) => void } & Pick<Props, 'onProgress' | 'onEnded'>) {
  const box = useRef<HTMLDivElement>(null)
  const events = useRef({ onProgress, onEnded, set })
  events.current = { onProgress, onEnded, set }
  useEffect(() => {
    let player: any, timer: number | undefined, dead = false, ready = false
    const save = () => { const t = player?.getCurrentTime?.() ?? 0; if (t > 0) events.current.onProgress(t, player.getDuration?.() ?? 0) }
    const slow = window.setTimeout(() => { if (!ready) events.current.set('error') }, 20000)
    youtubeApi().then(YT => {
      if (dead || !box.current) return
      const el = box.current.appendChild(document.createElement('div'))
      player = new YT.Player(el, {
        host: 'https://www.youtube-nocookie.com', videoId: id, width: '100%', height: '100%',
        playerVars: { start: Math.floor(start), playsinline: 1, rel: 0, fs: 1 },
        events: {
          onReady: () => { ready = true; events.current.set('ready') },
          onError: () => { events.current.set('error'); reportError(`YouTube videosu oynatılamadı: ${id}`) },
          onStateChange: (e: any) => {
            clearInterval(timer)
            if (e.data === 1) timer = window.setInterval(save, 30000)
            if (e.data === 2) save()
            if (e.data === 0) { save(); events.current.onEnded() }
          }
        }
      })
    }).catch(() => events.current.set('error'))
    return () => { dead = true; clearTimeout(slow); clearInterval(timer); save(); player?.destroy?.(); if (box.current) box.current.innerHTML = '' }
  }, [id])
  return <div ref={box} className="yt" />
}

export default function Player({ episode, start = 0, onProgress, onEnded }: Props) {
  const sources = usable(episode.sources)
  const [index, setIndex] = useState(0)
  const [state, setState] = useState<State>('loading')
  const video = useRef<HTMLVideoElement>(null)
  const resume = useRef(start)
  const last = useRef(start)
  const source = sources[index]
  const isHls = !!source && source.type === 'file' && (source.format ?? formatOf(source.url)) === 'hls'
  // HLS: Safari doğrudan oynatır; diğer tarayıcılarda hls.js kullanılır (açık kaynak, ücretsiz).
  useEffect(() => {
    const el = video.current
    if (!isHls || !el || !source) return
    if (el.canPlayType('application/vnd.apple.mpegurl')) { el.src = source.url; return }
    let hls: { destroy(): void } | null = null, dead = false
    import('hls.js').then(({ default: Hls }) => {
      if (dead) return
      if (!Hls.isSupported()) { setState('error'); return }
      const h = new Hls()
      hls = h
      h.on(Hls.Events.ERROR, (_: unknown, d: { fatal: boolean; details: string }) => {
        if (d.fatal) { setState('error'); reportError(`HLS oynatılamadı: ${d.details}`) }
      })
      h.loadSource(source.url)
      h.attachMedia(el)
    }).catch(() => setState('error'))
    return () => { dead = true; hls?.destroy() }
  }, [isHls, source?.url])
  const track = useMemo(() => episode.subtitle ? URL.createObjectURL(new Blob([episode.subtitle], { type: 'text/vtt' })) : '', [episode.subtitle])
  useEffect(() => () => { if (track) URL.revokeObjectURL(track) }, [track])
  if (!source) return <div className="player empty">Bu bölüm için şu anda oynatılabilir bir video yok.</div>
  const yt = source.type === 'youtube' ? youtubeId(source.url) : null
  const pick = (i: number) => { resume.current = video.current?.currentTime ?? resume.current; setState('loading'); setIndex(i) }
  return <div>
    <div className="player">
      {source.type === 'youtube'
        ? yt && <YouTube key={yt} id={yt} start={resume.current} set={setState} onProgress={onProgress} onEnded={onEnded} />
        : <video ref={video} key={source.url} src={isHls ? undefined : source.url} controls playsInline
            onLoadedMetadata={e => { e.currentTarget.currentTime = resume.current; setState('ready') }}
            onTimeUpdate={e => { const t = e.currentTarget.currentTime; if (Math.abs(t - last.current) >= 30) { last.current = t; onProgress(t, e.currentTarget.duration || 0) } }}
            onPause={e => onProgress(e.currentTarget.currentTime, e.currentTarget.duration || 0)} onEnded={onEnded}
            onError={() => { setState('error'); reportError(`Video açılamadı: ${source.url}`) }}>
            {track && <track kind="subtitles" srcLang="tr" label="Türkçe" src={track} default />}
          </video>}
      {state === 'loading' && <div className="over" role="status">Video yükleniyor…</div>}
      {(state === 'error' || (source.type === 'youtube' && !yt)) && <div className="over bad" role="alert">Bu video oynatılamıyor. Kaldırılmış veya kısıtlanmış olabilir.</div>}
    </div>
    <p className="srcinfo">Kaynak: {source.label}{source.provider && ` · ${source.provider}`} · Orijinal ses: {audioName(source.audio)} · {state === 'error' ? 'Hata' : source.checkedAt ? `Doğrulandı ${new Date(source.checkedAt).toLocaleDateString('tr-TR')}` : 'Elle eklendi'}</p>
    {sources.length > 1 && <div className="chips">Kaynak: {sources.map((s, i) => <button key={i} className={i === index ? 'chip on' : 'chip'} onClick={() => pick(i)}>{s.label}</button>)}</div>}
  </div>
}
