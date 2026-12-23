// Bir hesaba Owner yetkisi verir. Yalnızca depo sahibi GitHub'dan elle çalıştırabilir.
import { initializeApp, cert } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT!)) })
const uid = (process.env.OWNER_UID ?? '').trim()
if (!/^[A-Za-z0-9]{20,128}$/.test(uid)) throw new Error('Geçerli bir UID girin.')
await getAuth().getUser(uid) // hesap yoksa burada durur
const ref = getFirestore().doc(`admins/${uid}`)
const before = (await ref.get()).exists
await ref.set({ owner: true, at: Date.now() }, { merge: true })
console.log(before ? 'Owner kaydı zaten vardı.' : 'Owner kaydı eklendi.')
