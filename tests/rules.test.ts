import { readFileSync } from 'node:fs'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore'
import { afterAll, beforeAll, describe, it } from 'vitest'

let env: RulesTestEnvironment
const as = (uid: string) => env.authenticatedContext(uid, { email: `${uid}@x.com` }).firestore()
const guest = () => env.unauthenticatedContext().firestore()
beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-tenkai', firestore: { rules: readFileSync('firestore.rules', 'utf8') } })
  await env.withSecurityRulesDisabled(async c => {
    const db = c.firestore()
    await setDoc(doc(db, 'admins/boss'), {}); await setDoc(doc(db, 'blocked/bad'), {})
    await setDoc(doc(db, 'anime/1'), { published: true }); await setDoc(doc(db, 'anime/2'), { published: false })
    await setDoc(doc(db, 'logs/a'), { action: 'x' })
  })
})
afterAll(() => env.cleanup())
const profile = (uid: string) => ({ name: uid, email: `${uid}@x.com`, createdAt: 1 })
describe('güvenlik kuralları', () => {
  it('ziyaretçi yalnızca yayındakini görür', async () => {
    await assertSucceeds(getDocs(query(collection(guest(), 'anime'), where('published', '==', true))))
    await assertFails(getDoc(doc(guest(), 'anime/2')))
    await assertFails(setDoc(doc(guest(), 'anime/3'), { published: true }))
  })
  it('üye kendini yönetici yapamaz, katalog yazamaz', async () => {
    await assertFails(setDoc(doc(as('ali'), 'admins/ali'), {}))
    await assertFails(setDoc(doc(as('ali'), 'anime/1'), { published: false }))
    await assertFails(getDocs(collection(as('ali'), 'users')))
    await assertFails(getDocs(collection(as('ali'), 'commands')))
  })
  it('üye yalnızca kendi verisine erişir', async () => {
    await assertSucceeds(setDoc(doc(as('ali'), 'users/ali'), profile('ali')))
    await assertFails(setDoc(doc(as('ali'), 'users/veli'), profile('veli')))
    await assertSucceeds(setDoc(doc(as('ali'), 'users/ali/favorites/1'), { animeId: 1, title: 't', cover: '', at: 1 }))
    await assertFails(getDoc(doc(as('veli'), 'users/ali/favorites/1')))
  })
  it('engelli üye yazamaz', async () => { await assertFails(setDoc(doc(as('bad'), 'users/bad'), profile('bad'))) })
  it('puan: kendi adına, 1-10, tek kayıt', async () => {
    await assertSucceeds(setDoc(doc(as('ali'), 'ratings/1_ali'), { animeId: 1, uid: 'ali', score: 9 }))
    await assertFails(setDoc(doc(as('ali'), 'ratings/1_ali'), { animeId: 1, uid: 'ali', score: 11 }))
    await assertFails(setDoc(doc(as('ali'), 'ratings/1_veli'), { animeId: 1, uid: 'veli', score: 5 }))
    await assertFails(setDoc(doc(as('ali'), 'ratings/x'), { animeId: 1, uid: 'ali', score: 5 }))
  })
  it('yorum: başkasının adıyla yazılamaz, silmek sahibine veya görevliye', async () => {
    const r = { animeId: 1, uid: 'ali', name: 'ali', text: 'güzel', parent: '', at: 1 }
    await assertSucceeds(setDoc(doc(as('ali'), 'reviews/r1'), r))
    await assertFails(setDoc(doc(as('ali'), 'reviews/r2'), { ...r, name: 'TENKAİ' }))
    await assertFails(deleteDoc(doc(as('veli'), 'reviews/r1')))
    await assertFails(setDoc(doc(as('veli'), 'reviews/r1/likes/ali'), { at: 1 }))
    await assertFails(setDoc(doc(as('ali'), 'moderators/ali'), {}))
    await assertSucceeds(setDoc(doc(as('boss'), 'moderators/mod'), {}))
    await assertFails(setDoc(doc(as('mod'), 'anime/9'), { published: true }))
    await assertSucceeds(deleteDoc(doc(as('mod'), 'reviews/r1')))
  })
  it('destek: üye kendi talebini görür, yanıtı yalnızca görevli yazar', async () => {
    const m = { uid: 'ali', email: 'ali@x.com', category: 'Video', message: 'açılmıyor', status: 'açık', at: 1 }
    await assertSucceeds(setDoc(doc(as('ali'), 'support/s1'), m))
    await assertSucceeds(getDocs(query(collection(as('ali'), 'support'), where('uid', '==', 'ali'))))
    await assertFails(getDoc(doc(as('veli'), 'support/s1')))
    await assertFails(updateDoc(doc(as('ali'), 'support/s1'), { reply: 'sahte' }))
    await assertSucceeds(updateDoc(doc(as('boss'), 'support/s1'), { reply: 'bakıyoruz', status: 'yanıtlandı' }))
  })
  it('profil ve koleksiyon yalnızca sahibine; görsel yalnızca AniList', async () => {
    await assertSucceeds(setDoc(doc(as('ali'), 'users/ali'), { ...profile('ali'), bio: 'merhaba', avatar: 'https://s4.anilist.co/a.jpg' }))
    await assertFails(setDoc(doc(as('ali'), 'users/ali'), { ...profile('ali'), avatar: 'https://evil.com/a.jpg' }))
    await assertSucceeds(setDoc(doc(as('ali'), 'users/ali/collections/c1'), { name: 'Favori dövüşler', items: [], at: 1 }))
    await assertFails(getDoc(doc(as('veli'), 'users/ali/collections/c1')))
  })
  it('yönetici yazar ama işlem kaydını değiştiremez', async () => {
    await assertSucceeds(setDoc(doc(as('boss'), 'anime/3'), { published: true }))
    await assertFails(updateDoc(doc(as('boss'), 'logs/a'), { action: 'y' }))
  })
})
