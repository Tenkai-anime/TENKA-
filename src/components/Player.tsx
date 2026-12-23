import { useEffect, useMemo, useRef, useState } from 'react'
import { safeUrl, youtubeId } from '../lib/logic.ts'
import type { Episode } from '../types.ts'

type Props = { episode: Episode; start?: number; onProgress: (s: number, duration: number) => void; onEnded: () => void }
export default function Player({ episode, start = 0, onProgress, onEnded }: Props) {
  const sources = episode.sources.filter(s => safeUrl(s.url))
  const [index, setIndex] = useState(0)
  const [failed, setFailed] = useState(false)
  const video = useRef<HTMLVideoElement>(null)
  const resume = useRef(start)
  const last = useRef(start)
  const source = sources[index]
  const track = useMemo(() => episode.subtitle ? URL.createObjectURL(new Blob([episode.subtitle], { type: 'text/vtt' })) : '', [episode.subtitle])
  useEffect(() => () => { if (track) URL.revokeObjectURL(track) }, [track])
  if (!source) return <div className="player empty">Bu bölüm için henüz yetkili bir video kaynağı eklenmedi.</div>
  const yt = source.type === 'youtube' ? youtubeId(source.url) : null
  const pick = (i: number) => { resume.current = video.current?.currentTime ?? 0; setFailed(false); setIndex(i) }
  return <div>
    <div className="player">
      {source.type === 'youtube'
        ? yt ? <iframe title="Video" src={`https://www.youtube-nocookie.com/embed/${yt}?cc_lang_pref=tr&cc_load_policy=1&start=${Math.floor(start)}`} allow="autoplay; fullscreen; encrypted-media" allowFullScreen /> : <p>Geçersiz YouTube bağlantısı.</p>
        : <video ref={video} key={source.url} src={source.url} controls playsInline
            onLoadedMetadata={e => { e.currentTarget.currentTime = resume.current }}
            onTimeUpdate={e => { const t = e.currentTarget.currentTime; if (Math.abs(t - last.current) >= 30) { last.current = t; onProgress(t, e.currentTarget.duration || 0) } }}
            onPause={e => onProgress(e.currentTarget.currentTime, e.currentTarget.duration || 0)} onEnded={onEnded} onError={() => setFailed(true)}>
            {track && <track kind="subtitles" srcLang="tr" label="Türkçe" src={track} default />}
          </video>}
    </div>
    {failed && <p className="error" role="alert">Video açılamadı. Başka bir kalite seçin.</p>}
    {sources.length > 1 && <div className="chips">Kalite / kaynak: {sources.map((s, i) => <button key={i} className={i === index ? 'chip on' : 'chip'} onClick={() => pick(i)}>{s.label}</button>)}</div>}
  </div>
}
