import { describe, expect, it } from 'vitest'
import { formatOf, splitSourceLine, validateNewSource } from '../src/lib/sources.ts'

describe('kaynak biçimi', () => {
  it('mp4 ve m3u8 tanınır', () => {
    expect(formatOf('https://cdn.example.com/a/ep1.mp4')).toBe('mp4')
    expect(formatOf('https://cdn.example.com/a/index.m3u8?token=1')).toBe('hls')
    expect(formatOf('https://example.com/watch?v=1')).toBeNull()
  })
  it('satır etiket ve adrese ayrılır', () => {
    expect(splitSourceLine('1080p | https://x.test/a.mp4')).toEqual({ label: '1080p', url: 'https://x.test/a.mp4' })
    expect(splitSourceLine('adres yok')).toBeNull()
  })
  it('geçerli mp4 ve hls kabul edilir', () => {
    expect(validateNewSource('https://x.test/a.mp4')).toEqual({ format: 'mp4' })
    expect(validateNewSource('https://x.test/a.m3u8')).toEqual({ format: 'hls' })
  })
  it('http, torrent, magnet, youtube ve desteklenmeyen biçimler reddedilir', () => {
    expect(validateNewSource('http://x.test/a.mp4')).toHaveProperty('error')
    expect(validateNewSource('magnet:?xt=urn:btih:abc')).toHaveProperty('error')
    expect(validateNewSource('https://x.test/a.torrent')).toHaveProperty('error')
    expect(validateNewSource('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toHaveProperty('error')
    expect(validateNewSource('https://x.test/page.html')).toHaveProperty('error')
  })
})
