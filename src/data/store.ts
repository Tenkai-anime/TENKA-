import { initializeApp } from 'firebase/app'
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check'
import * as A from 'firebase/auth'
import * as F from 'firebase/firestore'
import type { Anime, Doc, Entry, Episode, Kind, Review, User, Profile, Collection, Ticket } from '../types.ts'

const env = import.meta.env
export const configured = !!env.VITE_FB_PROJECT_ID
const app = configured ? initializeApp({ apiKey: env.VITE_FB_API_KEY, authDomain: env.VITE_FB_AUTH_DOMAIN, projectId: env.VITE_FB_PROJECT_ID, appId: env.VITE_FB_APP_ID }) : null
if (app && env.VITE_APPCHECK_KEY) initializeAppCheck(app, { provider: new ReCaptchaV3Provider(env.VITE_APPCHECK_KEY), isTokenAutoRefreshEnabled: true })
const auth = () => { if (!app) throw new Error('Firebase henüz bağlanmadı.'); return A.getAuth(app) }
const db = () => { if (!app) throw new Error('Firebase henüz bağlanmadı.'); return F.getFirestore(app) }
const rows = (s: F.QuerySnapshot) => s.docs.map(d => ({ ...d.data(), id: d.id }) as Doc)

/** Oturumu ve rolü canlı izler: yetki değişince sayfa yenilemeden yansır. */
export function watchUser(cb: (u: User | null) => void) {
  if (!app) { cb(null); return () => {} }
  let stops: (() => void)[] = []
  const stop = () => { stops.forEach(s => s()); stops = [] }
  const unsubscribe = A.onAuthStateChanged(auth(), u => {
    stop()
    if (!u) return cb(null)
    const state: Record<string, any> = {}
    const emit = () => {
      if (Object.keys(state).length < 4) return
      cb({ uid: u.uid, email: u.email!, name: state.users?.name || u.displayName || u.email!.split('@')[0], admin: !!state.admins, mod: !!state.moderators, blocked: !!state.blocked })
    }
    stops = ['users', 'admins', 'moderators', 'blocked'].map(c => F.onSnapshot(F.doc(db(), c, u.uid),
      d => { state[c] = d.exists() ? d.data() : null; emit() },
      () => { state[c] = null; emit() }))
  })
  return () => { stop(); unsubscribe() }
}
export async function register(name: string, email: string, pass: string) {
  const c = await A.createUserWithEmailAndPassword(auth(), email, pass)
  await A.updateProfile(c.user, { displayName: name })
  await F.setDoc(F.doc(db(), 'users', c.user.uid), { name, email: c.user.email, createdAt: Date.now() })
  await A.sendEmailVerification(c.user)
}
export const login = (e: string, p: string) => A.signInWithEmailAndPassword(auth(), e, p)
export const logout = () => A.signOut(auth())
export const resetPassword = (e: string) => A.sendPasswordResetEmail(auth(), e)
export const getProfile = async (uid: string) => ((await F.getDoc(F.doc(db(), 'users', uid))).data() ?? {}) as Profile
export async function saveProfile(data: Profile) {
  const u = auth().currentUser!
  if (data.name) await A.updateProfile(u, { displayName: data.name })
  await F.setDoc(F.doc(db(), 'users', u.uid), { ...data, email: u.email }, { merge: true })
}
export const verified = () => !!auth().currentUser?.emailVerified
export const sendVerification = () => A.sendEmailVerification(auth().currentUser!)

export const collections = async (uid: string) => (rows(await F.getDocs(F.collection(db(), 'users', uid, 'collections'))) as unknown as Collection[]).sort((a, b) => a.at - b.at)
export const saveCollection = (uid: string, c: Collection) => F.setDoc(F.doc(db(), 'users', uid, 'collections', c.id), clean({ name: c.name, items: c.items, at: c.at }))
export const deleteCollection = (uid: string, id: string) => F.deleteDoc(F.doc(db(), 'users', uid, 'collections', id))

export const tickets = async (uid: string) => (rows(await F.getDocs(F.query(F.collection(db(), 'support'), F.where('uid', '==', uid), F.limit(50)))) as unknown as Ticket[]).sort((a, b) => b.at - a.at)
export async function library(uid: string, kind: Kind): Promise<Entry[]> {
  return (await F.getDocs(F.query(F.collection(db(), 'users', uid, kind), F.orderBy('at', 'desc'), F.limit(60)))).docs.map(d => d.data() as Entry)
}
/** Firestore tanımsız alanları reddeder; yazmadan önce bu alanlar çıkarılır. */
const clean = <T extends object>(o: T): T => JSON.parse(JSON.stringify(o))
export const saveEntry = (uid: string, kind: Kind, e: Entry) => F.setDoc(F.doc(db(), 'users', uid, kind, String(e.animeId)), clean(e))
export const removeEntry = (uid: string, kind: Kind, id: number) => F.deleteDoc(F.doc(db(), 'users', uid, kind, String(id)))
export const getEntry = async (uid: string, kind: Kind, id: number) => (await F.getDoc(F.doc(db(), 'users', uid, kind, String(id)))).data() as Entry | undefined

let cached: { at: number; list: Promise<Anime[]> } | null = null
/** Ziyaretçi kataloğu 5 dakika bellekte tutulur (ücretsiz okuma kotası için). */
export function catalog(all = false): Promise<Anime[]> {
  if (all) return fetchCatalog(true)
  if (!cached || Date.now() - cached.at > 300_000) { cached = { at: Date.now(), list: fetchCatalog(false) }; cached.list.catch(() => { cached = null }) }
  return cached.list
}
async function fetchCatalog(all: boolean): Promise<Anime[]> {
  if (!app) return []
  const c = F.collection(db(), 'anime')
  return (await F.getDocs(all ? F.query(c, F.limit(500)) : F.query(c, F.where('published', '==', true), F.limit(400)))).docs.map(d => d.data() as Anime)
}
export const getAnime = async (id: number) => app ? (await F.getDoc(F.doc(db(), 'anime', String(id)))).data() as Anime | undefined : undefined
export async function episodes(animeId: number, all = false): Promise<Episode[]> {
  if (!app) return []
  const c = F.collection(db(), 'anime', String(animeId), 'episodes')
  const s = await F.getDocs(all ? c : F.query(c, F.where('published', '==', true)))
  return s.docs.map(d => d.data() as Episode).sort((a, b) => a.number - b.number)
}
export async function list(name: string, order = 'at', max = 50): Promise<Doc[]> {
  if (!app) return []
  return rows(await F.getDocs(F.query(F.collection(db(), name), F.orderBy(order, 'desc'), F.limit(max))))
}
export const add = (name: string, data: object) => F.addDoc(F.collection(db(), name), data)
export const count = async (name: string) => (await F.getCountFromServer(F.collection(db(), name))).data().count

/** Yönetici işlemi: değişiklik ve denetim kaydı tek seferde yazılır. */
async function audited(action: string, apply: (b: F.WriteBatch) => void) {
  const b = F.writeBatch(db()); apply(b)
  b.set(F.doc(F.collection(db(), 'logs')), { action, by: auth().currentUser!.email, at: Date.now() })
  await b.commit()
}
export const put = (path: string, data: object, action: string) => audited(action, b => b.set(F.doc(db(), path), data, { merge: true }))
/** Moderatör de yapabilir (ör. destek yanıtı). Denetim kaydı yalnızca yönetici için yazılır; diğer roller için sessizce atlanır. */
export async function staffUpdate(path: string, data: object, action: string) {
  await F.setDoc(F.doc(db(), path), data, { merge: true })
  await F.addDoc(F.collection(db(), 'logs'), { action, by: auth().currentUser!.email, at: Date.now() }).catch(() => {})
}
export const remove = (path: string, action: string) => audited(action, b => b.delete(F.doc(db(), path)))
export const reportError = (message: string) => { if (app && auth().currentUser) add('errors', { message: message.slice(0, 500), page: location.pathname, at: Date.now() }).catch(() => {}) }

export async function rating(animeId: number, uid?: string) {
  if (!app) return { average: 0, count: 0, mine: 0 }
  // Her puan değeri ayrı sayılır: yalnızca eşitlik filtresi olduğu için ek dizin gerekmez.
  const scores = Array.from({ length: 10 }, (_, i) => i + 1)
  const [counts, mine] = await Promise.all([
    Promise.all(scores.map(n => F.getCountFromServer(F.query(F.collection(db(), 'ratings'), F.where('animeId', '==', animeId), F.where('score', '==', n))).then(s => s.data().count))),
    uid ? F.getDoc(F.doc(db(), 'ratings', `${animeId}_${uid}`)) : undefined])
  const count = counts.reduce((a, b) => a + b, 0)
  return { average: count ? counts.reduce((a, c, i) => a + c * (i + 1), 0) / count : 0, count, mine: (mine?.data()?.score ?? 0) as number }
}
export const rate = (animeId: number, uid: string, score: number) => F.setDoc(F.doc(db(), 'ratings', `${animeId}_${uid}`), { animeId, uid, score })
export async function reviews(animeId: number, uid?: string) {
  if (!app) return []
  const found = rows(await F.getDocs(F.query(F.collection(db(), 'reviews'), F.where('animeId', '==', animeId), F.limit(100)))) as unknown as Review[]
  return Promise.all(found.sort((a, b) => a.at - b.at).map(async r => {
    const likes = F.collection(db(), 'reviews', r.id, 'likes')
    const [n, mine] = await Promise.all([F.getCountFromServer(likes), uid ? F.getDoc(F.doc(likes, uid)) : undefined])
    return { ...r, likes: n.data().count, liked: !!mine?.exists() }
  }))
}
export const addReview = (r: Omit<Review, 'id'>) => add('reviews', r)
export const deleteReview = (id: string) => F.deleteDoc(F.doc(db(), 'reviews', id))
export const like = (id: string, uid: string, on: boolean) => on ? F.setDoc(F.doc(db(), 'reviews', id, 'likes', uid), { at: Date.now() }) : F.deleteDoc(F.doc(db(), 'reviews', id, 'likes', uid))
export const report = (r: Review, uid: string) => F.setDoc(F.doc(db(), 'reports', `${r.id}_${uid}`), { reviewId: r.id, uid, text: r.text, at: Date.now() })
export const dismiss = (path: string) => F.deleteDoc(F.doc(db(), path))

/** Onaylanmış toplu ekleme: anime ve bölümler 400'lük gruplar halinde yazılır. */
export async function importAnime(anime: Anime, eps: Episode[], action: string) {
  const writes: [string, object][] = [[`anime/${anime.id}`, anime], ...eps.map(e => [`anime/${anime.id}/episodes/${e.number}`, e] as [string, object])]
  for (let i = 0; i < writes.length; i += 400) await audited(action, b => writes.slice(i, i + 400).forEach(([p, d]) => b.set(F.doc(db(), p), d, { merge: true })))
  cached = null
}
