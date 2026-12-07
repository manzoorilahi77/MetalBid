/* ---------------------------------------------------------------------------
   Indian business identifiers: GSTIN, PAN, IFSC.

   These check SHAPE and, for GSTIN, the published check character. They cannot
   say a number is registered — that needs the GST/Income Tax portals (a
   provider decision, D7). A number that passes here is well-formed and internally
   consistent; a number that fails here is certainly wrong.

   The client has the same rules in src/lib/validators.ts; the server repeats
   them because the client is not a control.
--------------------------------------------------------------------------- */

const GSTIN_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const GSTIN_SHAPE = /^(\d{2})([A-Z]{5}\d{4}[A-Z])([1-9A-Z])Z([0-9A-Z])$/
/* State and union-territory codes in use (01-38, plus 97 other territory and 99 centre). */
const GSTIN_STATES = new Set([
  ...Array.from({ length: 38 }, (_, i) => String(i + 1).padStart(2, '0')), '97', '99',
])

export const PAN_SHAPE = /^[A-Z]{5}[0-9]{4}[A-Z]$/
/* 4th character is the holder type: company, person, firm, HUF, AOP, trust, ... */
const PAN_HOLDER_TYPES = 'ABCFGHJLPT'

export const IFSC_SHAPE = /^[A-Z]{4}0[A-Z0-9]{6}$/

export const normalizeId = (value) => String(value ?? '').trim().toUpperCase().replace(/\s+/g, '')

function gstinCheckChar(first14) {
  let sum = 0
  for (let i = 0; i < 14; i += 1) {
    const value = GSTIN_CHARS.indexOf(first14[i])
    if (value < 0) return null
    const product = value * (i % 2 === 0 ? 1 : 2)
    sum += Math.floor(product / 36) + (product % 36)
  }
  return GSTIN_CHARS[(36 - (sum % 36)) % 36]
}

/** @returns {string|null} a reason, or null when the GSTIN is well-formed. */
export function gstinProblem(raw) {
  const g = normalizeId(raw)
  const m = GSTIN_SHAPE.exec(g)
  if (!m) return 'GSTIN must be 15 characters, like 29ABCDE1234F1Z5'
  if (!GSTIN_STATES.has(m[1])) return 'GSTIN starts with an unknown state code'
  if (panProblem(m[2])) return 'The PAN inside this GSTIN is not valid'
  if (gstinCheckChar(g.slice(0, 14)) !== g[14]) return 'GSTIN check character does not match - re-check the number'
  return null
}

export function panProblem(raw) {
  const p = normalizeId(raw)
  if (!PAN_SHAPE.test(p)) return 'PAN must be 10 characters, like ABCDE1234F'
  if (!PAN_HOLDER_TYPES.includes(p[3])) return 'PAN has an unknown holder-type letter'
  return null
}

export function ifscProblem(raw) {
  return IFSC_SHAPE.test(normalizeId(raw)) ? null : 'IFSC must be 11 characters, like HDFC0001234'
}

/** The PAN is characters 3-12 of a GSTIN. */
export const panOfGstin = (gstin) => normalizeId(gstin).slice(2, 12)

/** Both given: they have to belong together. */
export function gstinPanMismatch(gstin, pan) {
  return panOfGstin(gstin) === normalizeId(pan) ? null : 'The PAN does not match the PAN inside the GSTIN'
}
