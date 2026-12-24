import { describe, expect, it } from 'vitest'
import { airedCount, missingEpisodes, retry, safeUrl, youtubeId } from '../src/lib/logic.ts'
import { checkSubtitles, parseSubtitles, shift, toVtt } from '../src/lib/subtitles.ts'
import { mapMedia } from '../src/lib/anilist.ts'

const srt = '\uFEFF1\r\n00:00:01,000 --> 00:00:02,500\r\nMerhaba\r\n\r\n2\r\n00:00:03,000 --> 00:00:04,000\r\nDünya\r\n'
describe('altyazı', () => {
  it('SRT okur ve VTT üretir', () => {
    const cues = parseSubtitles(srt)
    expect(cues).toEqual([{ start: 1, end: 2.5, text: 'Merhaba' }, { start: 3, end: 4, text: 'Dünya' }])
    expect(parseSubtitles(toVtt(cues))).toEqual(cues)
    expect(checkSubtitles(cues)).toEqual([])
  })
  it('kaydırır, sıfırın altına inmez', () => expect(shift(parseSubtitles(srt), -2)[0]).toMatchObject({ start: 0, end: 0.5 }))
  it('çakışma ve boş dosyayı bildirir', () => {
    expect(checkSubtitles([{ start: 1, end: 3, text: 'a' }, { start: 2, end: 4, text: 'b' }])[0]).toContain('çakışıyor')
    expect(checkSubtitles([])).toHaveLength(1)
  })
})
describe('katalog', () => {
  it('yayınlanmış bölüm sayısı', () => {
    expect(airedCount({ status: 'RELEASING', nextEpisode: 8, episodes: 12 })).toBe(7)
    expect(airedCount({ status: 'FINISHED', episodes: 12 })).toBe(12)
    expect(airedCount({ status: 'NOT_YET_RELEASED', episodes: 12 })).toBe(0)
  })
  it('tekrar eden bölüm üretmez', () => expect(missingEpisodes(4, [1, 3])).toEqual([2, 4]))
  it('AniList kaydını dönüştürür', () => {
    const a = mapMedia({ id: 1, title: { romaji: 'R' }, averageScore: 85, description: '<b>x</b>', relations: { edges: [{ relationType: 'SEQUEL', node: { id: 2, type: 'ANIME', title: { romaji: 'S' } } }, { relationType: 'ADAPTATION', node: { id: 3, type: 'MANGA', title: {} } }] } })
    expect(a).toMatchObject({ title: 'R', score: 8.5, description: 'x', related: [{ id: 2, title: 'S', relation: 'SEQUEL' }] })
  })
})
describe('güvenlik ve dayanıklılık', () => {
  it('yalnızca https', () => { expect(safeUrl('https://a.com/v.mp4')).toBe(true); expect(safeUrl('javascript:alert(1)')).toBe(false) })
  it('YouTube kimliği', () => { expect(youtubeId('https://youtu.be/abcdefghijk')).toBe('abcdefghijk'); expect(youtubeId('https://evil.com/x')).toBe(null) })
  it('yeniden dener', async () => { let n = 0; expect(await retry(async () => { if (++n < 3) throw 1; return n }, 3, 1)).toBe(3) })
})

import { episodeNumber, mergeAnime, planEpisodes, status } from '../src/lib/importer.ts'
import { usable } from '../src/lib/logic.ts'
const anime = { id: 1, title: 'X', cover: 'c', description: 'd', genres: ['Action'], year: 2020, status: 'FINISHED', episodes: 2, official: [{ title: 'Episode 1 - Başlangıç', thumbnail: 'https://i/1.jpg', url: 'http://site.com/1', site: 'Crunchyroll' }] }
describe('içerik ekleme', () => {
  it('bölüm numarasını okur', () => { expect(episodeNumber('Show Episode 07 [English Sub]')).toBe(7); expect(episodeNumber('Fragman 2024')).toBe(0); expect(episodeNumber('Dizi 12. Bölüm')).toBe(12) })
  it('kayıtlı posteri ve kilitli açıklamayı korur', () => {
    const merged = mergeAnime({ ...anime, cover: 'yeni', description: 'yeni' }, { ...anime, cover: 'eski', description: 'elle', addedAt: 5 }, 9)
    expect(merged).toMatchObject({ cover: 'eski', description: 'elle', addedAt: 5 })
    expect(mergeAnime(anime, undefined, 9)).not.toHaveProperty('official')
  })
  it('bölümleri kurar, videoya dokunmaz, ikinci kez yazmaz', () => {
    const first = planEpisodes(anime, [{ number: 2, title: 'İki', airDate: '2020-01-02' }], [])
    expect(first).toMatchObject([{ number: 1, title: 'Başlangıç', watchUrl: 'https://site.com/1' }, { number: 2, title: 'İki', sources: [] }])
    expect(planEpisodes(anime, [], first)).toEqual([])
    const withVideo = { ...first[1], title: '', sources: [{ label: 'a', type: 'file' as const, url: 'https://a/v' }] }
    expect(planEpisodes(anime, [{ number: 2, title: 'İki', airDate: '' }], [first[0], withVideo])[0].sources).toHaveLength(1)
    expect(status(anime, first)).toMatchObject({ info: true, episodes: true, verified: 0, links: 0 })
  })
})

describe('torrent ve magnet kaynakları oynatılamaz', () => {
  it('torrent, magnet ve nyaa kaynaklarını kabul etmez; gerçek video kaynağını kabul eder', () => {
    const list = [
      { url: 'https://nyaa.si/download/123.torrent', label: 'T' },
      { url: 'magnet:?xt=urn:btih:abc', label: 'M' },
      { url: 'https://nyaa.si/view/123', label: 'N', provider: 'nyaa' },
      { url: 'https://cdn.example.com/ep1.mp4', label: 'V' },
      { url: 'https://www.youtube.com/watch?v=abcdefghijk', label: 'Y', provider: 'YouTube' },
    ]
    expect(usable(list).map(s => s.label)).toEqual(['V', 'Y'])
  })
  it('kırık kaynağı ve http adresini kabul etmez', () => {
    expect(usable([{ url: 'https://a.example/v.mp4', status: 'broken' }, { url: 'http://a.example/v.mp4' }])).toHaveLength(0)
  })
})
