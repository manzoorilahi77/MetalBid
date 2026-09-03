/* ---------------------------------------------------------------------------
   Builds seed-data/clean-dump.json — a store dump shaped exactly like
   store-dump.json, but holding only what an empty test environment needs:

     - eleven accounts (two buyers, two sellers, one of every staff role,
       plus the break-glass super admin)
     - the reference/configuration tables, kept verbatim from the real dump:
       terms sets, company bank accounts, the role and page registries, the
       category/UOM/yard masters, and the finance + withdrawal settings

   Everything transactional is empty: no catalogues, lots, bids, wallets
   ledgers, notifications, disputes, invoices or audit events. Buyers still get
   a wallet row at zero, because the buyer screens read a wallet rather than
   tolerating its absence.

   The nine staff/demo accounts reuse the IDs that the frontend's
   ROLE_DEMO_USER and DEMO_LOGINS maps hardcode (constants.ts), so the header
   role switcher and the sign-in page keep working with no frontend change.

   Feed the result to the seeder:

     node scripts/seed.mjs --source seed-data/clean-dump.json
--------------------------------------------------------------------------- */
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const dataDir = join(here, '..', 'seed-data')
const source = JSON.parse(readFileSync(join(dataDir, 'store-dump.json'), 'utf8'))

/* The accounts the frontend already knows by ID. Taken from the real dump so
   every field (avatar hue, bidder ID, join date) stays consistent with what the
   app expects rather than being invented here. */
const KEEP_USER_IDS = [
  'u-buyer-9', 'u-seller-8', 'u-field-3', 'u-exec-2', 'u-auction-3',
  'u-fin-3', 'u-sub-2', 'u-ceo-1', 'u-super-1',
]

const byId = Object.fromEntries(source.users.map((u) => [u.id, u]))
const missing = KEEP_USER_IDS.filter((id) => !byId[id])
if (missing.length) throw new Error(`store-dump.json has no user ${missing.join(', ')}`)

const joinedAt = byId['u-buyer-9'].joinedAt

/* The second buyer and second seller have no counterpart in the real dump, so
   they are built here — same shape, fresh IDs, nothing carried over. */
const secondPair = [
  {
    id: 'u-buyer-10', name: 'Test Buyer Two', firm: '', phone: '',
    email: 'buyer2@ferrobid.in', role: 'buyer', kycStatus: 'none',
    sellerVerified: false, standing: 'good', city: '', gstin: '',
    avatarHue: 172, joinedAt, bidderId: 'BTST2', sellerId: null,
  },
  {
    id: 'u-seller-9', name: 'Test Seller Two', firm: '', phone: '',
    email: 'seller2@ferrobid.in', role: 'seller', kycStatus: 'none',
    sellerVerified: false, standing: 'good', city: '', gstin: '',
    avatarHue: 320, joinedAt, bidderId: null, sellerId: 'STST2',
  },
]

const users = [...KEEP_USER_IDS.map((id) => byId[id]), ...secondPair]

/* One wallet per buyer, at zero. Sellers hold none in the real dump either. */
const wallets = users
  .filter((u) => u.role === 'buyer')
  .map((u) => ({ userId: u.id, balance: 0, emdLocked: 0, ledger: [] }))

/* Reference and configuration state, carried across untouched. Everything not
   listed here is emptied below. */
const CARRIED = [
  'termsSets', 'companyBankAccounts', 'roleRegistry', 'pageRegistry',
  'masterCategories', 'masterUoms', 'masterYards',
  'withdrawalWindow', 'financeConfig', 'ceoDelegation', 'testimonials',
]

/* Start from the real dump's own key set so a key added to the store later
   cannot be silently dropped from the clean dump — it arrives emptied. */
const clean = {}
for (const [key, value] of Object.entries(source)) {
  if (CARRIED.includes(key)) clean[key] = value
  else if (Array.isArray(value)) clean[key] = []
  else clean[key] = null
}

clean.users = users
clean.wallets = wallets
clean.sessionStatus = source.sessionStatus
clean.impersonatedBy = null
clean.termsAccepted = []
clean.lastWonLotId = null

writeFileSync(join(dataDir, 'clean-dump.json'), JSON.stringify(clean, null, 2))

const counts = Object.entries(clean)
  .filter(([, v]) => Array.isArray(v) && v.length)
  .map(([k, v]) => `${k}=${v.length}`)
console.log(`\nseed-data/clean-dump.json written`)
console.log(`  ${users.length} users:`)
for (const u of users) console.log(`    ${u.id.padEnd(14)} ${u.role.padEnd(16)} ${u.name}`)
console.log(`\n  non-empty collections: ${counts.join(' ')}`)
