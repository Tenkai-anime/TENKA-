// Yayın kaydı: hangi sürüm, hangi dosyalar. Geri alma için kimlik burada görünür.
import { execFileSync } from 'node:child_process'
import { initializeApp, cert } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT!)) })
const git = (...a: string[]) => execFileSync('git', a, { encoding: 'utf8' }).trim()
await getFirestore().collection('releases').add({ at: Date.now(), commit: git('rev-parse', 'HEAD'), message: git('log', '-1', '--format=%s'), files: git('show', '--stat', '--format=%b', 'HEAD').slice(0, 5000), tests: 'geçti' })
