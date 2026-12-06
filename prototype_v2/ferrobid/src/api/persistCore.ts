/* ---------------------------------------------------------------------------
   The pure rules of store persistence, kept apart from the store subscription
   so they can be tested without a store or a network.

   FB-036 / FB-054. The first version of the queue retried every failed batch
   forever, every 120 ms, whatever the reason. One rejected row (a server rule
   the client does not know) therefore became a request storm that ended in
   HTTP 429 for the whole account. The rules below decide, for each failure,
   whether to wait and retry or to give up on the change and put the screen
   back as it was.
--------------------------------------------------------------------------- */
import { ApiError } from './client'

export type Row = Record<string, unknown>

export interface QueuedOp {
  entity: string
  slice: string
  op: 'upsert' | 'delete'
  row: Row
  /** The row as it was before this change; undefined for a new row. */
  prev?: Row
}

/** Composite-keyed slices: rows have no `id`, so identity is these fields. */
export const COMPOSITE_KEYS: Record<string, string[]> = {
  watchlist: ['buyerId', 'catalogueId'],
  autoBids: ['buyerId', 'lotId'],
  resultConfirmations: ['catalogueId'],
  roleRegistry: ['key'],
  masterCategories: ['key'],
  masterUoms: ['code'],
}

export const identity = (slice: string, row: Row): string => {
  const keys = COMPOSITE_KEYS[slice]
  return keys ? keys.map((k) => String(row[k])).join('|') : String(row.id)
}

/* ------------------------------ server-owned data ----------------------------- */

/** New rows in these slices are created by the server, never posted by a client:
 *  a bid is placed through /api/bids, which checks eligibility and serialises. */
const SERVER_CREATES = new Set(['bids'])

/** Slices a signed-in role must not write at all, because the server computes
 *  them from the role's own actions (buyer EMD and bids move wallets and lots)
 *  or because the role is not allowed to (anonymous visitors). */
const ROLE_READ_ONLY: Record<string, Set<string>> = {
  buyer: new Set(['lots', 'wallets']),
  seller: new Set(['wallets']),
  /* The server moves forfeited EMD itself; the CEO never edits a wallet. */
  ceo: new Set(['wallets']),
  guest: new Set(['*']), guest1: new Set(['*']), guest_buyer: new Set(['*']),
}

export function isReadOnlyFor(slice: string, role: string): boolean {
  const set = ROLE_READ_ONLY[role]
  return !!set && (set.has('*') || set.has(slice))
}

/** Rows that are new or whose object reference changed, plus rows that vanished. */
export function diffSlice(
  slice: string, entity: string, before: Row[] | undefined, after: Row[] | undefined,
): QueuedOp[] {
  if (before === after || !after) return []
  const ops: QueuedOp[] = []
  const beforeById = new Map<string, Row>()
  for (const row of before ?? []) beforeById.set(identity(slice, row), row)

  const seen = new Set<string>()
  for (const row of after) {
    const id = identity(slice, row)
    seen.add(id)
    const prev = beforeById.get(id)
    if (prev === row) continue
    if (!prev && SERVER_CREATES.has(slice)) continue
    ops.push({ entity, slice, op: 'upsert', row, prev })
  }
  /* Gone from the array = deleted. Un-shortlisting a catalogue removes its
     watchlist row, and without this it would come back on the next load. */
  for (const [id, row] of beforeById) {
    if (!seen.has(id)) ops.push({ entity, slice, op: 'delete', row, prev: row })
  }
  return ops
}

/* --------------------------------- failures ---------------------------------- */

export type Failure = 'transient' | 'permanent'

/** Retry only what could succeed later. A server that says "no" (400-class)
 *  will say it again, so repeating the request helps nobody. */
export function classifyError(err: unknown): Failure {
  if (!(err instanceof ApiError)) return 'transient'
  const s = err.status
  if (s === 0 || s >= 500 || s === 408 || s === 429) return 'transient'
  /* 401 after a failed token refresh: the session is gone. Keep the change and
     wait; signing in again lets the queue drain. */
  if (s === 401) return 'transient'
  return 'permanent'
}

/** Exponential back-off with jitter: ~1 s, 2 s, 4 s ... capped at 30 s. */
export function backoffDelay(attempt: number, random: () => number = Math.random): number {
  const base = Math.min(30_000, 1_000 * 2 ** Math.max(0, attempt))
  return Math.round(base * (0.5 + random() * 0.5))
}

/* --------------------------------- rollback --------------------------------- */

/** The slices as they should be after the given ops are undone. Undoes in
 *  reverse so two edits to one row land back on the original. */
export function rollbackSlices(state: Record<string, unknown>, ops: QueuedOp[]): Record<string, Row[]> {
  const out: Record<string, Row[]> = {}
  for (const op of [...ops].reverse()) {
    const rows = out[op.slice] ?? [...((state[op.slice] as Row[] | undefined) ?? [])]
    const id = identity(op.slice, op.row)
    const at = rows.findIndex((r) => identity(op.slice, r) === id)
    if (op.op === 'upsert') {
      if (op.prev) { if (at >= 0) rows[at] = op.prev; else rows.push(op.prev) }
      else if (at >= 0) rows.splice(at, 1)
    } else if (op.prev && at < 0) {
      rows.push(op.prev)
    }
    out[op.slice] = rows
  }
  return out
}
