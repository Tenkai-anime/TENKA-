export type Cue = { start: number; end: number; text: string }
const time = /(?:(\d+):)?(\d{2}):(\d{2})[.,](\d{1,3})/
const sec = (s: string) => { const m = s.match(time); return m ? (+(m[1] ?? 0)) * 3600 + +m[2] * 60 + +m[3] + +m[4].padEnd(3, '0') / 1000 : NaN }
export function parseSubtitles(input: string): Cue[] {
  return input.replace(/^\uFEFF/, '').replace(/\r/g, '').split(/\n{2,}/).flatMap(block => {
    const lines = block.split('\n'); const i = lines.findIndex(l => l.includes('-->'))
    if (i < 0) return []
    const [a, b] = lines[i].split('-->')
    return [{ start: sec(a), end: sec(b), text: lines.slice(i + 1).join('\n').trim() }]
  })
}
const stamp = (t: number) => { const ms = Math.round(t * 1000); const p = (n: number, l = 2) => String(n).padStart(l, '0'); return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)}.${p(ms % 1000, 3)}` }
export const toVtt = (cues: Cue[]) => 'WEBVTT\n\n' + cues.map(c => `${stamp(c.start)} --> ${stamp(c.end)}\n${c.text}\n`).join('\n')
export const shift = (cues: Cue[], by: number) => cues.map(c => ({ ...c, start: Math.max(0, c.start + by), end: Math.max(0, c.end + by) }))
export function checkSubtitles(cues: Cue[]): string[] {
  if (!cues.length) return ['Hiç altyazı satırı bulunamadı']
  return cues.flatMap((c, i) => {
    const n = i + 1, out: string[] = []
    if (Number.isNaN(c.start) || Number.isNaN(c.end)) return [`${n}. satır: zaman okunamadı`]
    if (c.end <= c.start) out.push(`${n}. satır: bitiş başlangıçtan önce`)
    if (i && c.start < cues[i - 1].end) out.push(`${n}. satır: önceki satırla çakışıyor`)
    if (!c.text) out.push(`${n}. satır: metin boş`)
    else if (c.text.length / Math.max(c.end - c.start, 0.1) > 25) out.push(`${n}. satır: okunamayacak kadar hızlı`)
    return out
  })
}
