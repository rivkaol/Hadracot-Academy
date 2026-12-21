// Security guards that run before every build (Vercel too). Added 21.12.2026.
// If a change breaks member-data protection, the build fails and nothing goes live.
// Details: business-os/SECURITY.md and the security-audit skill.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const errors = []
const read = (p) => readFileSync(p, 'utf8')
const walk = (dir) =>
  existsSync(dir)
    ? readdirSync(dir).flatMap((n) => {
        const p = join(dir, n)
        return statSync(p).isDirectory() ? walk(p) : [p]
      })
    : []

const apiFiles = walk('api').filter((f) => f.endsWith('.js'))
for (const f of apiFiles) {
  const s = read(f)
  if (s.includes(".eq('password'")) errors.push(`${f}: member lookup by password/phone is not allowed`)
  if (/res\.json\([^)]*password/.test(s)) errors.push(`${f}: an API response must never contain a password`)
}
const hub = read('api/hub.js')
if (!hub.includes('checkCredential(user, email, password)')) errors.push('api/hub.js: member actions must use checkCredential')
if (!hub.includes('tooManyFails(')) errors.push('api/hub.js: login rate limit (tooManyFails) is missing')

const publicFiles = [...walk('src'), ...walk('public'), 'index.html'].filter(
  (f) => existsSync(f) && /\.(jsx?|tsx?|html|json|css)$/.test(f)
)
for (const f of publicFiles) {
  const s = read(f)
  if (/chat\.whatsapp\.com\/[A-Za-z0-9]{10,}/.test(s)) errors.push(`${f}: private group invite link in public code (serve it from the server)`)
  if (/service_role|SUPABASE_SERVICE_ROLE|sk-[A-Za-z0-9]{20,}/.test(s)) errors.push(`${f}: secret key in browser code`)
}

if (errors.length) {
  console.error('\nSECURITY GUARDS FAILED:\n- ' + errors.join('\n- ') + '\n')
  process.exit(1)
}
console.log(`security guards: OK (${apiFiles.length} api files, ${publicFiles.length} public files)`)
