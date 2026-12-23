// Yayın için web ayarlarını hazırlar. GitHub Variables doluysa onları kullanır; eksikse Firebase'den okur.
// Bu dört değer gizli değildir (sitenin kodunda zaten görünür). Gizli anahtar hiçbir yere yazılmaz.
import { execFileSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'

const FIELDS = { VITE_FB_API_KEY: 'apiKey', VITE_FB_AUTH_DOMAIN: 'authDomain', VITE_FB_PROJECT_ID: 'projectId', VITE_FB_APP_ID: 'appId' }
function fail(message: string): never { console.log(`::error::${message}`); process.exit(1) }

let account: any
try { account = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT ?? '') } catch { fail('FIREBASE_SERVICE_ACCOUNT secret boş veya geçerli JSON değil.') }
const project: string = process.env.VITE_FB_PROJECT_ID || account.project_id
if (!project) fail('Anahtar dosyasında project_id yok.')
if (project !== account.project_id) fail('VITE_FB_PROJECT_ID, gizli anahtarın projesiyle aynı değil.')

function firebase(...args: string[]): any {
  try { return JSON.parse(execFileSync('npx', ['firebase', ...args, '--project', project, '--json'], { encoding: 'utf8' })).result }
  catch (e: any) { fail(`Firebase komutu başarısız (${args[0]}): ${String(e.stdout || e.message).slice(0, 400).replaceAll('\n', ' ')}`) }
}

const values: Record<string, string> = {}
for (const name of Object.keys(FIELDS)) values[name] = process.env[name] ?? ''
values.VITE_FB_PROJECT_ID = project
if (Object.values(values).some(v => !v)) {
  let id = values.VITE_FB_APP_ID || firebase('apps:list', 'WEB')[0]?.appId
  if (!id) {
    if (process.env.DRY_RUN === 'true') fail('Firebase projesinde web uygulaması yok. Gerçek yayında otomatik oluşturulur.')
    id = firebase('apps:create', 'WEB', 'tenkai').appId
  }
  const config = firebase('apps:sdkconfig', 'WEB', id).sdkConfig
  for (const [name, key] of Object.entries(FIELDS)) values[name] ||= config?.[key] ?? ''
}
const missing = Object.keys(values).filter(n => !values[n])
if (missing.length) fail(`Eksik ayar: ${missing.join(', ')}`)
appendFileSync(process.env.GITHUB_ENV!, Object.entries(values).map(([n, v]) => `${n}=${v}\n`).join(''))
console.log(`Ayarlar hazır: ${project}`)
