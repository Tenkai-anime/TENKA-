// Güvenlik kurallarını doğrudan yükler (firebase-tools'un ek izin isteyen API kontrolü olmadan).
import { readFileSync } from 'node:fs'
import { initializeApp, cert } from 'firebase-admin/app'
import { getSecurityRules } from 'firebase-admin/security-rules'
initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT!)) })
await getSecurityRules().releaseFirestoreRulesetFromSource(readFileSync('firestore.rules', 'utf8'))
console.log('Güvenlik kuralları yüklendi')
