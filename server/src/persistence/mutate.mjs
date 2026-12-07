/* ---------------------------------------------------------------------------
   Persistence endpoint.

   Takes a batch of row changes produced by the client-side store diff and
   applies them in ONE transaction, so an action that touches four tables either
   lands completely or not at all — a lot going 'sold' while its delivery order
   fails to insert is exactly the kind of half-state a prototype tolerates and a
   database must not.

   Shape:
     POST /api/mutate
     { ops: [ { entity, op: 'upsert' | 'delete', row } , ... ] }

   Every op is filtered through entities.mjs first, so unknown entities are
   rejected and unknown columns are dropped rather than passed through.

   Each op checks whether the row exists and then UPDATEs or INSERTs. The
   obvious one-round-trip alternative, INSERT .. ON DUPLICATE KEY UPDATE, does
   not work here: MySQL must be able to build a valid INSERT even when the row
   already exists, so a partial update -- {id, status} for a lot -- fails on
   every NOT NULL column the client did not send. A partial update is the normal
   case for a status change, so correctness wins over the round trip.

   Either branch is idempotent, so replaying a batch after a dropped connection
   is safe.
--------------------------------------------------------------------------- */
import { pool } from '../db/pool.mjs'
import { ENTITIES, keyColumns, toColumns } from './entities.mjs'
import { runChecks } from './policy.mjs'
import { writeAudit } from '../lib/records.mjs'
import { invalidateUser } from '../auth/middleware.mjs'

const MAX_OPS = 2000

/** An EMD forfeiture that has just been decided "applied" moves the money here, in
 *  the same transaction, so it never depends on the deciding person's screen
 *  writing the buyer's wallet (a CEO may not). The held amount stops being
 *  locked, the ledger records it, and the buyer goes on the watchlist. Applied
 *  once: the caller only reaches this on the change to 'applied'. */
async function applyForfeitureMoney(conn, f) {
  const amount = Number(f.amount)
  if (!(amount > 0)) return
  const [[wallet]] = await conn.query('SELECT emd_locked FROM wallets WHERE user_id = ? FOR UPDATE', [f.buyer_id])
  if (!wallet) return
  await conn.query('UPDATE wallets SET emd_locked = GREATEST(0, emd_locked - ?) WHERE user_id = ?', [amount, f.buyer_id])
  await conn.query(
    `INSERT INTO wallet_ledger (id, user_id, at, type, amount, ref, lot_id, catalogue_id, note, idempotency_key)
     VALUES (?, ?, UTC_TIMESTAMP(3), 'emd_forfeit', ?, ?, ?, ?, ?, ?)`,
    [`led-forfeit-${f.id}`.slice(0, 64), f.buyer_id, -amount, f.id, f.lot_id, f.catalogue_id,
     `EMD forfeited — ${f.reason ?? ''}`.slice(0, 250), `forfeit:${f.id}`.slice(0, 96)])
  await conn.query(
    "UPDATE emd_holds SET status = 'forfeited', released_at = UTC_TIMESTAMP(3) WHERE buyer_id = ? AND lot_id = ? AND status = 'held'",
    [f.buyer_id, f.lot_id])
  await conn.query("UPDATE users SET standing = 'watchlist' WHERE id = ? AND standing = 'good'", [f.buyer_id])
  await writeAudit(conn, {
    actorId: f.decided_by ?? 'system', action: 'emd.forfeit', target: f.lot_id,
    detail: `EMD of ${amount} forfeited — ${f.reason ?? ''}`, severity: 'critical',
  })
}

/**
 * @param {Array}  ops
 * @param {object} [effects]  from authorizeOps: audit rows to write, token
 *   bumps, and the cross-row checks to run inside the transaction.
 */
export async function applyMutations(ops, effects = {}) {
  if (!Array.isArray(ops)) throw Object.assign(new Error('ops must be an array'), { status: 400 })
  if (ops.length > MAX_OPS) {
    throw Object.assign(new Error(`too many ops (${ops.length} > ${MAX_OPS})`), { status: 413 })
  }

  /* Validate everything before opening a transaction: a bad batch should be
     rejected outright, not half-applied and rolled back. */
  const prepared = []
  for (const [i, op] of ops.entries()) {
    const { entity, op: kind = 'upsert', row } = op ?? {}
    const spec = ENTITIES[entity]
    if (!spec) throw Object.assign(new Error(`op ${i}: unknown entity "${entity}"`), { status: 400 })
    if (!row || typeof row !== 'object') {
      throw Object.assign(new Error(`op ${i}: row missing`), { status: 400 })
    }
    if (kind !== 'upsert' && kind !== 'delete') {
      throw Object.assign(new Error(`op ${i}: unknown op "${kind}"`), { status: 400 })
    }

    const keys = keyColumns(entity, row)
    if (Object.values(keys).some((v) => v === undefined || v === null)) {
      throw Object.assign(new Error(`op ${i}: ${entity} is missing its key (${spec.key.join(', ')})`),
        { status: 400 })
    }

    if (kind === 'delete') {
      prepared.push({ kind, table: spec.table, keys })
      continue
    }

    const columns = { ...toColumns(entity, row), ...keys }
    if (Object.keys(columns).length === 0) {
      throw Object.assign(new Error(`op ${i}: ${entity} has no writable columns`), { status: 400 })
    }
    prepared.push({ kind, table: spec.table, keys, columns })
  }

  const conn = await pool.getConnection()
  await conn.beginTransaction()
  try {
    await runChecks(conn, effects.checks, effects)
    let written = 0
    for (const p of prepared) {
      if (p.kind === 'delete') {
        const where = Object.keys(p.keys).map((c) => `${c} = ?`).join(' AND ')
        const [r] = await conn.query(`DELETE FROM ${p.table} WHERE ${where}`, Object.values(p.keys))
        written += r.affectedRows
        continue
      }
      const where = Object.keys(p.keys).map((c) => `${c} = ?`).join(' AND ')
      const keyValues = Object.values(p.keys)
      const [[existing]] = await conn.query(
        `SELECT * FROM ${p.table} WHERE ${where} LIMIT 1 ${p.table === 'emd_forfeitures' ? 'FOR UPDATE' : ''}`, keyValues)
      const forfeiting = p.table === 'emd_forfeitures' && p.columns.status === 'applied' && existing?.status !== 'applied'

      if (existing) {
        /* Key columns identified the row; they are not part of the update. */
        const updatable = Object.keys(p.columns).filter((c) => !(c in p.keys))
        if (updatable.length === 0) continue // key-only row, already present
        const [r] = await conn.query(
          `UPDATE ${p.table} SET ${updatable.map((c) => `${c} = ?`).join(', ')} WHERE ${where}`,
          [...updatable.map((c) => p.columns[c]), ...keyValues],
        )
        written += r.affectedRows
      } else {
        const cols = Object.keys(p.columns)
        const [r] = await conn.query(
          `INSERT INTO ${p.table} (${cols.join(', ')}) VALUES (?)`,
          [cols.map((c) => p.columns[c])],
        )
        written += r.affectedRows
      }
      if (forfeiting) {
        const [[saved]] = await conn.query('SELECT * FROM emd_forfeitures WHERE id = ?', [p.keys.id])
        await applyForfeitureMoney(conn, saved)
      }
    }
    for (const userId of effects.bumpTokens ?? []) {
      await conn.query('UPDATE users SET token_version = token_version + 1 WHERE id = ?', [userId])
    }
    for (const a of effects.audit ?? []) await writeAudit(conn, a)
    await conn.commit()
    for (const userId of effects.bumpTokens ?? []) invalidateUser(userId)
    return { ok: true, ops: prepared.length, rowsAffected: written, dropped: (effects.dropped ?? []).length }
  } catch (err) {
    await conn.rollback()
    throw err
  } finally {
    conn.release()
  }
}

/* ---------------------------------------------------------------------------
   Wallets and shortlists need shapes the generic path cannot express.

   A Wallet carries its ledger inline, and a BuyerLotSelection carries two
   parallel arrays of lot ids. Both are one object in the store and several rows
   in the database, so they get their own handlers rather than a registry entry.
--------------------------------------------------------------------------- */

/** Finance's wallet write, reduced to what is safe (FB-003).
 *
 *  The client posts a whole wallet: absolute balances plus its ledger. Trusting
 *  the absolutes lets any client-side bug or forged request set a balance, so
 *  they are ignored. What is honoured is each ledger entry the database does not
 *  already have, of a type Finance legitimately books by hand (topup, refund,
 *  withdraw), applied once and as a delta. EMD locks and releases belong to
 *  fundEmd and the scheduler and are never accepted from a client. A debit that
 *  would take the balance below zero is refused. */
const CLIENT_LEDGER_TYPES = new Set(['topup', 'refund', 'withdraw'])

export async function saveWallet(wallet) {
  const userId = wallet?.userId
  if (typeof userId !== 'string' || !userId) {
    throw Object.assign(new Error('userId is required'), { status: 400, code: 'invalid_request', expected: true })
  }
  const conn = await pool.getConnection()
  await conn.beginTransaction()
  try {
    const [[w]] = await conn.query('SELECT user_id FROM wallets WHERE user_id = ? FOR UPDATE', [userId])
    if (!w) throw Object.assign(new Error('No wallet for this user'), { status: 404, expected: true })

    let applied = 0
    for (const e of wallet.ledger ?? []) {
      if (!CLIENT_LEDGER_TYPES.has(e?.type) || typeof e.id !== 'string' || !Number.isFinite(Number(e.amount))) continue
      const amount = Number(e.amount)
      if (amount === 0 || Math.abs(Math.round(amount * 100) - amount * 100) > 1e-6) continue
      const [[known]] = await conn.query('SELECT 1 AS k FROM wallet_ledger WHERE id = ?', [e.id])
      if (known) continue
      const [moved] = await conn.query(
        'UPDATE wallets SET balance = balance + ? WHERE user_id = ? AND balance + ? >= 0', [amount, userId, amount])
      if (moved.affectedRows === 0) {
        throw Object.assign(new Error('That entry would take the balance below zero'),
          { status: 409, code: 'insufficient_balance', expected: true })
      }
      await conn.query(
        `INSERT INTO wallet_ledger (id, user_id, at, type, amount, ref, lot_id, catalogue_id, note, idempotency_key)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [e.id, userId, new Date(e.at ?? Date.now()).toISOString().slice(0, 23).replace('T', ' '),
         e.type, amount, e.ref ?? null, e.lotId ?? null, e.catalogueId ?? null, e.note ?? null,
         `client:${e.id}`.slice(0, 96)])
      applied += 1
    }
    await conn.commit()
    return { ok: true, ledgerEntries: applied }
  } catch (err) {
    await conn.rollback()
    throw err
  } finally {
    conn.release()
  }
}

/** One buyer's shortlist for one catalogue, as the complete set of its rows.
 *  Replace rather than merge: the client sends the whole selection, so a lot it
 *  omitted is a lot the buyer un-shortlisted. */
export async function saveSelection(selection) {
  const { buyerId, catalogueId } = selection
  if (typeof buyerId !== 'string' || typeof catalogueId !== 'string' || !buyerId || !catalogueId) {
    throw Object.assign(new Error('buyerId and catalogueId are required'), { status: 400, code: 'invalid_request', expected: true })
  }
  const lotIds = Array.isArray(selection.lotIds) ? selection.lotIds.filter((x) => typeof x === 'string') : []
  /* `emdFundedLotIds` from the client is deliberately ignored (FB-003): a lot is
     funded only when emd_holds says so, and only fundEmd and the scheduler write
     that. A client that lists a lot as funded gets a plain shortlist entry. */

  const conn = await pool.getConnection()
  await conn.beginTransaction()
  try {
    const [heldRows] = await conn.query(
      `SELECT lot_id FROM emd_holds WHERE buyer_id = ? AND catalogue_id = ? AND status = 'held' FOR UPDATE`,
      [buyerId, catalogueId])
    const held = new Set(heldRows.map((r) => r.lot_id))
    const wanted = new Set(lotIds)
    const dropped = [...held].filter((id) => !wanted.has(id))
    if (dropped.length) {
      throw Object.assign(
        new Error('EMD is locked on a lot in this shortlist. It is returned when the lot closes, so it cannot be removed.'),
        { status: 409, code: 'emd_locked', expected: true, lots: dropped })
    }
    const rows = [...wanted]

    await conn.query('DELETE FROM selection_lots WHERE buyer_id = ? AND catalogue_id = ?',
      [buyerId, catalogueId])
    if (rows.length) {
      await conn.query(
        'INSERT INTO selection_lots (buyer_id, catalogue_id, lot_id, emd_funded) VALUES ?',
        [rows.map((lotId) => [buyerId, catalogueId, lotId, held.has(lotId) ? 1 : 0])],
      )
    }
    await conn.commit()
    return { ok: true, lots: rows.length }
  } catch (err) {
    await conn.rollback()
    throw err
  } finally {
    conn.release()
  }
}

/** Platform settings that are single JSON documents. */
export async function saveSetting(key, value) {
  const allowed = ['financeConfig', 'withdrawalWindow', 'ceoDelegation']
  if (!allowed.includes(key)) {
    throw Object.assign(new Error(`unknown setting "${key}"`), { status: 400 })
  }
  await pool.query(
    `INSERT INTO app_settings (setting_key, value, updated_at) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE value = VALUES(value), updated_at = VALUES(updated_at)`,
    [key, JSON.stringify(value ?? null), new Date().toISOString().slice(0, 23).replace('T', ' ')],
  )
  return { ok: true }
}
