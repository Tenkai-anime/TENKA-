import { useState, type FormEvent } from 'react'
import { State, useAsync, useUser } from '../components/ui.tsx'
import * as db from '../data/store.ts'
import { BulkAdd, Report } from './Studio.tsx'
import { fetchAnime } from '../lib/anilist.ts'
import { checkSubtitles, parseSubtitles, shift, toVtt } from '../lib/subtitles.ts'
import { safeUrl } from '../lib/logic.ts'
import { splitSourceLine, validateNewSource } from '../lib/sources.ts'
import { checkPlayable } from '../lib/sourceCheck.ts'
import type { Anime, Doc, Episode, Source } from '../types.ts'

const when = (t: number) => t ? new Date(t).toLocaleString('tr-TR') : ''
const fields = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string> }
function useAction() {
  const [msg, set] = useState('')
  const run = async (fn: () => Promise<unknown>, ok = 'Tamam.') => { set('Çalışıyor…'); try { await fn(); set(ok); return true } catch (e: any) { set(e.message); return false } }
  return { msg, run }
}
function Rows({ name, order = 'at', render, empty = 'Kayıt yok.' }: { name: string; order?: string; render: (d: Doc, reload: () => void) => React.ReactNode; empty?: string }) {
  const q = useAsync(() => db.list(name, order), [name])
  return <State q={q} empty={empty}><ul className="rows">{q.data?.map(d => <li key={d.id}>{render(d, q.reload)}</li>)}</ul></State>
}

function Catalog() {
  const q = useAsync(() => db.catalog(true), []), [found, setFound] = useState<Anime[]>([]), { msg, run } = useAction()
  const save = (a: Anime) => run(async () => { await db.put(`anime/${a.id}`, { ...a, published: a.published ?? false, addedAt: a.addedAt ?? Date.now() }, `Katalog: ${a.title}`); q.reload() })
  return <>
    <form className="chips" onSubmit={e => { const f = fields(e); run(async () => setFound(await fetchAnime({ search: f.q })), '') }}><input name="q" placeholder="AniList'te ara" required /><button className="btn">Ara</button></form>
    <ul className="rows">{found.map(a => <li key={a.id}>{a.title} ({a.year || '?'}) <button className="chip" disabled={q.data?.some(x => x.id === a.id)} onClick={() => save(a)}>{q.data?.some(x => x.id === a.id) ? 'Katalogda' : 'Ekle'}</button></li>)}</ul>
    <p>{msg}</p>
    <State q={q} empty="Katalog boş. Yukarıdan anime arayıp ekleyin."><ul className="rows">{q.data?.map(a => <li key={a.id}>{a.title}
      <button className={a.published ? 'chip on' : 'chip'} onClick={() => save({ ...a, published: !a.published })}>{a.published ? 'Yayında' : 'Taslak'}</button>
      <button className={a.locked ? 'chip on' : 'chip'} onClick={() => save({ ...a, locked: !a.locked })}>{a.locked ? 'AI güncellemesi kapalı' : 'AI günceller'}</button>
      <button className="chip" onClick={() => { const d = prompt('Açıklama', a.description); if (d !== null) save({ ...a, description: d, locked: true }) }}>Açıklama</button>
      <button className="chip" onClick={() => confirm(`${a.title} silinsin mi?`) && run(async () => { for (const e of await db.episodes(a.id, true)) await db.remove(`anime/${a.id}/episodes/${e.number}`, 'Bölüm silindi'); await db.remove(`anime/${a.id}`, `Silindi: ${a.title}`); await db.put(`removed/${a.id}`, { at: Date.now() }, 'AI bu animeyi yeniden eklemeyecek'); q.reload() })}>Sil</button>
    </li>)}</ul></State>
  </>
}

function sourcesInvalid(lines: string[]) {
  return lines.some(l => { const p = splitSourceLine(l); return !p || !p.label || !safeUrl(p.url) })
}

function Episodes() {
  const cat = useAsync(() => db.catalog(true), []), [id, setId] = useState(0), [edit, setEdit] = useState<Episode | null>(null)
  const eps = useAsync(async () => id ? db.episodes(id, true) : [], [id]), { msg, run } = useAction()
  const [vtt, setVtt] = useState(''), [problems, setProblems] = useState<string[]>([])
  const open = (e: Episode) => { setEdit(e); setVtt(e.subtitle ?? ''); setProblems([]) }
  const load = (text: string, by = 0) => { const cues = shift(parseSubtitles(text), by); setProblems(checkSubtitles(cues)); setVtt(toVtt(cues)) }
  const user = useUser()
  const submit = (e: FormEvent<HTMLFormElement>) => {
    const f = fields(e)
    const lines = f.sources.split('\n').map(l => l.trim()).filter(Boolean)
    run(async () => {
      if (!user) throw new Error('Oturum doğrulanamadı; kaynak kaydedilemiyor.')
      if (sourcesInvalid(lines)) throw new Error('Her satır "etiket | https://adres" biçiminde olmalı.')
      if (lines.length && !f.rights) throw new Error('Kaynak eklemek için yayın hakkını onaylayın.')
      // Mevcut, daha önce kontrol edilmiş kaynaklar korunur; yeni kaynaklar biçim ve oynatılabilirlik denetiminden geçer.
      const sources: Source[] = []
      for (const line of lines) {
        const parsed = splitSourceLine(line)!
        const old = edit?.sources.find(s => s.url === parsed.url && s.label === parsed.label)
        // Eski kayıtlar (checkedAt yok, YouTube veya farklı biçim) bozuk değilse olduğu gibi korunur.
        if (old && old.status !== 'broken') { sources.push(old); continue }
        const v = validateNewSource(parsed.url)
        if ('error' in v) throw new Error(`"${parsed.label}": ${v.error}`)
        const c = await checkPlayable(parsed.url, v.format)
        if (!c.ok) throw new Error(`"${parsed.label}" oynatılamadı: ${c.reason}. Kaydedilmedi.`)
        sources.push({ label: parsed.label, url: parsed.url, type: 'file', format: v.format, status: 'ok', checkedAt: Date.now(), rightsBy: user.uid, rightsAt: Date.now() })
      }
      if (vtt && checkSubtitles(parseSubtitles(vtt)).some(p => /okunamadı|önce|bulunamadı/.test(p))) throw new Error('Altyazıda zaman hatası var.')
      if (vtt.length > 500_000) throw new Error('Altyazı çok büyük.')
      const n = Number(f.number)
      await db.put(`anime/${id}/episodes/${n}`, { number: n, title: f.title, airDate: f.airDate, sources, subtitle: vtt, published: !!f.published }, `Bölüm ${id}/${n}`)
      eps.reload(); setEdit(null)
    })
  }
  return <>
    <select aria-label="Anime" value={id} onChange={e => { setId(Number(e.target.value)); setEdit(null) }}><option value={0}>Anime seçin</option>{cat.data?.map(a => <option key={a.id} value={a.id}>{a.title}</option>)}</select>
    {!!id && <><ul className="rows">{eps.data?.map(e => <li key={e.number}>{e.number}. {e.title} · {e.sources.length} kaynak · {e.subtitle ? 'altyazılı' : 'altyazısız'} · {e.published ? 'yayında' : 'taslak'} <button className="chip" onClick={() => open(e)}>Düzenle</button><button className="chip" onClick={() => confirm('Bölüm silinsin mi?') && run(async () => { await db.remove(`anime/${id}/episodes/${e.number}`, `Bölüm silindi ${id}/${e.number}`); eps.reload() })}>Sil</button></li>)}</ul>
      <button className="chip" onClick={() => open({ number: (eps.data?.at(-1)?.number ?? 0) + 1, title: '', sources: [], published: false })}>+ Yeni bölüm</button></>}
    {edit && <form className="box wide" key={`${id}-${edit.number}`} onSubmit={submit}>
      <label>Bölüm no<input name="number" type="number" min={1} step={1} defaultValue={edit.number} required /></label>
      <label>Başlık<input name="title" defaultValue={edit.title} /></label>
      <label>Yayın tarihi<input name="airDate" type="date" defaultValue={edit.airDate} /></label>
      <label>Video kaynakları (her satır: etiket | https://adres)<textarea name="sources" rows={3} defaultValue={edit.sources.map(s => `${s.label} | ${s.url}`).join('\n')} placeholder="1080p | https://…" /></label>
      <label><input type="checkbox" name="rights" defaultChecked={!!edit.sources.length} /> Bu videoları yayınlama hakkım var</label>
      <label>Türkçe altyazı (SRT veya VTT dosyası)<input type="file" accept=".srt,.vtt" onChange={async e => { const f = e.target.files?.[0]; if (f) load(await f.text()) }} /></label>
      {vtt && <><div className="chips">{[-1, -0.25, 0.25, 1].map(s => <button type="button" className="chip" key={s} onClick={() => load(vtt, s)}>{s > 0 ? '+' : ''}{s} sn</button>)}<button type="button" className="chip" onClick={() => { setVtt(''); setProblems([]) }}>Kaldır</button></div>
        <textarea aria-label="Altyazı metni" rows={8} value={vtt} onChange={e => setVtt(e.target.value)} /></>}
      {!!problems.length && <ul className="error">{problems.slice(0, 10).map(p => <li key={p}>{p}</li>)}</ul>}
      <label><input type="checkbox" name="published" defaultChecked={edit.published} /> Yayında</label>
      <button className="btn">Kaydet</button>
    </form>}
    <p>{msg}</p>
  </>
}

function Users() {
  const blocked = useAsync(() => db.list('blocked'), []), mods = useAsync(() => db.list('moderators'), []), { msg, run } = useAction()
  const isMod = (id: string) => mods.data?.some(b => b.id === id)
  const is = (id: string) => blocked.data?.some(b => b.id === id)
  return <><p>{msg}</p><Rows name="users" order="createdAt" render={u => <>{u.name} · {u.email}
    <button className={is(u.id) ? 'chip on' : 'chip'} onClick={() => run(async () => { is(u.id) ? await db.remove(`blocked/${u.id}`, `Engel kaldırıldı: ${u.email}`) : await db.put(`blocked/${u.id}`, { at: Date.now() }, `Engellendi: ${u.email}`); blocked.reload() })}>{is(u.id) ? 'Engeli kaldır' : 'Engelle'}</button>
    <button className={isMod(u.id) ? 'chip on' : 'chip'} onClick={() => run(async () => { isMod(u.id) ? await db.remove(`moderators/${u.id}`, `Moderatörlük alındı: ${u.email}`) : await db.put(`moderators/${u.id}`, { at: Date.now() }, `Moderatör: ${u.email}`); mods.reload() })}>{isMod(u.id) ? 'Moderatörlüğü al' : 'Moderatör yap'}</button></>} /></>
}

const COMMANDS = ['Güncelleme yap', 'Hataları düzelt', 'Yeni özellik ekle', 'Performansı artır', 'Güvenlik kontrolü yap', 'Sistemi analiz et']
function Commands() {
  const q = useAsync(() => db.list('commands'), []), { msg, run } = useAction()
  return <><p className="muted">Komutlar kayda alınır; kendiliğinden kod değiştirmez. Claude ile bir oturum açıp komutu iletin, değişiklik testten geçtikten sonra yayını siz onaylayın.</p>
    <form className="box wide" onSubmit={e => { const f = fields(e), el = e.currentTarget; run(async () => { await db.add('commands', { command: f.command, detail: f.detail, status: 'bekliyor', at: Date.now() }); el.reset(); q.reload() }, 'Kaydedildi.') }}>
      <label>Komut<select name="command">{COMMANDS.map(c => <option key={c}>{c}</option>)}</select></label>
      <label>Ayrıntı<textarea name="detail" rows={3} /></label><button className="btn">Komutu kaydet</button><p>{msg}</p></form>
    <State q={q} empty="Komut yok."><ul className="rows">{q.data?.map(c => <li key={c.id}>{when(c.at)} · <b>{c.command}</b> {c.detail} · {c.status}
      {c.status === 'bekliyor' && ['tamamlandı', 'iptal'].map(s => <button key={s} className="chip" onClick={() => run(async () => { await db.put(`commands/${c.id}`, { status: s }, `Komut ${s}`); q.reload() })}>{s}</button>)}</li>)}</ul></State></>
}

function Status() {
  const q = useAsync(async () => Promise.all(['users', 'anime', 'support', 'errors', 'tasks'].map(async n => [n, await db.count(n)] as const)), [])
  const names: Record<string, string> = { users: 'Kullanıcı', anime: 'Anime', support: 'Destek mesajı', errors: 'Sistem hatası', tasks: 'Başarısız görev' }
  return <><State q={q}><div className="stats">{q.data?.map(([n, c]) => <div key={n}><b>{c}</b>{names[n]}</div>)}</div></State>
    <h3>Son AI çalışmaları</h3><Rows name="runs" empty="Tarama henüz çalışmadı." render={r => <>{when(r.at)} · {r.ok ? 'başarılı' : 'hatalı'} · {r.updated} güncellendi, {r.newEpisodes} yeni bölüm, {r.added} yeni anime · ≈{r.reads} okuma / {r.writes} yazma</>} />
    <h3>Günlük ücretsiz sınırlar</h3><p>Firestore: 50.000 okuma, 20.000 yazma · Hosting: 360 MB aktarım. Gerçek kullanım <a href="https://console.firebase.google.com" target="_blank" rel="noreferrer">Firebase konsolunda</a> görünür.</p></>
}

const Reports = () => <Rows name="reports" empty="Bildirilen yorum yok." render={(r, reload) => <>{when(r.at)} · “{r.text}”
  <button className="chip" onClick={async () => { await db.deleteReview(r.reviewId); await db.dismiss(`reports/${r.id}`); reload() }}>Yorumu sil</button>
  <button className="chip" onClick={async () => { await db.dismiss(`reports/${r.id}`); reload() }}>Bildirimi kapat</button></>} />
const TABS: Record<string, () => React.ReactNode> = {
  'Durum': () => <Status />, 'Toplu Ekle': () => <BulkAdd />, 'Eksik Raporu': () => <Report />, 'Katalog': () => <Catalog />, 'Bölüm / Video / Altyazı': () => <Episodes />, 'Kullanıcılar': () => <Users />,
  'Komutlar': () => <Commands />,
  'Moderasyon': () => <Reports />,
  'Başarısız görevler': () => <Rows name="tasks" render={t => <>{t.id} · {t.error} · {t.attempts} deneme · {when(t.at)}</>} />,
  'Hatalar': () => <Rows name="errors" render={e => <>{when(e.at)} · {e.page} · {e.message}</>} />,
  'Destek': () => <Rows name="support" render={(s, reload) => <>{when(s.at)} · {s.email} · <b>{s.category ?? 'Genel'}</b> · {s.status ?? 'açık'}<span className="full">{s.message}</span>{s.reply && <span className="full muted">Yanıt: {s.reply}</span>}
    <button className="chip" onClick={async () => { const reply = prompt('Yanıtın', s.reply ?? '')?.trim(); if (reply) { await db.staffUpdate(`support/${s.id}`, { reply, status: 'yanıtlandı' }, `Destek yanıtı: ${s.email}`); reload() } }}>Yanıtla</button>
    <button className="chip" onClick={async () => { await db.staffUpdate(`support/${s.id}`, { status: 'kapalı' }, `Destek kapatıldı: ${s.email}`); reload() }}>Kapat</button></>} />,
  'Duyuru': () => <Announce />,
  'Sürümler': () => <><p className="muted">Geri almak için GitHub'da "Yayınla" iş akışını eski sürümün kimliğiyle çalıştırın.</p><Rows name="releases" empty="Henüz yayın yok." render={r => <details><summary>{when(r.at)} · {String(r.commit).slice(0, 7)} · {r.message} · testler: {r.tests}</summary><pre>{r.files}</pre></details>} /></>,
  'İşlem kaydı': () => <Rows name="logs" render={l => <>{when(l.at)} · {l.by} · {l.action}</>} />
}
function Announce() {
  const { msg, run } = useAction(), [v, setV] = useState(0)
  return <><form className="box wide" onSubmit={e => { const f = fields(e); run(async () => { await db.put(`announcements/${Date.now()}`, { ...f, at: Date.now() }, 'Duyuru'); setV(v + 1) }, 'Yayınlandı.') }}>
    <label>Başlık<input name="title" required /></label><label>Metin<textarea name="body" required /></label><button className="btn">Yayınla</button><p>{msg}</p></form>
    <Rows key={v} name="announcements" render={(a, reload) => <>{a.title}<button className="chip" onClick={() => run(async () => { await db.remove(`announcements/${a.id}`, 'Duyuru silindi'); reload() })}>Sil</button></>} /></>
}
export default function Control() {
  const user = useUser()
  const names = user?.admin ? Object.keys(TABS) : ['Moderasyon', 'Destek']
  const [tab, setTab] = useState(names[0])
  return <><h1>{user?.admin ? 'TENKAİ AI — İçerik Stüdyosu' : 'Moderasyon'}</h1><div className="console"><nav aria-label="Panel bölümleri">{names.map(t => <button key={t} className={t === tab ? 'chip on' : 'chip'} onClick={() => setTab(t)}>{t}</button>)}</nav><section className="panel" key={tab}><h2>{tab}</h2>{TABS[tab]()}</section></div></>
}
