/* Fails when a production bundle carries demo credentials (FB-006).

   Run after `npm run build`:   npm run check:bundle
   A demo build (VITE_DEMO=1) is allowed to contain them; this check is for the
   build that goes anywhere a customer can reach. */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dist = process.argv[2] ?? join(root, 'dist')

/* Strings that must never reach a customer's browser. Extend freely. */
const DENY = [
  'FerroBid@Dev2026',      // shared demo password
  'FamySys@123',           // break-glass password
  'super@gmail.com',       // break-glass account id
  'Quick demo access',     // the one-click role panel
]

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) yield* files(p)
    else if (/\.(js|mjs|css|html|map)$/.test(name)) yield p
  }
}

const hits = []
for (const file of files(dist)) {
  const text = readFileSync(file, 'utf8')
  for (const s of DENY) if (text.includes(s)) hits.push(`${file.slice(dist.length + 1)}: ${s}`)
}
if (hits.length) {
  console.error(`check-bundle-secrets: ${hits.length} forbidden string(s) in ${dist}`)
  for (const h of hits) console.error(`  ${h}`)
  process.exit(1)
}
console.log(`check-bundle-secrets: clean (${dist})`)
