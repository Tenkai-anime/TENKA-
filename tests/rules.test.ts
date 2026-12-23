import { readFileSync } from 'node:fs'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { collection, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore'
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
  it('yönetici yazar ama işlem kaydını değiştiremez', async () => {
    await assertSucceeds(setDoc(doc(as('boss'), 'anime/3'), { published: true }))
    await assertFails(updateDoc(doc(as('boss'), 'logs/a'), { action: 'y' }))
  })
})
