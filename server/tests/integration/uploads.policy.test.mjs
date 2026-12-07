/* FB-012 / FB-072 — what a file may be attached to, and what counts as a file. */
import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import { pool, closePool } from '../../src/db/pool.mjs'
import { storeUpload, listUploads, deleteUpload } from '../../src/services/uploads.mjs'
import { resetDb, ids } from './helpers/reset.mjs'

before(async () => { await resetDb() })
beforeEach(async () => { await resetDb() })
after(async () => { await closePool() })

const as = (userId, role) => ({ userId, role })
const SELLER = as(ids.users.seller, 'seller')
const SELLER2 = as(ids.users.seller2, 'seller')
const BUYER = as(ids.users.buyerRich, 'buyer')
const FIELD = as(ids.users.fieldExec, 'field_exec')
const SUB = as(ids.users.subAdmin, 'sub_admin')

let seq = 0
/** A structurally valid JPEG (SOI, a comment segment, EOI) unique per call. */
const jpeg = () => Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xFE, 0x00, 0x08]), Buffer.from(`t${seq++}`.padEnd(6, 'x')), Buffer.from([0xFF, 0xD9])])
const pdf = () => Buffer.from(`%PDF-1.4\n% ${seq++}\n%%EOF\n`)
const code = (c, status) => (e) => { assert.equal(e.code, c, `${e.code}: ${e.message}`); if (status) assert.equal(e.status, status); return true }
const up = (auth, kind, buffer, entityType, entityId) => storeUpload({ auth, kind, buffer, filename: 'f', entityType, entityId })

async function lot(id, o = {}) {
  await pool.query(
    `INSERT INTO lots (id, lot_no, catalogue_id, seller_id, metal, category, indicative_qty, uom, start_rate, increment, reserve_rate, pre_bid_emd, status)
     VALUES (?, ?, ?, ?, 'MS', 'ferrous', 1, 'MT', 1, 1, 1, 0, ?)`, [id, id, o.catalogueId ?? null, o.sellerId ?? ids.users.seller, o.status ?? 'pending_inspection'])
}

test('FB-012 — a seller photographs only their own un-catalogued lot', async () => {
  await lot('l-up-1')
  await up(SELLER, 'lot_photo', jpeg(), 'lot', 'l-up-1')
  await assert.rejects(() => up(SELLER2, 'lot_photo', jpeg(), 'lot', 'l-up-1'), code('forbidden', 403))
  await pool.query("UPDATE lots SET catalogue_id = ? WHERE id = 'l-up-1'", [ids.catalogues.liveForward])
  await assert.rejects(() => up(SELLER, 'lot_photo', jpeg(), 'lot', 'l-up-1'), code('forbidden', 403))
  await assert.rejects(() => up(SELLER, 'lot_photo', jpeg(), 'lot', 'no-such-lot'), code('not_found', 404))
})

test('FB-012 — a field executive attaches to lots of their assigned catalogue only', async () => {
  await lot('l-up-2', { catalogueId: ids.catalogues.liveForward, status: 'approved' })
  await assert.rejects(() => up(FIELD, 'inspection', jpeg(), 'lot', 'l-up-2'), code('forbidden', 403))
  await pool.query('UPDATE catalogues SET assigned_field_exec_id = ? WHERE id = ?', [ids.users.fieldExec, ids.catalogues.liveForward])
  await up(FIELD, 'inspection', jpeg(), 'lot', 'l-up-2')
})

test('FB-012 — a file needs a valid target of the right type; an orphan or arbitrary entity is refused', async () => {
  await lot('l-up-3')
  await assert.rejects(() => up(SELLER, 'lot_photo', jpeg()), code('invalid_target', 400))
  await assert.rejects(() => up(SELLER, 'lot_photo', jpeg(), 'catalogue', ids.catalogues.liveForward), code('invalid_target', 400))
  await assert.rejects(() => up(SELLER, 'lot_photo', jpeg(), 'anything', 'goes'), code('invalid_target', 400))
  await assert.rejects(() => up(SUB, 'cms_media', jpeg(), 'lot', 'l-up-3'), code('invalid_target', 400))
  await up(SUB, 'cms_media', jpeg())
})

test('FB-012 — KYC documents attach to the uploader\'s own account; nobody else\'s', async () => {
  const mine = await up(BUYER, 'kyc', pdf())
  const [[row]] = await pool.query('SELECT entity_type, entity_id FROM uploads WHERE id = ?', [mine.id])
  assert.deepEqual([row.entity_type, row.entity_id], ['user', ids.users.buyerRich])
  await assert.rejects(() => up(BUYER, 'kyc', pdf(), 'user', ids.users.buyerPoor), code('forbidden', 403))
})

test('FB-072 — listing KYC metadata is back office only; a field executive sees nothing', async () => {
  await up(BUYER, 'kyc', pdf())
  assert.equal((await listUploads({ auth: FIELD, entityType: 'user', entityId: ids.users.buyerRich })).length, 0)
  assert.equal((await listUploads({ auth: SUB, entityType: 'user', entityId: ids.users.buyerRich })).length, 1)
  assert.equal((await listUploads({ auth: BUYER, entityType: 'user', entityId: ids.users.buyerRich })).length, 1)
  assert.equal((await listUploads({ auth: null, entityType: 'user', entityId: ids.users.buyerRich })).length, 0)
  await assert.rejects(() => listUploads({ auth: SUB, entityType: 'secrets', entityId: 'x' }), (e) => e.status === 400)
})

test('FB-072 — content that only starts like a JPEG, PNG, WebP or PDF is refused', async () => {
  await lot('l-up-4')
  const bad = [
    Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF]), Buffer.from('<html><script>alert(1)</script></html>')]),
    Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47]), Buffer.from('<svg onload=alert(1)>')]),
    Buffer.concat([Buffer.from('RIFF'), Buffer.from([1, 0, 0, 0]), Buffer.from('WEBP<script>')]),
    Buffer.from('%PDF-1.4 <script>alert(1)</script>'),
  ]
  for (const b of bad) await assert.rejects(() => up(SELLER, 'lot_photo', b, 'lot', 'l-up-4'), code('unsupported_type', 415))
  await up(SELLER, 'lot_photo', jpeg(), 'lot', 'l-up-4')
})

test('FB-012 — evidence cannot be deleted by the person who filed it; photos can', async () => {
  await lot('l-up-5')
  const kyc = await up(BUYER, 'kyc', pdf())
  await assert.rejects(() => deleteUpload({ auth: BUYER, uploadId: kyc.id }), code('forbidden', 403))
  await deleteUpload({ auth: SUB, uploadId: kyc.id })
  const photo = await up(SELLER, 'lot_photo', jpeg(), 'lot', 'l-up-5')
  await deleteUpload({ auth: SELLER, uploadId: photo.id })
})
