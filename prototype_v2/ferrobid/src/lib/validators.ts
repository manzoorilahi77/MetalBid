/* ---------------------------------------------------------------------------
   Shape checks for the identifiers and passwords people type (FB-009, FB-007).

   These mirror server/src/api/identifiers.mjs and server/src/auth/password.mjs.
   The client runs them so a typo is caught before a round trip; the server runs
   them again because the client is not a control. A value that passes here is
   well-formed, not proven real - registration of a GSTIN or PAN is a portal
   lookup (decision D7).
--------------------------------------------------------------------------- */

const GSTIN_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const GSTIN_SHAPE = /^(\d{2})([A-Z]{5}\d{4}[A-Z])([1-9A-Z])Z([0-9A-Z])$/
const GSTIN_STATES = new Set([
  ...Array.from({ length: 38 }, (_, i) => String(i + 1).padStart(2, '0')), '97', '99',
])
const PAN_SHAPE = /^[A-Z]{5}[0-9]{4}[A-Z]$/
const PAN_HOLDER_TYPES = 'ABCFGHJLPT'
const IFSC_SHAPE = /^[A-Z]{4}0[A-Z0-9]{6}$/

export const normalizeId = (value: unknown): string =>
  String(value ?? '').trim().toUpperCase().replace(/\s+/g, '')

function gstinCheckChar(first14: string): string | null {
  let sum = 0
  for (let i = 0; i < 14; i += 1) {
    const value = GSTIN_CHARS.indexOf(first14[i])
    if (value < 0) return null
    const product = value * (i % 2 === 0 ? 1 : 2)
    sum += Math.floor(product / 36) + (product % 36)
  }
  return GSTIN_CHARS[(36 - (sum % 36)) % 36]
}

export function panProblem(raw: unknown): string | null {
  const p = normalizeId(raw)
  if (!PAN_SHAPE.test(p)) return 'PAN must be 10 characters, like ABCDE1234F'
  if (!PAN_HOLDER_TYPES.includes(p[3])) return 'PAN has an unknown holder-type letter'
  return null
}

export function gstinProblem(raw: unknown): string | null {
  const g = normalizeId(raw)
  const m = GSTIN_SHAPE.exec(g)
  if (!m) return 'GSTIN must be 15 characters, like 29ABCDE1234F1Z5'
  if (!GSTIN_STATES.has(m[1])) return 'GSTIN starts with an unknown state code'
  if (panProblem(m[2])) return 'The PAN inside this GSTIN is not valid'
  if (gstinCheckChar(g.slice(0, 14)) !== g[14]) return 'GSTIN check character does not match - re-check the number'
  return null
}

export const ifscProblem = (raw: unknown): string | null =>
  IFSC_SHAPE.test(normalizeId(raw)) ? null : 'IFSC must be 11 characters, like HDFC0001234'

/** The PAN is characters 3-12 of a GSTIN. */
export const panOfGstin = (gstin: unknown): string => normalizeId(gstin).slice(2, 12)

export const gstinPanMismatch = (gstin: unknown, pan: unknown): string | null =>
  panOfGstin(gstin) === normalizeId(pan) ? null : 'The PAN does not match the PAN inside the GSTIN'

/** A 10-digit Indian mobile, accepting +91 / 0 prefixes and spaces. */
export function normalizePhone(raw: unknown): string | null {
  const digits = String(raw ?? '').replace(/[^\d]/g, '')
  const local = digits.length === 12 && digits.startsWith('91') ? digits.slice(2)
    : digits.length === 11 && digits.startsWith('0') ? digits.slice(1) : digits
  return /^[6-9]\d{9}$/.test(local) ? local : null
}

/* ------------------------------- passwords -------------------------------- */

export const PASSWORD_MIN = 12
export const PASSWORD_MAX = 200
const BANNED = new Set([
  'password', 'password123', 'passw0rd', '123456789012', 'qwertyuiop12',
  'admin@123456', 'ferrobid@123', 'welcome@1234', 'changeme1234', 'letmein12345',
])

/** The server's password rule: length first, no composition rituals. */
export function passwordProblem(plain: string, who: { email?: string; name?: string } = {}): string | null {
  if (typeof plain !== 'string' || !plain) return 'A password is required'
  const pw = plain.normalize('NFKC')
  if (pw.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters`
  if (pw.length > PASSWORD_MAX) return `Use at most ${PASSWORD_MAX} characters`
  if (pw.trim() !== pw) return 'Remove the leading or trailing spaces'
  if (new Set(pw).size < 4) return 'Use a mix of characters, not one repeated'
  if (BANNED.has(pw.toLowerCase())) return 'That password is too common'
  const lower = pw.toLowerCase()
  const local = who.email ? who.email.split('@')[0]?.toLowerCase() : ''
  if (local && local.length >= 4 && lower.includes(local)) return 'Do not put your email in your password'
  if (who.name && who.name.length >= 4 && lower.includes(who.name.toLowerCase())) return 'Do not put your name in your password'
  return null
}
