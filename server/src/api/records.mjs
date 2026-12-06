/* ---------------------------------------------------------------------------
   Server-side record helpers shared by the write paths: ids, notifications and
   audit rows that the SERVER authors (as opposed to rows a client posts through
   /api/mutate). Each takes the caller's connection so the row lands in the same
   transaction as the change it describes.
--------------------------------------------------------------------------- */
import { toDbDateTime } from '../time.mjs'
import { newId } from '../auth/tokens.mjs'

export { newId }

/** One notification for one user. */
export async function notifyUser(conn, userId, kind, title, body, href = null) {
  await conn.execute(
    `INSERT INTO notifications (id, user_id, kind, title, body, at, is_read, href)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?)`,
    [newId('ntf'), userId, kind, String(title).slice(0, 191), body, toDbDateTime(new Date()), href])
}

/** The same notification for every active user holding one of `roles`. */
export async function notifyRoles(conn, roles, kind, title, body, href = null) {
  const [users] = await conn.query(
    `SELECT id FROM users WHERE role IN (${roles.map(() => '?').join(',')}) AND status = 'active'`, roles)
  for (const u of users) await notifyUser(conn, u.id, kind, title, body, href)
}

/** An audit row authored by the server on behalf of a verified actor. `actorId`
 *  always comes from the session or the job, never from a request body. */
export async function writeAudit(conn, { actorId, action, target, detail, severity = 'info' }) {
  await conn.execute(
    `INSERT INTO audit_events (id, at, actor_id, action, target, detail, severity)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [newId('aud'), toDbDateTime(new Date()), actorId, action, String(target ?? '').slice(0, 191),
     String(detail ?? ''), severity])
}
