/* ---------------------------------------------------------------------------
   Platform settings (app_settings): financeConfig, withdrawalWindow,
   ceoDelegation.

   FB-050 / FB-055. The old endpoint wrote any JSON for any admin: one partial
   financeConfig turned every Finance and CEO dashboard into NaN, and the CEO
   could not set their own delegation because the route allowed only admins.
   Now each key has an owner list, a schema, a merge against the stored value,
   and a before/after audit row written in the same transaction.
--------------------------------------------------------------------------- */
import { pool } from '../db/pool.mjs'
import { ADMIN_ROLES, hasRole, isStaff } from '../auth/roles.mjs'
import { invalid } from '../http/validate.mjs'
import { writeAudit } from '../lib/records.mjs'
import { IST_OFFSET_MINUTES } from '../lib/time.mjs'

const forbidden = (message) =>
  Object.assign(new Error(message), { status: 403, code: 'forbidden', expected: true })

/** Who may change each setting. The Super Admin satisfies any list that does
 *  not name the CEO; ceoDelegation names both explicitly. */
export const SETTING_OWNERS = {
  financeConfig: ADMIN_ROLES,
  withdrawalWindow: ADMIN_ROLES,
  ceoDelegation: ['ceo', 'super_admin'],
  publicContact: ADMIN_ROLES,
}

/** Server-side copy of the platform money rules, used to complete a partial
 *  document. Mirrors DEFAULT_FINANCE_CONFIG in the frontend. */
export const DEFAULT_FINANCE_CONFIG = {
  emdPct: 5, emdMin: 10_000, emdCap: 500_000, emdReleaseHours: 24,
  gstPct: 18, tcsPct: 1,
  bidValidityDays: 7, paymentWindowDays: 7, groundRentPerDayPerMt: 50,
  buyerPremiumPct: 1, sellerCommissionPct: 10, listingFeePerLot: 0,
  ceoForfeitureFrom: 150_000, ceoRefundFrom: 250_000,
  ceoPublishValueFrom: 5_000_000, withdrawalSecondSignatureFrom: 200_000,
  /* Bidding rules (D1, D6). A lot or catalogue may override the first three.
     bidMaxJumpPct 0 means no cap; bidConfirmJumpPct is the "are you sure" level. */
  bidConfirmJumpPct: 20, bidMaxJumpPct: 0, minNoticeHours: 24,
}

const FINANCE_RULES = {
  emdPct: { max: 100 }, emdMin: {}, emdCap: {}, emdReleaseHours: { max: 720, int: true },
  gstPct: { max: 100 }, tcsPct: { max: 100 },
  bidValidityDays: { max: 365, int: true }, paymentWindowDays: { max: 365, int: true },
  groundRentPerDayPerMt: {}, buyerPremiumPct: { max: 100 }, sellerCommissionPct: { max: 100 },
  listingFeePerLot: {}, ceoForfeitureFrom: {}, ceoRefundFrom: {}, ceoPublishValueFrom: {},
  withdrawalSecondSignatureFrom: {},
  bidConfirmJumpPct: { max: 1000 }, bidMaxJumpPct: { max: 1000 }, minNoticeHours: { max: 720, int: true },
}
const MONEY_MAX = 1e12

export async function readSetting(key, conn = pool) {
  const [rows] = await conn.query('SELECT value FROM app_settings WHERE setting_key = ? LIMIT 1', [key])
  const raw = rows[0]?.value
  if (raw === undefined || raw === null) return null
  if (typeof raw !== 'string') return raw
  try { return JSON.parse(raw) } catch { return null }
}

function validateFinanceConfig(value, current) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid('financeConfig must be an object')
  for (const k of Object.keys(value)) {
    if (!(k in FINANCE_RULES)) throw invalid(`Unknown finance setting "${k}"`)
  }
  const merged = { ...DEFAULT_FINANCE_CONFIG, ...(current && typeof current === 'object' ? current : {}), ...value }
  for (const [k, rule] of Object.entries(FINANCE_RULES)) {
    const v = merged[k]
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > (rule.max ?? MONEY_MAX)) {
      throw invalid(`${k} must be a number between 0 and ${rule.max ?? MONEY_MAX}`)
    }
    if (rule.int && !Number.isInteger(v)) throw invalid(`${k} must be a whole number`)
  }
  if (merged.emdMin > merged.emdCap) throw invalid('The minimum EMD cannot exceed the EMD cap')
  return Object.fromEntries(Object.keys(FINANCE_RULES).map((k) => [k, merged[k]]))
}

/** Is this instant inside the configured withdrawal window? Same rule as the web
 *  app's `withinWithdrawalWindow`: IST weekday, start inclusive, end exclusive. */
export function withinWithdrawalWindow(config, nowMs) {
  if (!config || !Array.isArray(config.days)) return false
  const ist = new Date(nowMs + IST_OFFSET_MINUTES * 60_000)
  const minutes = ist.getUTCHours() * 60 + ist.getUTCMinutes()
  const start = config.startHour * 60 + config.startMinute
  const end = config.endHour * 60 + config.endMinute
  return config.days.includes(ist.getUTCDay()) && minutes >= start && minutes < end
}

function validateWithdrawalWindow(value) {
  const f = ['startHour', 'startMinute', 'endHour', 'endMinute']
  if (!value || typeof value !== 'object') throw invalid('withdrawalWindow must be an object')
  for (const k of f) {
    if (!Number.isInteger(value[k])) throw invalid(`${k} must be a whole number`)
  }
  if (value.startHour < 0 || value.startHour > 23 || value.endHour < 0 || value.endHour > 23
      || value.startMinute < 0 || value.startMinute > 59 || value.endMinute < 0 || value.endMinute > 59) {
    throw invalid('Hours must be 0-23 and minutes 0-59')
  }
  if (value.startHour * 60 + value.startMinute >= value.endHour * 60 + value.endMinute) {
    throw invalid('The window must end after it starts')
  }
  /* Weekdays as 0 (Sunday) to 6, the same numbering the web app uses. Dropping
     this field would leave a window nobody can ever be inside, or one that
     crashes the clients that read it. An empty list means withdrawals are off. */
  const days = value.days
  if (!Array.isArray(days) || days.length > 7 || days.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) {
    throw invalid('days must be a list of weekday numbers 0 (Sunday) to 6')
  }
  return { ...Object.fromEntries(f.map((k) => [k, value[k]])), days: [...new Set(days)].sort((a, b) => a - b) }
}

/** Contact details shown on the public site (D10). Every field is optional and
 *  starts empty: nothing here is invented, an administrator fills it in. */
function validatePublicContact(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid('publicContact must be an object')
  const text = (v, field, max) => {
    if (v === undefined || v === null || v === '') return null
    if (typeof v !== 'string' || v.length > max) throw invalid(`${field} must be text of at most ${max} characters`)
    return v.trim() || null
  }
  const mail = (v, field) => {
    const t = text(v, field, 191)
    if (t && !/^[^\s@]+@[^\s@.]+\.[^\s@]{2,}$/.test(t)) throw invalid(`${field} is not a valid email address`)
    return t
  }
  let officer = null
  if (value.grievanceOfficer) {
    const o = value.grievanceOfficer
    if (typeof o !== 'object' || Array.isArray(o)) throw invalid('grievanceOfficer must be an object')
    officer = {
      name: text(o.name, 'Officer name', 120), email: mail(o.email, 'Officer email'),
      phone: text(o.phone, 'Officer phone', 32), address: text(o.address, 'Officer address', 500),
    }
    if (!officer.name || !officer.email) throw invalid('A grievance officer needs at least a name and an email address')
  }
  return {
    grievanceOfficer: officer, supportEmail: mail(value.supportEmail, 'Support email'),
    supportPhone: text(value.supportPhone, 'Support phone', 32), registeredAddress: text(value.registeredAddress, 'Registered address', 500),
  }
}

async function validateCeoDelegation(value, auth) {
  if (value === null || value === undefined) return null
  if (typeof value !== 'object' || Array.isArray(value)) throw invalid('ceoDelegation must be an object or null')
  if (typeof value.toUserId !== 'string' || !/^[A-Za-z0-9_.:-]{1,64}$/.test(value.toUserId)) {
    throw invalid('Choose who to delegate to')
  }
  if (typeof value.until !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value.until)
      || Number.isNaN(Date.parse(`${value.until}T00:00:00Z`))) {
    throw invalid('until must be a date (yyyy-mm-dd)')
  }
  const today = new Date().toISOString().slice(0, 10)
  if (value.until < today) throw invalid('The delegation end date is in the past')
  const [[to]] = await pool.query('SELECT id, role, status FROM users WHERE id = ?', [value.toUserId])
  if (!to || to.status !== 'active' || !isStaff(to.role) || to.role === 'ceo') {
    throw invalid('A delegate must be an active staff member other than the CEO')
  }
  const note = typeof value.note === 'string' ? value.note.slice(0, 500) : undefined
  return { toUserId: value.toUserId, until: value.until, ...(note ? { note } : {}),
           setBy: auth.userId, setAt: new Date().toISOString() }
}

/** Validate and store one setting. Returns the stored (normalised) value. */
export async function saveSettingChecked({ auth, key, value }) {
  const owners = SETTING_OWNERS[key]
  if (!owners) throw invalid(`unknown setting "${key}"`)
  if (!auth || !hasRole(auth.role, owners)) throw forbidden('Your role cannot change this setting')

  const before = await readSetting(key)
  let after
  if (key === 'financeConfig') after = validateFinanceConfig(value, before)
  else if (key === 'withdrawalWindow') after = validateWithdrawalWindow(value)
  else if (key === 'publicContact') after = validatePublicContact(value)
  else after = await validateCeoDelegation(value, auth)

  const conn = await pool.getConnection()
  await conn.beginTransaction()
  try {
    await conn.query(
      `INSERT INTO app_settings (setting_key, value, updated_at) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE value = VALUES(value), updated_at = VALUES(updated_at)`,
      [key, JSON.stringify(after), new Date().toISOString().slice(0, 23).replace('T', ' ')])
    await writeAudit(conn, {
      actorId: auth.userId, action: `setting.${key}`, target: key, severity: 'warning',
      detail: `before=${JSON.stringify(before)} after=${JSON.stringify(after)}`.slice(0, 3000),
    })
    await conn.commit()
  } catch (err) {
    await conn.rollback()
    throw err
  } finally {
    conn.release()
  }
  return { ok: true, value: after }
}
