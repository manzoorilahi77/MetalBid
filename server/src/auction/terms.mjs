/* A buyer's acceptance of a catalogue's terms (FB-041). Recorded once per user,
   catalogue and terms version, so it survives a reload and can be produced later. */
import { pool } from '../db/pool.mjs'
import { toDbDateTime } from '../lib/time.mjs'
import { newId } from '../lib/records.mjs'
import { id as idField } from '../http/validate.mjs'

const fail = (status, code, message) => Object.assign(new Error(message), { status, code, expected: true })

export async function acceptCatalogueTerms({ auth, catalogueId, ip, userAgent }) {
  if (auth.role !== 'buyer') throw fail(403, 'forbidden', 'Only a buyer accepts a catalogue\'s terms')
  const id = idField(catalogueId, 'catalogueId')
  const [[cat]] = await pool.query(
    `SELECT c.id, COALESCE(t.version, 'v1') AS version FROM catalogues c LEFT JOIN terms_sets t ON t.id = c.terms_set_id WHERE c.id = ?`, [id])
  if (!cat) throw fail(404, 'not_found', 'No such catalogue')
  const [[done]] = await pool.query(
    'SELECT id FROM terms_acceptances WHERE user_id = ? AND catalogue_id = ? AND terms_version = ? LIMIT 1', [auth.userId, id, cat.version])
  if (!done) {
    await pool.execute(
      `INSERT INTO terms_acceptances (id, user_id, terms_version, accepted_at, ip, user_agent, catalogue_id) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [newId('tac'), auth.userId, cat.version, toDbDateTime(new Date()), ip ? String(ip).slice(0, 64) : null,
       userAgent ? String(userAgent).slice(0, 255) : null, id])
  }
  return { ok: true, catalogueId: id, version: cat.version }
}

/** { catalogueId: version } for what this buyer has accepted. */
export async function termsAcceptedBy(userId) {
  const [rows] = await pool.query(
    'SELECT catalogue_id, terms_version FROM terms_acceptances WHERE user_id = ? AND catalogue_id IS NOT NULL ORDER BY accepted_at', [userId])
  return Object.fromEntries(rows.map((r) => [r.catalogue_id, r.terms_version]))
}
