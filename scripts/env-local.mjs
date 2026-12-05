// Writes .env.local from the running local Supabase stack. Keeps any values you already set.
import { execSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

const status = Object.fromEntries(
  execSync('npx supabase status -o env', { encoding: 'utf8' })
    .split('\n')
    .map((l) => l.match(/^(\w+)="?(.*?)"?$/))
    .filter(Boolean)
    .map((m) => [m[1], m[2]]),
)
const parse = (text) =>
  Object.fromEntries(text.split('\n').map((l) => l.match(/^([A-Z_]+)=(.*)$/)).filter(Boolean).map((m) => [m[1], m[2]]))

const example = parse(readFileSync('.env.example', 'utf8'))
const current = existsSync('.env.local') ? parse(readFileSync('.env.local', 'utf8')) : {}
const env = {
  ...example,
  ADMIN_EMAILS: 'admin@kocha.test',
  ...current,
  NEXT_PUBLIC_SUPABASE_URL: status.API_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: status.PUBLISHABLE_KEY,
  SUPABASE_SECRET_KEY: status.SECRET_KEY,
}
writeFileSync('.env.local', Object.entries(env).map(([k, v]) => `${k}=${v}`).join('\n') + '\n')
console.log('Wrote .env.local for the local Supabase stack.')
