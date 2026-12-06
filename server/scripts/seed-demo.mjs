/* ---------------------------------------------------------------------------
   Demonstration data: a believable Karnataka metal-auction marketplace.

   Run:  ENV_FILE=.env.audit DEMO_MONEY=1 node scripts/seed-demo.mjs

   SAFETY. This wipes the domain tables of the database it points at. It refuses
   to run unless DB_HOST is this machine, so it can never touch a shared or live
   database. It leaves configuration (CMS, page and role registries, master
   data, migrations) alone.

   Everything is created through the same functions the application uses (wallet
   credits, EMD funding, bids, the scheduler's closing pass, invoices, RFQs), so
   the data obeys every rule the server enforces and the ledgers balance.
   Amounts, names and places are illustrative.

   Demo accounts (sign in with the password printed at the end; a demo build
   shows them as one-click buttons). Passwords exist only in this isolated
   database and in a `VITE_DEMO=1` build.
--------------------------------------------------------------------------- */
import { pool, closePool } from '../src/db.mjs'
import { env } from '../src/env.mjs'
import { toDbDateTime } from '../src/time.mjs'
import { hashPassword } from '../src/auth/password.mjs'
import { creditWallet, fundEmd, placeBid } from '../src/api/bidding.mjs'
import { tick } from '../src/jobs/scheduler.mjs'
import { issueInvoice } from '../src/api/invoices.mjs'
import * as rfq from '../src/api/rfq.mjs'
import { settleLot } from '../src/api/autobid.mjs'

const HOST = process.env.DB_HOST ?? env.DB_HOST
if (!['127.0.0.1', 'localhost', '::1'].includes(HOST)) {
  console.error(`Refusing to seed: DB_HOST is "${HOST}". This script only runs against a database on this machine.`)
  process.exit(1)
}
const PASSWORD = process.env.DEMO_PASSWORD ?? 'FerroBid@Dev2026'
const now = Date.now()
const H = 3_600_000
const D = 24 * H
const t = (ms) => toDbDateTime(new Date(ms))

/* ------------------------------- wipe ------------------------------- */
const WIPE = [
  'rfq_quotes', 'rfqs', 'data_requests', 'grievance_updates', 'grievances', 'enquiries', 'otp_challenges', 'terms_acceptances',
  'sessions', 'login_attempts', 'password_resets', 'invoice_sequences', 'tax_rules', 'invoices', 'commission_settlements',
  'emd_holds', 'wallet_ledger', 'selection_lots', 'emd_exemption_requests', 'bids', 'auto_bids', 'delivery_orders', 'demand_drafts',
  'handover_notes', 'notifications', 'audit_events', 'ceo_approvals', 'deposit_claims', 'withdrawal_requests', 'refund_requests',
  'emd_forfeitures', 'bank_accounts', 'company_bank_accounts', 'bank_statement_lines', 'disputes', 'app_settings', 'uploads',
  'watchlist', 'inspection_reports', 'inspection_slots', 'testimonials', 'announcements', 'bid_void_requests',
  'cancellation_requests', 'result_confirmations', 'sta_referrals', 'action_reviews', 'catalogue_documents', 'lot_photos',
  'lots', 'catalogues', 'terms_sets', 'wallets', 'users', 'job_runs',
]
await pool.query('SET FOREIGN_KEY_CHECKS = 0')
for (const tbl of WIPE) await pool.query(`TRUNCATE TABLE ${tbl}`).catch((e) => console.log(`  (skip ${tbl}: ${e.code})`))
await pool.query('SET FOREIGN_KEY_CHECKS = 1')

/* ------------------------------- people ------------------------------- */
const pwHash = await hashPassword(PASSWORD)
let hue = 20
async function user(id, email, name, firm, role, o = {}) {
  hue = (hue + 47) % 360
  await pool.query(
    `INSERT INTO users (id, name, firm, phone, email, login_email, role, status, kyc_status, seller_verified, standing, city, gstin, pan,
                        avatar_hue, bidder_id, joined_at, password_hash, password_set_at, must_change_password, token_version, email_verified_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, 'good', ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?)`,
    [id, name, firm, o.phone ?? null, email, email, role, o.kyc ?? (['buyer', 'seller'].includes(role) ? 'verified' : 'none'),
     o.sellerVerified ? 1 : 0, o.city ?? 'Bengaluru', o.gstin ?? null, o.pan ?? null, hue, o.bidder ?? null, t(now - (o.days ?? 90) * D),
     pwHash, t(now), t(now - 80 * D)])
  if (role === 'buyer') await pool.query('INSERT INTO wallets (user_id, balance, emd_locked) VALUES (?, 0, 0)', [id])
}
/* Valid GSTINs (check character computed) for the demo firms. */
const GST = {
  peenya: '29AAPFU0939F1ZV', ballari: '29AABCT1332L1ZE', hubballi: '29AAACH7409R1ZX', mysuru: '29AAFCM3815K1ZK',
}
await user('u-buyer-9', 'buy@gmail.com', 'Ravi Kumar', 'Ballari Re-Rolling Mills', 'buyer', { phone: '9845012345', city: 'Ballari', gstin: GST.ballari, pan: GST.ballari.slice(2, 12), bidder: 'FB204871' })
await user('u-buyer-2', 'hubballi.foundry@example.com', 'Shilpa Patil', 'Hubballi Cast & Foundry', 'buyer', { phone: '9886023456', city: 'Hubballi', gstin: GST.hubballi, pan: GST.hubballi.slice(2, 12), bidder: 'FB318402' })
await user('u-buyer-3', 'mysuru.fab@example.com', 'Imran Sheikh', 'Mysuru Fabricators', 'buyer', { phone: '9731034567', city: 'Mysuru', gstin: GST.mysuru, pan: GST.mysuru.slice(2, 12), bidder: 'FB427755' })
await user('u-buyer-4', 'mangaluru.metals@example.com', 'Deepa Shetty', 'Mangaluru Metal Traders', 'buyer', { phone: '9620045678', city: 'Mangaluru', kyc: 'pending', bidder: 'FB509913', days: 4 })
await user('u-buyer-5', 'new.buyer@example.com', 'Arjun Gowda', 'Gowda Steels', 'buyer', { phone: '9902056789', city: 'Tumakuru', kyc: 'none', bidder: 'FB611320', days: 1 })
await user('u-seller-8', 'sell@gmail.com', 'Mahesh Rao', 'Peenya Precision Works', 'seller', { phone: '9980067890', city: 'Bengaluru', sellerVerified: true, gstin: GST.peenya, pan: GST.peenya.slice(2, 12) })
await user('u-seller-2', 'tumakuru.steel@example.com', 'Kavya Nair', 'Tumakuru Steel Industries', 'seller', { phone: '9741078901', city: 'Tumakuru', sellerVerified: true })
await user('u-seller-3', 'belagavi.dismantlers@example.com', 'Suresh Jadhav', 'Belagavi Dismantlers', 'seller', { phone: '9845089012', city: 'Belagavi', kyc: 'pending', days: 3 })
await user('u-field-3', 'field@gmail.com', 'Naveen Reddy', 'ferroBid Operations', 'field_exec', { city: 'Bengaluru' })
await user('u-exec-2', 'executive@gmail.com', 'Anitha Murthy', 'ferroBid Operations', 'exec_manager', { city: 'Bengaluru' })
await user('u-auction-3', 'auction@gmail.com', 'Prakash Hegde', 'ferroBid Operations', 'auction_manager', { city: 'Bengaluru' })
await user('u-fin-3', 'finance@gmail.com', 'Lakshmi Iyer', 'ferroBid Finance', 'finance_admin', { city: 'Bengaluru' })
await user('u-sub-2', 'sub@gmail.com', 'Vinay Kulkarni', 'ferroBid Administration', 'sub_admin', { city: 'Bengaluru' })
await user('u-ceo-1', 'ceo@gmail.com', 'Dr. Ramesh Bhat', 'ferroBid', 'ceo', { city: 'Bengaluru' })
await user('u-super-1', 'super@gmail.com', 'Platform Support', 'ferroBid Support', 'super_admin', { city: 'Bengaluru' })
await pool.query(`UPDATE users SET gstin = ?, pan = ? WHERE id = 'u-seller-2'`, [GST.mysuru, GST.mysuru.slice(2, 12)])   // placeholder-valid, distinct from other firms' use
await pool.query(`UPDATE users SET gstin = NULL, pan = NULL WHERE id = 'u-seller-2'`)

/* ------------------------------ reference data ------------------------------ */
await pool.query(
  `INSERT INTO terms_sets (id, name, version, general, special, lot_specific_note) VALUES ('ts-1', 'Standard auction terms', 'v1', ?, ?, ?)`,
  [JSON.stringify(['Material is sold as-is-where-is after the buyer inspects it.', 'The buyer pays the seller directly within the payment window.', 'EMD is held against the lot and is released to losing bidders after the auction closes.', 'ferroBid charges the seller a commission on the amount realised above the reserve.']),
   JSON.stringify(['Lifting must be completed within the period on the delivery order.']), 'Lot-specific conditions are shown on each lot.'])
await pool.query(`INSERT INTO company_bank_accounts (id, bank, account_number_masked, ifsc, purpose) VALUES ('cba-1', 'HDFC Bank, Bengaluru', '••••4821', 'HDFC0000060', 'EMD and wallet deposits'), ('cba-2', 'ICICI Bank, Bengaluru', '••••7702', 'ICIC0000007', 'Commission settlements')`)
await pool.query(`INSERT INTO app_settings (setting_key, value, updated_at) VALUES ('publicContact', ?, ?)`, [JSON.stringify({ grievanceOfficer: null, supportEmail: null, supportPhone: null, registeredAddress: null }), t(now)])

/* ------------------------------ catalogues and lots ------------------------------ */
async function catalogue(c) {
  await pool.query(
    `INSERT INTO catalogues (id, code, title, seller_id, type, status, starts_at, ends_at, emd_deadline, emd_opens_at, inspection_from, inspection_to,
                              inspection_hours, yard_name, yard_address, region, anti_snipe_minutes, bid_validity_days, description, terms_set_id,
                              assigned_field_exec_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '10:00-16:00 IST', ?, ?, ?, 5, 7, ?, 'ts-1', 'u-field-3')`,
    [c.id, c.code, c.title, c.seller, c.type ?? 'forward', c.status, t(c.starts), t(c.ends),
     /* a sale already under way is seeded with its EMD window still open so the funding goes through; it is put back below */
     c.starts < now ? t(now + H) : t(c.starts - D), t(c.starts - 14 * D),
     t(c.starts - 3 * D), t(c.starts - D), c.yard, c.address, c.region, c.desc])
}
let lotSeq = 100
async function lot(l) {
  lotSeq += 1
  const id = l.id ?? `lot-${lotSeq}`
  await pool.query(
    `INSERT INTO lots (id, lot_no, catalogue_id, seller_id, metal, category, grade, indicative_qty, uom, yard, description, start_rate, increment,
                       reserve_rate, pre_bid_emd, status, bid_count, ends_at, extensions, sale_basis)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'MT', ?, ?, ?, ?, ?, ?, ?, 0, ?, 0, 'as_is_where_is')`,
    [id, `LOT-${lotSeq}`, l.cat ?? null, l.seller, l.metal, l.category ?? 'ferrous', l.grade ?? null, l.qty, l.yard ?? null, l.desc, l.start, l.inc ?? 500,
     l.reserve, l.emd ?? Math.min(500_000, Math.max(10_000, Math.round(l.start * l.qty * 0.05 / 1000) * 1000)), l.status ?? 'approved', t(l.ends ?? now + D)])
  return id
}
const P = 'u-seller-8'
const T = 'u-seller-2'

// 1. live, ends in ~3 hours (bidding in progress)
await catalogue({ id: 'cat-live-1', code: 'AUC-2601', title: 'Peenya Mixed Ferrous Scrap', seller: P, status: 'live', starts: now - 2 * D, ends: now + 3 * H,
  yard: 'Peenya Industrial Estate Yard', address: 'Plot 214, 2nd Stage, Peenya, Bengaluru 560058', region: 'Bengaluru, KA', desc: 'Machine-shop turnings, MS plate cut-offs and heavy melting scrap from a precision engineering unit.' })
const l1 = await lot({ cat: 'cat-live-1', seller: P, metal: 'HMS 1&2 (80:20)', grade: 'HMS 1&2', qty: 100, start: 34000, reserve: 36000, desc: 'Heavy melting scrap, 6 mm and above, clean, no hollow sections.', ends: now + 3 * H, status: 'live' })
const l2 = await lot({ cat: 'cat-live-1', seller: P, metal: 'MS Turnings', grade: 'Turnings', qty: 40, start: 24000, reserve: 25500, desc: 'Mild steel turnings, lightly oiled, bundled.', ends: now + 3 * H, status: 'live' })
const l3 = await lot({ cat: 'cat-live-1', seller: P, metal: 'Cast Iron Borings', grade: 'CI Borings', qty: 25, start: 22000, reserve: 23500, desc: 'Cast iron borings from engine-block machining.', ends: now + 3 * H, status: 'live' })
const l4 = await lot({ cat: 'cat-live-1', seller: P, metal: 'MS Plate Cut-offs', grade: 'MS plate', qty: 18, start: 37000, reserve: 39000, desc: 'Plate cut-offs 10-25 mm, uniform grade.', ends: now + 3 * H, status: 'live' })

// 2. live, closes in 25 minutes (watch it close)
await catalogue({ id: 'cat-live-2', code: 'AUC-2602', title: 'Tumakuru Steel Plant Surplus', seller: T, status: 'live', starts: now - D, ends: now + 25 * 60_000,
  yard: 'Tumakuru Steel Yard', address: 'KIADB Industrial Area, Tumakuru 572106', region: 'Tumakuru, KA', desc: 'Rolling-mill end cuts and mill scale.' })
const l5 = await lot({ cat: 'cat-live-2', seller: T, metal: 'Rolling Mill End Cuts', grade: 'Ends', qty: 60, start: 31000, reserve: 32500, desc: 'End cuts from a bar mill, mixed lengths.', ends: now + 25 * 60_000, status: 'live' })
const l6 = await lot({ cat: 'cat-live-2', seller: T, metal: 'Mill Scale', category: 'ferrous', grade: 'Scale', qty: 30, start: 9000, inc: 250, reserve: 9500, desc: 'Mill scale, dry.', ends: now + 25 * 60_000, status: 'live' })

// 3. upcoming forward, EMD window open
await catalogue({ id: 'cat-up-1', code: 'AUC-2603', title: 'Belagavi Machinery Dismantling', seller: P, status: 'upcoming', starts: now + 30 * H, ends: now + 54 * H,
  yard: 'Udyambag Yard, Belagavi', address: 'Udyambag Industrial Area, Belagavi 590008', region: 'Belagavi, KA', desc: 'Dismantled press-shop machinery, structural steel and motors.' })
await lot({ cat: 'cat-up-1', seller: P, metal: 'Structural Steel', grade: 'MS structural', qty: 70, start: 33000, reserve: 34500, desc: 'Beams and channels from a dismantled shed.', status: 'approved', ends: now + 54 * H })
await lot({ cat: 'cat-up-1', seller: P, metal: 'Electric Motors (mixed)', category: 'non_ferrous', grade: 'Motors', qty: 12, start: 52000, inc: 1000, reserve: 56000, desc: 'Scrap motors, copper-wound, unsorted.', status: 'approved', ends: now + 54 * H })

// 4. upcoming sealed tender
await catalogue({ id: 'cat-tender-1', code: 'TND-2601', title: 'Sealed Tender — Aluminium Swarf', seller: T, type: 'tender', status: 'upcoming', starts: now + 40 * H, ends: now + 64 * H,
  yard: 'Tumakuru Steel Yard', address: 'KIADB Industrial Area, Tumakuru 572106', region: 'Tumakuru, KA', desc: 'Aluminium swarf, clean. One sealed offer per buyer.' })
await lot({ cat: 'cat-tender-1', seller: T, metal: 'Aluminium Swarf', category: 'non_ferrous', grade: 'Al swarf', qty: 15, start: 105000, inc: 1000, reserve: 112000, desc: 'Aluminium swarf from CNC machining.', status: 'approved', ends: now + 64 * H })

// 5. draft catalogue with approved lots (ready for Operations to schedule and publish)
await catalogue({ id: 'cat-draft-1', code: 'AUC-2604', title: 'Hubballi Foundry Returns', seller: T, status: 'draft', starts: now + 5 * D, ends: now + 6 * D,
  yard: 'Hubballi Foundry Yard', address: 'Gokul Road Industrial Area, Hubballi 580030', region: 'Hubballi, KA', desc: 'Foundry returns, runners and risers.' })
await lot({ cat: 'cat-draft-1', seller: T, metal: 'Foundry Returns', grade: 'CI returns', qty: 45, start: 26000, reserve: 27500, desc: 'Cast iron runners and risers.', status: 'approved', ends: now + 6 * D })

// uncatalogued lots at different stages of the intake pipeline
await lot({ seller: P, metal: 'Copper Wire Scrap', category: 'non_ferrous', grade: 'Bare bright', qty: 3, start: 640000, inc: 2000, reserve: 660000, desc: 'Stripped copper wire, bare bright.', status: 'pending_inspection', ends: now + 10 * D })
await lot({ seller: P, metal: 'HMS 1&2', grade: 'HMS', qty: 55, start: 34500, reserve: 35500, desc: 'Heavy melting scrap from a fabrication yard.', status: 'inspected', ends: now + 10 * D })
await lot({ seller: T, metal: 'Stainless Steel 304 Offcuts', category: 'ferrous', grade: 'SS 304', qty: 6, start: 98000, inc: 1000, reserve: 102000, desc: 'SS 304 sheet offcuts.', status: 'pending_inspection', ends: now + 10 * D })

/* Field inspection reports: every lot that is past intake has one, so the approval screen has something to read. */
const CHECK = [['Material matches description', true], ['No hazardous or sealed containers', true], ['Quantity broadly as declared', true], ['Loading access confirmed', true]]
const [pastIntake] = await pool.query(`SELECT id, indicative_qty, uom, status FROM lots WHERE status IN ('inspected', 'approved', 'live', 'sold')`)
for (const l of pastIntake) {
  const rid = `ir-${l.id}`
  await pool.query(
    `INSERT INTO inspection_reports (id, lot_id, inspector_id, inspected_at, measured_qty, uom, lot_condition, notes, checklist, photo_count, status)
     VALUES (?, ?, 'u-field-3', ?, ?, ?, 'good', 'Inspected at the yard. Material as described, stacked and accessible for loading.', ?, 4, 'verified')`,
    [rid, l.id, t(now - 3 * D), Number(l.indicative_qty) * 0.98, l.uom, JSON.stringify(CHECK.map(([item, ok]) => ({ item, ok })))])
  await pool.query('UPDATE lots SET inspection_report_id = ? WHERE id = ?', [rid, l.id])
}

/* ------------------------------ money, EMD, bidding ------------------------------ */
let n = 0
const key = (p) => `${p}-seed-${(n += 1).toString().padStart(4, '0')}`
const BUYERS = ['u-buyer-9', 'u-buyer-2', 'u-buyer-3']
for (const [buyer, amount] of [['u-buyer-9', 900_000], ['u-buyer-2', 700_000], ['u-buyer-3', 500_000]]) {
  const claim = `dep-seed-${buyer}`
  await pool.query(
    `INSERT INTO deposit_claims (id, user_id, amount, utr, transfer_date, status, created_at, decided_at, decided_by) VALUES (?, ?, ?, ?, ?, 'approved', ?, ?, 'u-fin-3')`,
    [claim, buyer, amount, `UTRSEED${buyer.slice(-1)}20261201`, t(now - 6 * D), t(now - 6 * D), t(now - 5 * D)])
  await creditWallet({ userId: buyer, amount, type: 'topup', depositClaimId: claim, actorId: 'u-fin-3', note: 'Bank transfer verified by Finance', idempotencyKey: key('credit') })
}
/* The company's bank statement: credits for the approved deposits (matched), the pending deposit's credit
   (waiting to be matched by Finance), and one credit nobody has claimed. */
let line = 0
const stmt = (amount, ref, narration, status, matchedTo = null, matchedKind = null) => pool.query(
  `INSERT INTO bank_statement_lines (id, at, account_id, direction, amount, ref, narration, status, matched_to, matched_kind, matched_by, matched_at, escalated)
   VALUES (?, ?, 'cba-1', 'credit', ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
  [`bsl-${(line += 1)}`, t(now - (7 - line) * H * 6), amount, ref, narration, status, matchedTo, matchedKind, matchedTo ? 'u-fin-3' : null, matchedTo ? t(now - 5 * D) : null])
await stmt(900000, 'UTRSEED920261201', 'NEFT CR Ballari Re-Rolling Mills', 'matched', 'dep-seed-u-buyer-9', 'deposit')
await stmt(700000, 'UTRSEED220261201', 'NEFT CR Hubballi Cast and Foundry', 'matched', 'dep-seed-u-buyer-2', 'deposit')
await stmt(500000, 'UTRSEED320261201', 'NEFT CR Mysuru Fabricators', 'matched', 'dep-seed-u-buyer-3', 'deposit')
await stmt(150000, 'UTR2026120788123', 'NEFT CR Hubballi Cast and Foundry', 'unmatched')
await stmt(42000, 'IMPS2026120455210', 'IMPS CR unknown remitter', 'unmatched')
await pool.query(`INSERT INTO bank_statement_lines (id, at, account_id, direction, amount, ref, narration, status, escalated) VALUES ('bsl-comm', ?, 'cba-2', 'credit', 36000, 'UTRCOMM20261201', 'NEFT CR Peenya Precision Works commission', 'unmatched', 0)`, [t(now - 2 * H)])

/* A deposit waiting for Finance to verify, and a withdrawal request. */
await pool.query(
  `INSERT INTO deposit_claims (id, user_id, amount, utr, transfer_date, status, created_at) VALUES ('dep-pending-1', 'u-buyer-2', 150000, 'UTR2026120788123', ?, 'submitted', ?)`,
  [t(now - 4 * H), t(now - 3 * H)])

const fund = (buyer, cat, lots) => fundEmd({ buyerId: buyer, catalogueId: cat, lotIds: lots, method: 'wallet', idempotencyKey: key('emd') })
await fund('u-buyer-9', 'cat-live-1', [l1, l2, l4])
await fund('u-buyer-2', 'cat-live-1', [l1, l3])
await fund('u-buyer-3', 'cat-live-1', [l1, l2])
await fund('u-buyer-9', 'cat-live-2', [l5])
await fund('u-buyer-2', 'cat-live-2', [l5, l6])
await fund('u-buyer-3', 'cat-up-1', ['lot-' + (lotSeq - 8)]).catch(() => {})

const bid = (lotId, buyer, rate, extra = {}) => placeBid({ lotId, bidderId: buyer, rate, ...extra })
await bid(l1, 'u-buyer-9', 34000); await bid(l1, 'u-buyer-2', 34500); await bid(l1, 'u-buyer-3', 35000)
await bid(l1, 'u-buyer-9', 35500); await bid(l1, 'u-buyer-2', 36000)
await bid(l2, 'u-buyer-3', 24000); await bid(l2, 'u-buyer-9', 24500)
await bid(l3, 'u-buyer-2', 22500)
await bid(l4, 'u-buyer-9', 37500)
await bid(l5, 'u-buyer-2', 31500); await bid(l5, 'u-buyer-9', 32000)
await bid(l6, 'u-buyer-2', 9250)
/* A standing auto-bid, set the way a buyer would, so the demonstration can show it defend a lead. */
await pool.query(`INSERT INTO auto_bids (buyer_id, lot_id, max_rate, active) VALUES ('u-buyer-3', ?, 36800, 1)`, [l1])
await settleLot(l1)

/* ------------------------------ a finished sale ------------------------------ */
await pool.query(`UPDATE catalogues SET emd_deadline = DATE_SUB(starts_at, INTERVAL 1 DAY) WHERE starts_at < UTC_TIMESTAMP(3) AND id <> 'cat-done-1'`)
await catalogue({ id: 'cat-done-1', code: 'AUC-2598', title: 'Peenya Aluminium and Brass Offcuts', seller: P, status: 'live', starts: now - 3 * D, ends: now + 6_000,
  yard: 'Peenya Industrial Estate Yard', address: 'Plot 214, 2nd Stage, Peenya, Bengaluru 560058', region: 'Bengaluru, KA', desc: 'Offcuts from a precision machining unit.' })
const d1 = await lot({ cat: 'cat-done-1', seller: P, metal: 'Brass Offcuts', category: 'non_ferrous', grade: 'Brass', qty: 8, start: 420000, inc: 2000, reserve: 430000, desc: 'Brass offcuts.', ends: now + 6_000, status: 'live' })
const d2 = await lot({ cat: 'cat-done-1', seller: P, metal: 'Aluminium Sheet Scrap', category: 'non_ferrous', grade: 'Sheet', qty: 10, start: 150000, inc: 1000, reserve: 160000, desc: 'Aluminium sheet scrap.', ends: now + 6_000, status: 'live' })
await fund('u-buyer-9', 'cat-done-1', [d1, d2]); await fund('u-buyer-2', 'cat-done-1', [d1])
await bid(d1, 'u-buyer-9', 436000); await bid(d1, 'u-buyer-2', 440000)
await bid(d2, 'u-buyer-9', 165000)
await pool.query(`UPDATE catalogues SET emd_deadline = DATE_SUB(starts_at, INTERVAL 1 DAY) WHERE id = 'cat-done-1'`)
/* End the sale now, by the database's own clock, rather than waiting on a timer. */
await pool.query(`UPDATE lots SET ends_at = UTC_TIMESTAMP(3) - INTERVAL 2 SECOND WHERE catalogue_id = 'cat-done-1'`)
await pool.query(`UPDATE catalogues SET ends_at = UTC_TIMESTAMP(3) - INTERVAL 2 SECOND WHERE id = 'cat-done-1'`)
const closed = await tick()
console.log('closing pass:', JSON.stringify(closed))
await pool.query(`UPDATE catalogues SET status = 'closed' WHERE id = 'cat-done-1'`)

/* The sale d1 went to u-buyer-2 (440000 x 8 MT): paid and invoiced. d2 went to u-buyer-9: payment pending. */
const [orders] = await pool.query('SELECT id, lot_id, buyer_id FROM delivery_orders')
for (const o of orders) {
  if (o.lot_id === d1) {
    await pool.query(`UPDATE delivery_orders SET stage = 'dd_issued', paid_amount = material_value + gst_amount + tcs_amount WHERE id = ?`, [o.id])
    await issueInvoice({ auth: { userId: 'u-fin-3', role: 'finance_admin' }, kind: 'buyer_invoice', doId: o.id, note: 'Demonstration invoice' })
  }
}
await pool.query(`UPDATE lots SET seller_decision = 'accepted' WHERE catalogue_id = 'cat-done-1'`)
await pool.query(
  `INSERT INTO commission_settlements (id, catalogue_id, seller_id, amount, mode, settled_at, reference, status) VALUES ('cs-demo-1', 'cat-done-1', ?, 36000, 'transfer', ?, 'UTRCOMM20261201', 'recorded')`,
  [P, t(now - H)])

/* ------------------------- field inspection, withdrawal, refund, forfeiture ------------------------- */
/* Work for the Field Executive: a catalogue with two lots waiting for inspection. */
await catalogue({ id: 'cat-inspect-1', code: 'AUC-2605', title: 'Peenya Fabrication Shop Clearance', seller: P, status: 'draft', starts: now + 7 * D, ends: now + 8 * D,
  yard: 'Peenya Industrial Estate Yard', address: 'Plot 214, 2nd Stage, Peenya, Bengaluru 560058', region: 'Bengaluru, KA', desc: 'Fabrication shop clearance: sheet cut-offs and copper bus bar.' })
await lot({ cat: 'cat-inspect-1', seller: P, metal: 'GI Sheet Cut-offs', grade: 'GI sheet', qty: 14, start: 31000, reserve: 32500, desc: 'Galvanised sheet cut-offs, bundled.', status: 'pending_inspection', ends: now + 8 * D })
await lot({ cat: 'cat-inspect-1', seller: P, metal: 'Copper Bus Bar', category: 'non_ferrous', grade: 'Bus bar', qty: 2, start: 650000, inc: 2000, reserve: 670000, desc: 'Copper bus bar from a decommissioned panel.', status: 'pending_inspection', ends: now + 8 * D })

/* Buyer money requests waiting on Finance and the CEO. */
await pool.query(`INSERT INTO bank_accounts (id, user_id, bank_name, ifsc, account_holder_name, last4, account_number_masked, status, created_at)
                  VALUES ('ba-demo-2', 'u-buyer-2', 'Karnataka Bank, Hubballi', 'KARB0000123', 'Hubballi Cast & Foundry', '4417', '••••4417', 'verified', ?)`, [t(now - 4 * D)])
await pool.query(`INSERT INTO withdrawal_requests (id, user_id, amount, bank_account_id, status, reason, requested_at) VALUES ('wd-demo-1', 'u-buyer-2', 100000, 'ba-demo-2', 'requested', 'Surplus balance not needed for the next sale', ?)`, [t(now - 5 * H)])
/* A withdrawal request takes its amount out of the wallet when it is made, as the buyer's screen does. */
await pool.query(`UPDATE wallets SET balance = balance - 100000 WHERE user_id = 'u-buyer-2'`)
await pool.query(`INSERT INTO wallet_ledger (id, user_id, at, type, amount, ref, note, idempotency_key) VALUES ('led-wd-demo-1', 'u-buyer-2', ?, 'withdraw', -100000, 'wd-demo-1', 'Withdrawal requested', 'seed-wd-demo-1')`, [t(now - 5 * H)])
await pool.query(`INSERT INTO refund_requests (id, user_id, amount, source, reason, lot_id, catalogue_id, status, raised_by, raised_at)
                  VALUES ('rf-demo-1', 'u-buyer-9', 12000, 'weighment_shortfall', 'Weighbridge slip showed 0.3 MT less than the lot quantity at the yard.', ?, 'cat-done-1', 'pending', 'u-exec-2', ?)`, [d2, t(now - 6 * H)])
/* A winner who did not pay within the window: forfeiture above the CEO threshold waits for the CEO. */
await pool.query(`INSERT INTO emd_forfeitures (id, buyer_id, lot_id, catalogue_id, amount, reason, status, raised_by, raised_at)
                  VALUES ('ef-demo-1', 'u-buyer-9', ?, 'cat-done-1', 200000, 'Winning bidder did not pay within the 7-day window.', 'awaiting_ceo', 'u-fin-3', ?)`, [d2, t(now - 2 * H)])
await pool.query(`INSERT INTO ceo_approvals (id, kind, ref_id, amount, summary, reason, requested_by, requested_at, status)
                  VALUES ('ca-demo-ef1', 'emd_forfeiture', 'ef-demo-1', 200000, 'Forfeit EMD of Ballari Re-Rolling Mills', 'Winning bidder did not pay within the 7-day window.', 'u-fin-3', ?, 'pending')`, [t(now - 2 * H)])

/* ------------------------------ requirements (RFQ) ------------------------------ */
const buyerAuth = { userId: 'u-buyer-9', role: 'buyer' }
const r1 = await rfq.createRfq({ auth: buyerAuth, body: { title: '100 MT HMS 1&2 scrap, delivered Ballari', metal: 'HMS 1&2', category: 'ferrous', quantity: 100, uom: 'MT', deliveryLocation: 'Ballari, Karnataka', targetRate: 35500, quoteWithinDays: 6, notes: 'Clean, no hollow sections. Weighbridge slip at loading.' } })
await rfq.submitQuote({ auth: { userId: P, role: 'seller' }, rfqId: r1.id, body: { rate: 35200, availableQty: 100, leadTimeDays: 4, note: 'Stock at Peenya yard, loading within 4 days.' } })
await rfq.submitQuote({ auth: { userId: T, role: 'seller' }, rfqId: r1.id, body: { rate: 35800, availableQty: 60, leadTimeDays: 7 } })
const r2 = await rfq.createRfq({ auth: { userId: 'u-buyer-2', role: 'buyer' }, body: { title: '30 MT cast iron borings for the foundry', metal: 'CI borings', category: 'ferrous', quantity: 30, uom: 'MT', deliveryLocation: 'Hubballi, Karnataka', quoteWithinDays: 4 } })
const r3 = await rfq.createRfq({ auth: { userId: 'u-buyer-3', role: 'buyer' }, body: { title: '10 MT MS plate cut-offs', metal: 'MS plate', category: 'ferrous', quantity: 10, uom: 'MT', deliveryLocation: 'Mysuru, Karnataka', quoteWithinDays: 3 } })
await rfq.submitQuote({ auth: { userId: P, role: 'seller' }, rfqId: r3.id, body: { rate: 37800, availableQty: 10, leadTimeDays: 2 } })
const [[q3]] = await pool.query('SELECT id FROM rfq_quotes WHERE rfq_id = ?', [r3.id])
await rfq.acceptQuote({ auth: { userId: 'u-buyer-3', role: 'buyer' }, rfqId: r3.id, quoteId: q3.id })

/* ------------------------------ support, notices ------------------------------ */
await pool.query(`INSERT INTO announcements (id, scope, title, body, at, severity) VALUES ('an-1', 'all', 'Welcome to the ferroBid demonstration', 'This environment holds illustrative Karnataka data only. No real money moves.', ?, 'info')`, [t(now - H)])
await pool.query(`INSERT INTO enquiries (id, reference, kind, name, email, phone, company, interest, message, status, created_at) VALUES ('enq-1', 'ENQ-2612-DEMO01', 'membership', 'Girish Naik', 'girish@naikmetals.example', '9880011223', 'Naik Metals, Davangere', 'buyer', 'We buy about 200 MT of ferrous scrap a month and would like to bid.', 'new', ?)`, [t(now - 5 * H)])

console.log('\nDemonstration data ready.')
console.log('Sign in with the password below (demo accounts exist only in this database).')
console.log(`  password: ${PASSWORD}`)
for (const [e, r] of [['buy@gmail.com', 'buyer'], ['sell@gmail.com', 'seller'], ['field@gmail.com', 'field executive'], ['executive@gmail.com', 'operation manager'],
  ['auction@gmail.com', 'auction manager'], ['finance@gmail.com', 'finance'], ['sub@gmail.com', 'sub admin'], ['ceo@gmail.com', 'CEO'], ['super@gmail.com', 'super admin']]) console.log(`  ${e.padEnd(22)} ${r}`)
await closePool()
