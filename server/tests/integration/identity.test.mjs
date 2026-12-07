/* ---------------------------------------------------------------------------
   Phase P5 — identity.

   FB-007  registration is a real account, verified by a one-time code
   FB-038  forgot / reset password is a real flow
   FB-009  GSTIN / PAN / IFSC validation (server half)
   FB-018  sign-out ends access tokens at once; staff tokens are short
   FB-023  must_change_password is enforced
   FB-031  impersonation is audited, flagged through refresh and cannot move money
   FB-033  lockout is per account+address with back-off
   FB-073  unknown / locked / wrong-password take the same work

   Everything runs the real functions against the real (disposable) database.
   The HTTP layer is covered by calling the middleware directly.
--------------------------------------------------------------------------- */
import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import { pool, closePool } from '../../src/db/pool.mjs'
import { toDbDateTime } from '../../src/lib/time.mjs'
import * as auth from '../../src/auth/authService.mjs'
import * as reg from '../../src/auth/registration.mjs'
import { outbox } from '../../src/notify/provider.mjs'
import { authenticate, enforcePasswordChange, refuseWhenImpersonated, invalidateAllUsers, invalidateSessions }
  from '../../src/auth/middleware.mjs'
import { signAccessToken } from '../../src/auth/tokens.mjs'
import { setPasswordDirect } from '../../src/auth/authService.mjs'
import { authorizeOps } from '../../src/persistence/policy.mjs'
import { applyMutations } from '../../src/persistence/mutate.mjs'
import { placeBid } from '../../src/auction/bidding.mjs'
import { gstinProblem, panProblem, ifscProblem, gstinPanMismatch } from '../../src/lib/identifiers.mjs'
import { resetDb, ids } from './helpers/reset.mjs'

before(async () => { await resetDb() })
beforeEach(async () => {
  await resetDb()
  outbox.length = 0
  invalidateAllUsers(); invalidateSessions()
  auth.throttle.pairFailures = 100
  auth.throttle.ipFailures = 500
})
after(async () => { await closePool() })

const PW = 'Correct-Horse-Battery-9'
const one = async (sql, params = []) => {
  const row = (await pool.query(sql, params))[0][0]
  /* COUNT(*) comes back as a string under bigNumberStrings */
  if (row && row.n !== undefined) row.n = Number(row.n)
  return row
}
const code = (c, status) => (err) => {
  assert.equal(err.code, c, `expected ${c}, got ${err.code}: ${err.message}`)
  if (status) assert.equal(err.status, status)
  return true
}
const lastCode = () => /Use (\d{6}) to/.exec(outbox.at(-1).text)[1]

const GOOD = {
  role: 'buyer', name: 'Ravi Kumar', firm: 'Kumar Metals', email: 'ravi@kumarmetals.example',
  phone: '9876543210', password: PW, acceptTerms: true, ip: '10.0.0.1',
}

async function giveLogin(userId, email, password = PW, patch = {}) {
  await pool.query('UPDATE users SET login_email = ?, email = ? WHERE id = ?', [email, email, userId])
  await setPasswordDirect({ userId, password })
  if (patch.mustChange) await pool.query('UPDATE users SET must_change_password = 1 WHERE id = ?', [userId])
}
const signIn = (identifier, password = PW, ip = '10.0.0.9') => auth.login({ identifier, password, ip, userAgent: 'test' })

/** Run the access-token middleware the way Express would. */
async function authenticateWith(accessToken) {
  const req = { headers: { authorization: `Bearer ${accessToken}` }, path: '/api/anything' }
  await new Promise((resolve, reject) => authenticate(req, {}, (err) => (err ? reject(err) : resolve())))
  return req.auth ?? null
}
const gate = (req) => new Promise((resolve) => enforcePasswordChange(req, {}, resolve))

/* ============================ FB-007 registration ============================ */

test('FB-007 — registering creates a pending account row, a terms record, and sends a code that is never returned', async () => {
  const res = await reg.register(GOOD)
  assert.equal(res.ok, true)
  assert.equal(JSON.stringify(res).match(/\d{6}/), null, 'the response must not contain the code')

  const u = await one('SELECT * FROM users WHERE login_email = ?', [GOOD.email])
  assert.equal(u.status, 'pending')
  assert.equal(u.kyc_status, 'none')
  assert.equal(u.role, 'buyer')
  assert.equal(Number(u.seller_verified), 0)
  assert.equal(u.phone, '9876543210')
  assert.match(u.password_hash, /^scrypt\$/)
  assert.ok(!u.password_hash.includes(PW))
  assert.equal((await one('SELECT COUNT(*) n FROM terms_acceptances WHERE user_id = ?', [u.id])).n, 1)
  assert.equal(outbox.length, 1)
  assert.equal(outbox[0].to, GOOD.email)
})

test('FB-007 — a pending account cannot sign in, and wrong credentials read the same', async () => {
  await reg.register(GOOD)
  const err = await signIn(GOOD.email).catch((e) => e)
  assert.equal(err.status, 401)
  assert.equal(err.code, 'invalid_credentials')
})

test('FB-007 — the right code activates the account and signs it in; the account still cannot bid before KYC', async () => {
  await reg.register(GOOD)
  const session = await reg.verifyRegistration({ email: GOOD.email, code: lastCode(), ip: '10.0.0.1' })
  assert.ok(session.accessToken)
  assert.equal(session.user.role, 'buyer')
  const u = await one('SELECT status, email_verified_at, kyc_status FROM users WHERE login_email = ?', [GOOD.email])
  assert.equal(u.status, 'active')
  assert.ok(u.email_verified_at)
  assert.equal(u.kyc_status, 'none')

  /* signed in with the password too */
  assert.ok((await signIn(GOOD.email)).accessToken)

  /* but a new account is not a bidder */
  await assert.rejects(
    () => placeBid({ lotId: ids.lots.fwd, bidderId: session.user.id, rate: 30_000 }),
    code('not_approved', 403))
})

test('FB-007 — staff are told a new registration is waiting; the audit trail names the account', async () => {
  await reg.register(GOOD)
  await reg.verifyRegistration({ email: GOOD.email, code: lastCode() })
  const n = await one(`SELECT COUNT(*) n FROM notifications WHERE user_id = ? AND kind = 'kyc'`, [ids.users.subAdmin])
  assert.equal(n.n, 1)
  const a = await one(`SELECT COUNT(*) n FROM audit_events WHERE action = 'account.registered'`)
  assert.equal(a.n, 1)
})

test('FB-007 — a wrong code is refused; five wrong codes lock the challenge even for the right code', async () => {
  await reg.register(GOOD)
  const right = lastCode()
  const wrong = right === '000000' ? '111111' : '000000'
  for (let i = 0; i < 5; i += 1) {
    await assert.rejects(() => reg.verifyRegistration({ email: GOOD.email, code: wrong }), code('invalid_code', 400))
  }
  await assert.rejects(() => reg.verifyRegistration({ email: GOOD.email, code: right }), code('otp_locked', 429))
  assert.equal((await one('SELECT status FROM users WHERE login_email = ?', [GOOD.email])).status, 'pending')

  /* a fresh code works, the locked one does not */
  await reg.resendRegistrationCode({ email: GOOD.email })
  const fresh = lastCode()
  assert.ok((await reg.verifyRegistration({ email: GOOD.email, code: fresh })).accessToken)
})

test('FB-007 — a code works once, and an expired code does not work', async () => {
  await reg.register(GOOD)
  const first = lastCode()
  await reg.verifyRegistration({ email: GOOD.email, code: first })
  await assert.rejects(() => reg.verifyRegistration({ email: GOOD.email, code: first }), code('invalid_code', 400))

  await reg.register({ ...GOOD, email: 'late@kumarmetals.example', phone: '9876500001' })
  await pool.query(`UPDATE otp_challenges SET expires_at = ? WHERE destination = 'late@kumarmetals.example'`,
    [toDbDateTime(new Date(Date.now() - 1000))])
  await assert.rejects(
    () => reg.verifyRegistration({ email: 'late@kumarmetals.example', code: lastCode() }), code('invalid_code', 400))
})

test('FB-007 — asking for a new code retires the old one', async () => {
  await reg.register(GOOD)
  const old = lastCode()
  await reg.resendRegistrationCode({ email: GOOD.email })
  const fresh = lastCode()
  if (old !== fresh) {
    await assert.rejects(() => reg.verifyRegistration({ email: GOOD.email, code: old }), code('invalid_code'))
  }
  assert.ok((await reg.verifyRegistration({ email: GOOD.email, code: fresh })).accessToken)
})

test('FB-007 — resending for an address that is not registered says nothing', async () => {
  const r = await reg.resendRegistrationCode({ email: 'nobody@example.com' })
  assert.deepEqual(r, { ok: true })
  assert.equal(outbox.length, 0)
})

test('FB-007 — duplicate e-mail, mobile number and GSTIN are refused', async () => {
  const gstin = '27AAPFU0939F1ZV'
  await reg.register({ ...GOOD, gstin })
  await reg.verifyRegistration({ email: GOOD.email, code: lastCode() })

  await assert.rejects(() => reg.register({ ...GOOD, phone: '9876500002' }), code('already_registered', 409))
  await assert.rejects(
    () => reg.register({ ...GOOD, email: 'other@kumarmetals.example' }), code('phone_in_use', 409))
  await assert.rejects(
    () => reg.register({ ...GOOD, email: 'other@kumarmetals.example', phone: '9876500003', gstin }),
    code('gstin_in_use', 409))
})

test('FB-007 — a registration that never verified can be taken over by the address\'s real owner', async () => {
  await reg.register({ ...GOOD, name: 'Squatter One' })
  await reg.register({ ...GOOD, name: 'Real Owner', password: 'Another-Long-Pass-77' })
  const rows = (await pool.query('SELECT name FROM users WHERE login_email = ?', [GOOD.email]))[0]
  assert.equal(rows.length, 1)
  assert.equal(rows[0].name, 'Real Owner')
  await reg.verifyRegistration({ email: GOOD.email, code: lastCode() })
  assert.ok((await signIn(GOOD.email, 'Another-Long-Pass-77')).accessToken)
  await assert.rejects(() => signIn(GOOD.email, PW), code('invalid_credentials', 401))
})

for (const [label, patch, expected] of [
  ['an invalid role', { role: 'ceo' }, 400],
  ['a one-letter name', { name: 'R' }, 400],
  ['a bad e-mail address', { email: 'not-an-email' }, 400],
  ['a short mobile number', { phone: '12345' }, 400],
  ['a landline-looking mobile', { phone: '1234567890' }, 400],
  ['a weak password', { password: 'short' }, 400],
  ['a password that contains the e-mail name', { password: 'ravi-ravi-ravi-ravi-1' }, 400],
  ['terms not accepted', { acceptTerms: false }, 400],
  ['terms missing', { acceptTerms: undefined }, 400],
  ['a malformed GSTIN', { gstin: '123' }, 400],
  ['a GSTIN with a wrong check character', { gstin: '27AAPFU0939F1ZX' }, 400],
  ['a PAN that does not belong to the GSTIN', { gstin: '27AAPFU0939F1ZV', pan: 'ABCDE1234F' }, 400],
  ['a malformed PAN', { pan: 'ABC' }, 400],
]) {
  test(`FB-007 — registration refuses ${label}`, async () => {
    await assert.rejects(() => reg.register({ ...GOOD, ...patch }), (err) => err.status === expected && err.expected)
    assert.equal((await one('SELECT COUNT(*) n FROM users WHERE login_email = ?', [GOOD.email])).n, 0)
    assert.equal(outbox.length, 0)
  })
}

test('FB-007 — a mobile number is normalised: +91 and spaces are accepted', async () => {
  await reg.register({ ...GOOD, phone: '+91 98765 43210' })
  assert.equal((await one('SELECT phone FROM users WHERE login_email = ?', [GOOD.email])).phone, '9876543210')
})

test('FB-007 — a server with no delivery says registration is closed instead of faking a code', async () => {
  process.env.OTP_DRIVER = 'none'
  try {
    await assert.rejects(() => reg.register(GOOD), code('delivery_unavailable', 503))
    assert.equal((await one('SELECT COUNT(*) n FROM users WHERE login_email = ?', [GOOD.email])).n, 0)
  } finally { process.env.OTP_DRIVER = 'memory' }
})

test('FB-007 — an unverified seller cannot list a lot; a verified one can', async () => {
  await reg.register({ ...GOOD, role: 'seller', email: 'sell@kumarmetals.example', phone: '9876500010' })
  const session = await reg.verifyRegistration({ email: 'sell@kumarmetals.example', code: lastCode() })
  const actor = { userId: session.user.id, role: 'seller' }
  const lot = { id: 'lot-new-1', lotNo: 'L-NEW-1', sellerId: actor.userId, metal: 'MS', category: 'ferrous',
    indicativeQty: 10, uom: 'MT', startRate: 30000, increment: 500, reserveRate: 31000, preBidEmd: 5000 }
  const run = async () => {
    const { ops, effects } = await authorizeOps([{ entity: 'lots', op: 'upsert', row: lot }], actor)
    return applyMutations(ops, effects)
  }
  await assert.rejects(run, code('seller_not_verified', 403))
  await pool.query('UPDATE users SET seller_verified = 1 WHERE id = ?', [actor.userId])
  await run()
  assert.equal((await one('SELECT status FROM lots WHERE id = ?', [lot.id])).status, 'pending_inspection')
})

/* ============================= FB-038 recovery ============================== */

test('FB-038 — forgot-password answers the same for a real and an unknown address; only the real one gets a code', async () => {
  await giveLogin(ids.users.buyerRich, 'rich@example.com')
  const a = await reg.forgotPassword({ identifier: 'rich@example.com' })
  const b = await reg.forgotPassword({ identifier: 'ghost@example.com' })
  assert.deepEqual(a, b)
  assert.equal(outbox.length, 1)
  assert.equal(outbox[0].to, 'rich@example.com')
})

test('FB-038 — the emailed code resets the password, ends every session and the old password stops working', async () => {
  await giveLogin(ids.users.buyerRich, 'rich@example.com')
  const before = await signIn('rich@example.com')
  await reg.forgotPassword({ identifier: 'rich@example.com' })
  await reg.recoverPassword({ identifier: 'rich@example.com', code: lastCode(), newPassword: 'Brand-New-Passphrase-42' })

  await assert.rejects(() => signIn('rich@example.com', PW), code('invalid_credentials', 401))
  assert.ok((await signIn('rich@example.com', 'Brand-New-Passphrase-42')).accessToken)
  invalidateAllUsers(); invalidateSessions()
  assert.equal(await authenticateWith(before.accessToken), null, 'the token from before the reset is dead')
})

test('FB-038 — wrong or reused recovery codes are refused; five wrong lock it; a weak new password is refused', async () => {
  await giveLogin(ids.users.buyerRich, 'rich@example.com')
  await reg.forgotPassword({ identifier: 'rich@example.com' })
  const right = lastCode()
  const wrong = right === '000000' ? '111111' : '000000'

  await assert.rejects(
    () => reg.recoverPassword({ identifier: 'rich@example.com', code: right, newPassword: 'short' }), code('weak_password', 400))
  for (let i = 0; i < 5; i += 1) {
    await assert.rejects(
      () => reg.recoverPassword({ identifier: 'rich@example.com', code: wrong, newPassword: 'Brand-New-Passphrase-42' }),
      code('invalid_code', 400))
  }
  await assert.rejects(
    () => reg.recoverPassword({ identifier: 'rich@example.com', code: right, newPassword: 'Brand-New-Passphrase-42' }),
    code('otp_locked', 429))
  await assert.rejects(
    () => reg.recoverPassword({ identifier: 'ghost@example.com', code: right, newPassword: 'Brand-New-Passphrase-42' }),
    code('invalid_code', 400))
})

test('FB-038 — the break-glass super admin is not recoverable by e-mail', async () => {
  await giveLogin(ids.users.superAdmin, 'super@example.com')
  await reg.forgotPassword({ identifier: 'super@example.com' })
  assert.equal(outbox.length, 0)
})

test('FB-038 — a suspended account gets no recovery code', async () => {
  await giveLogin(ids.users.buyerSuspended, 'susp@example.com')
  await reg.forgotPassword({ identifier: 'susp@example.com' })
  assert.equal(outbox.length, 0)
})

/* ============================== FB-009 validators ============================== */

test('FB-009 — GSTIN, PAN and IFSC validators', () => {
  assert.equal(gstinProblem('27AAPFU0939F1ZV'), null)
  assert.equal(gstinProblem(' 27aapfu0939f1zv '), null, 'case and spaces are normalised')
  for (const bad of ['123', '', '27AAPFU0939F1ZX', '99AAPFU0939F1ZV', '27AAPFU0939F1AV', '00AAPFU0939F1ZV', null]) {
    assert.ok(gstinProblem(bad), `GSTIN ${bad} should fail`)
  }
  assert.equal(panProblem('AAPFU0939F'), null)
  for (const bad of ['ABC', 'AAPFU0939', '1APFU0939F', 'AAPXU0939F', '']) assert.ok(panProblem(bad), `PAN ${bad}`)
  assert.equal(ifscProblem('HDFC0001234'), null)
  for (const bad of ['HDFC1001234', 'HDF0001234', 'HDFC000123', '']) assert.ok(ifscProblem(bad), `IFSC ${bad}`)
  assert.equal(gstinPanMismatch('27AAPFU0939F1ZV', 'AAPFU0939F'), null)
  assert.ok(gstinPanMismatch('27AAPFU0939F1ZV', 'ABCDE1234F'))
})

/* ============================ FB-018 session end ============================ */

test('FB-018 — signing out ends the access token at once, not at expiry', async () => {
  await giveLogin(ids.users.buyerRich, 'rich@example.com')
  const s = await signIn('rich@example.com')
  assert.equal((await authenticateWith(s.accessToken)).userId, ids.users.buyerRich)
  await auth.logout({ refreshToken: s.refreshToken })
  assert.equal(await authenticateWith(s.accessToken), null)
})

test('FB-018 — signing out one device leaves the other signed in; "everywhere" ends both', async () => {
  await giveLogin(ids.users.buyerRich, 'rich@example.com')
  const a = await signIn('rich@example.com')
  const b = await signIn('rich@example.com')
  await auth.logout({ refreshToken: a.refreshToken })
  assert.equal(await authenticateWith(a.accessToken), null)
  assert.ok(await authenticateWith(b.accessToken))
  await auth.logout({ userId: ids.users.buyerRich, everywhere: true })
  invalidateAllUsers()
  assert.equal(await authenticateWith(b.accessToken), null)
})

test('FB-018 — a refresh does not strand the access token that was in flight', async () => {
  await giveLogin(ids.users.buyerRich, 'rich@example.com')
  const s = await signIn('rich@example.com')
  const next = await auth.refresh({ refreshToken: s.refreshToken })
  assert.ok(await authenticateWith(s.accessToken), 'old access token still valid for the same device')
  assert.ok(await authenticateWith(next.accessToken))
})

test('FB-018 — replaying a rotated refresh token kills the device, tokens included', async () => {
  await giveLogin(ids.users.buyerRich, 'rich@example.com')
  const s = await signIn('rich@example.com')
  const next = await auth.refresh({ refreshToken: s.refreshToken })
  await assert.rejects(() => auth.refresh({ refreshToken: s.refreshToken }), code('session_expired', 401))
  invalidateAllUsers(); invalidateSessions()
  assert.equal(await authenticateWith(next.accessToken), null)
})

test('FB-018 — an access token with no session claim is not accepted', async () => {
  await giveLogin(ids.users.buyerRich, 'rich@example.com')
  const tv = (await one('SELECT token_version v FROM users WHERE id = ?', [ids.users.buyerRich])).v
  const legacy = signAccessToken({ userId: ids.users.buyerRich, role: 'buyer', tokenVersion: Number(tv) })
  assert.equal(await authenticateWith(legacy), null)
})

test('FB-018 — staff tokens live 5 minutes, customer tokens 15', async () => {
  await giveLogin(ids.users.finance, 'fin@example.com')
  await giveLogin(ids.users.buyerRich, 'rich@example.com')
  assert.equal((await signIn('fin@example.com')).expiresIn, 300)
  assert.equal((await signIn('rich@example.com')).expiresIn, 900)
})

/* ========================== FB-023 must change password ========================== */

test('FB-023 — a flagged session reaches only password change, me, logout and refresh', async () => {
  await giveLogin(ids.users.buyerRich, 'rich@example.com', PW, { mustChange: true })
  const s = await signIn('rich@example.com')
  assert.equal(s.mustChangePassword, true)
  const who = await authenticateWith(s.accessToken)
  assert.equal(who.mustChangePassword, true)

  for (const path of ['/api/buyer/u-buyer-1', '/api/mutate', '/api/bids', '/api/emd/fund', '/api/home']) {
    const err = await gate({ auth: who, path })
    assert.equal(err?.code, 'password_change_required', path)
    assert.equal(err?.status, 403)
  }
  for (const path of ['/api/auth/password', '/api/auth/me', '/api/auth/logout', '/api/auth/refresh']) {
    assert.equal(await gate({ auth: who, path }), undefined, path)
  }
  /* an unflagged session is never held */
  assert.equal(await gate({ auth: { ...who, mustChangePassword: false }, path: '/api/mutate' }), undefined)
})

test('FB-023 — changing the password clears the flag and the gate opens', async () => {
  await giveLogin(ids.users.buyerRich, 'rich@example.com', PW, { mustChange: true })
  const s = await signIn('rich@example.com')
  const who = await authenticateWith(s.accessToken)
  const next = await auth.changePassword({ auth: who, currentPassword: PW, newPassword: 'Another-Long-Pass-88' })
  invalidateAllUsers()
  const after = await authenticateWith(next.accessToken)
  assert.equal(after.mustChangePassword, false)
  assert.equal(await gate({ auth: after, path: '/api/mutate' }), undefined)
})

/* ========================= FB-033 / FB-073 sign-in throttle ========================= */

test('FB-033 — failures from one address slow that address, not the account\'s owner on another', async () => {
  await giveLogin(ids.users.buyerRich, 'rich@example.com')
  auth.throttle.pairFailures = 3
  for (let i = 0; i < 3; i += 1) {
    await assert.rejects(() => signIn('rich@example.com', 'wrong-password-123', '203.0.113.5'), code('invalid_credentials', 401))
  }
  /* the attacker's address now waits, even with the right password */
  await assert.rejects(() => signIn('rich@example.com', PW, '203.0.113.5'), code('rate_limited', 429))
  /* the real owner, elsewhere, is untouched */
  assert.ok((await signIn('rich@example.com', PW, '198.51.100.7')).accessToken)
})

test('FB-033 — a staff account cannot be hard-locked by a stranger', async () => {
  await giveLogin(ids.users.finance, 'fin@example.com')
  auth.throttle.pairFailures = 3
  for (let i = 0; i < 12; i += 1) {
    await signIn('fin@example.com', 'wrong-password-123', '203.0.113.5').catch(() => {})
  }
  assert.ok((await signIn('fin@example.com', PW, '198.51.100.7')).accessToken)
  assert.equal((await one('SELECT locked_until FROM users WHERE id = ?', [ids.users.finance])).locked_until, null)
})

test('FB-033 — the wait steps up, and unknown accounts are throttled exactly the same (no enumeration)', async () => {
  auth.throttle.pairFailures = 3
  const attempt = () => signIn('ghost@example.com', 'wrong-password-123', '203.0.113.9').catch((e) => e)
  for (let i = 0; i < 3; i += 1) assert.equal((await attempt()).status, 401)
  const blocked = await attempt()
  assert.equal(blocked.status, 429)
  assert.equal(blocked.code, 'rate_limited')

  assert.equal(auth.pairWait(2), 0)
  assert.equal(auth.pairWait(3), 60)
  assert.equal(auth.pairWait(6), 300)
  assert.equal(auth.pairWait(9), 900)
})

test('FB-033 — the wait ends: after it passes the pair can try again, and a good sign-in clears the count', async () => {
  await giveLogin(ids.users.buyerRich, 'rich@example.com')
  auth.throttle.pairFailures = 3
  for (let i = 0; i < 3; i += 1) await signIn('rich@example.com', 'wrong-password-123', '203.0.113.5').catch(() => {})
  await assert.rejects(() => signIn('rich@example.com', PW, '203.0.113.5'), code('rate_limited', 429))

  /* move every failure 2 minutes into the past: the 60 s wait is over */
  await pool.query(`UPDATE login_attempts SET at = ?`, [toDbDateTime(new Date(Date.now() - 120_000))])
  assert.ok((await signIn('rich@example.com', PW, '203.0.113.5')).accessToken)
  /* and it starts from zero again */
  await signIn('rich@example.com', 'wrong-password-123', '203.0.113.5').catch(() => {})
  assert.ok((await signIn('rich@example.com', PW, '203.0.113.5')).accessToken)
})

test('FB-033 — one address sweeping many accounts hits the address ceiling', async () => {
  auth.throttle.ipFailures = 4
  for (let i = 0; i < 4; i += 1) await signIn(`ghost${i}@example.com`, 'wrong-password-123', '203.0.113.20').catch(() => {})
  const err = await signIn('ghost9@example.com', 'wrong-password-123', '203.0.113.20').catch((e) => e)
  assert.equal(err.status, 429)
})

test('FB-073 — unknown account, suspended account and a locked pair all do the password work', async () => {
  await giveLogin(ids.users.buyerRich, 'rich@example.com')
  await giveLogin(ids.users.buyerSuspended, 'susp@example.com')
  const timeIt = async (fn) => { const t = performance.now(); await fn().catch(() => {}); return performance.now() - t }
  const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]
  const sample = async (fn) => median(await Promise.all([0, 1, 2, 3, 4].map(async () => { await timeIt(fn); return timeIt(fn) })))

  const wrongKnown = await sample(() => signIn('rich@example.com', 'wrong-password-123', '10.1.1.1'))
  const unknown = await sample(() => signIn('ghost@example.com', 'wrong-password-123', '10.1.1.2'))
  const suspended = await sample(() => signIn('susp@example.com', 'wrong-password-123', '10.1.1.3'))
  for (const [label, t] of [['unknown', unknown], ['suspended', suspended]]) {
    assert.ok(t > wrongKnown * 0.5 && t < wrongKnown * 2, `${label} ${t.toFixed(1)}ms vs known ${wrongKnown.toFixed(1)}ms`)
  }

  /* a throttled pair still pays for a password check */
  auth.throttle.pairFailures = 2
  for (let i = 0; i < 2; i += 1) await signIn('rich@example.com', 'wrong-password-123', '10.1.1.4').catch(() => {})
  const locked = await timeIt(() => signIn('rich@example.com', 'wrong-password-123', '10.1.1.4'))
  assert.ok(locked > wrongKnown * 0.5, `locked ${locked.toFixed(1)}ms vs known ${wrongKnown.toFixed(1)}ms`)
})

test('FB-073 — every failure says the same thing', async () => {
  await giveLogin(ids.users.buyerRich, 'rich@example.com')
  await giveLogin(ids.users.buyerSuspended, 'susp@example.com')
  const messages = new Set()
  for (const id of ['rich@example.com', 'ghost@example.com', 'susp@example.com']) {
    messages.add((await signIn(id, 'wrong-password-123').catch((e) => e)).message)
  }
  assert.equal(messages.size, 1)
})

/* ============================ FB-031 impersonation ============================ */

async function impersonation() {
  await giveLogin(ids.users.subAdmin, 'admin@example.com')
  await giveLogin(ids.users.buyerRich, 'rich@example.com')
  const admin = await signIn('admin@example.com')
  const adminAuth = await authenticateWith(admin.accessToken)
  const borrowed = await auth.impersonate({
    auth: adminAuth, userId: ids.users.buyerRich, reason: 'Support ticket 4411: bidder cannot see EMD',
    ip: '10.0.0.5', userAgent: 'test',
  })
  return { adminAuth, borrowed }
}

test('FB-031 — impersonation needs a reason, and writes an audit row naming actor, target and reason', async () => {
  await giveLogin(ids.users.subAdmin, 'admin@example.com')
  const adminAuth = await authenticateWith((await signIn('admin@example.com')).accessToken)
  for (const reason of [undefined, '', 'short']) {
    await assert.rejects(
      () => auth.impersonate({ auth: adminAuth, userId: ids.users.buyerRich, reason }), code('reason_required', 400))
  }
  assert.equal((await one(`SELECT COUNT(*) n FROM sessions WHERE impersonated_by IS NOT NULL`)).n, 0)

  const { borrowed } = await impersonation()
  assert.ok(borrowed.accessToken)
  const a = await one(`SELECT * FROM audit_events WHERE action = 'impersonation.start'`)
  assert.equal(a.actor_id, ids.users.subAdmin)
  assert.equal(a.target, ids.users.buyerRich)
  assert.match(a.detail, /Support ticket 4411/)
})

test('FB-031 — the account holder is notified', async () => {
  await impersonation()
  const n = await one(`SELECT * FROM notifications WHERE user_id = ? AND kind = 'security'`, [ids.users.buyerRich])
  assert.ok(n)
})

test('FB-031 — the borrowed session knows it is borrowed, and still does after a refresh', async () => {
  const { borrowed } = await impersonation()
  const who = await authenticateWith(borrowed.accessToken)
  assert.equal(who.userId, ids.users.buyerRich)
  assert.equal(who.impersonatedBy, ids.users.subAdmin)

  const next = await auth.refresh({ refreshToken: borrowed.refreshToken })
  const after = await authenticateWith(next.accessToken)
  assert.equal(after.impersonatedBy, ids.users.subAdmin, 'the flag survives rotation')
  const again = await auth.refresh({ refreshToken: next.refreshToken })
  assert.equal((await authenticateWith(again.accessToken)).impersonatedBy, ids.users.subAdmin)
})

test('FB-031 — a borrowed session cannot move money, change a password, or write money records', async () => {
  const { borrowed } = await impersonation()
  const who = await authenticateWith(borrowed.accessToken)
  const err = await new Promise((resolve) => refuseWhenImpersonated({ auth: who }, {}, resolve))
  assert.equal(err.code, 'impersonation_blocked')
  assert.equal(err.status, 403)
  assert.equal(await new Promise((resolve) => refuseWhenImpersonated({ auth: { ...who, impersonatedBy: null } }, {}, resolve)), undefined)

  for (const row of [
    ['depositClaims', { id: 'dc-1', buyerId: ids.users.buyerRich, amount: 1000, reference: 'UTR1', status: 'pending' }],
    ['withdrawalRequests', { id: 'wd-1', userId: ids.users.buyerRich, amount: 100 }],
    ['users', { id: ids.users.buyerRich, name: 'Hijacked' }],
  ]) {
    await assert.rejects(
      () => authorizeOps([{ entity: row[0], op: 'upsert', row: row[1] }], who), code('impersonation_blocked', 403), row[0])
  }
})

test('FB-031 — an administrator cannot stack one impersonation on another, and the owner is still protected', async () => {
  const { borrowed } = await impersonation()
  const who = await authenticateWith(borrowed.accessToken)
  await assert.rejects(
    () => auth.impersonate({ auth: { ...who, role: 'sub_admin' }, userId: ids.users.seller, reason: 'A long enough reason' }),
    code('invalid_request', 409))
  await giveLogin(ids.users.subAdmin, 'admin2@example.com')
  const adminAuth = await authenticateWith((await signIn('admin2@example.com')).accessToken)
  await assert.rejects(
    () => auth.impersonate({ auth: adminAuth, userId: ids.users.ceo, reason: 'A long enough reason' }), code('forbidden', 403))
})

test('FB-031 — ending the borrowed session signs it out immediately', async () => {
  const { borrowed } = await impersonation()
  await auth.logout({ refreshToken: borrowed.refreshToken })
  assert.equal(await authenticateWith(borrowed.accessToken), null)
})

/* ============================ FB-009 KYC submission ============================ */

async function addKycDocs(userId, docs = ['gst', 'pan', 'cheque']) {
  for (const doc of docs) {
    await pool.query(
      `INSERT INTO uploads (id, kind, visibility, owner_id, entity_type, entity_id, filename, mime, bytes, sha256, storage_path, alt_text, uploaded_by, uploaded_at)
       VALUES (?, 'kyc', 'staff', ?, 'user', ?, 'd.pdf', 'application/pdf', 10, ?, 'x', ?, ?, ?)`,
      [`up-${userId}-${doc}`, userId, userId, 'a'.repeat(64), doc, userId, toDbDateTime(new Date())])
  }
}
const submitKyc = (userId, role, patch = {}) =>
  authorizeOps([{ entity: 'users', op: 'upsert', row: { id: userId, kycStatus: 'pending', ...patch } }], { userId, role })
    .then(({ ops, effects }) => applyMutations(ops, effects))
const kycOf = async (userId) => one('SELECT kyc_status, gstin, pan FROM users WHERE id = ?', [userId])

test('FB-009 — KYC submission is refused without a GSTIN, or with a malformed one', async () => {
  await pool.query("UPDATE users SET kyc_status = 'none', gstin = NULL WHERE id = ?", [ids.users.buyerPoor])
  await addKycDocs(ids.users.buyerPoor)
  for (const gstin of [undefined, '123', '27AAPFU0939F1ZX']) {
    await assert.rejects(() => submitKyc(ids.users.buyerPoor, 'buyer', { gstin }), code('invalid_gstin', 400), String(gstin))
  }
  assert.equal((await kycOf(ids.users.buyerPoor)).kyc_status, 'none')
})

test('FB-009 — a PAN that does not belong to the GSTIN is refused', async () => {
  await pool.query("UPDATE users SET kyc_status = 'none' WHERE id = ?", [ids.users.buyerPoor])
  await addKycDocs(ids.users.buyerPoor)
  await assert.rejects(
    () => submitKyc(ids.users.buyerPoor, 'buyer', { gstin: '27AAPFU0939F1ZV', pan: 'ABCDE1234F' }), code('invalid_pan', 400))
})

test('FB-009 — all three documents are required, and only the submitter\'s own count', async () => {
  await pool.query("UPDATE users SET kyc_status = 'none' WHERE id = ?", [ids.users.buyerPoor])
  await addKycDocs(ids.users.buyerPoor, ['gst', 'pan'])
  await addKycDocs(ids.users.buyerRich, ['cheque'])           // someone else's cheque must not help
  await assert.rejects(
    () => submitKyc(ids.users.buyerPoor, 'buyer', { gstin: '27AAPFU0939F1ZV' }), code('kyc_documents_missing', 400))
  await addKycDocs(ids.users.buyerPoor, ['cheque'])
  await submitKyc(ids.users.buyerPoor, 'buyer', { gstin: '27AAPFU0939F1ZV' })
  const u = await kycOf(ids.users.buyerPoor)
  assert.equal(u.kyc_status, 'pending')
  assert.equal(u.gstin, '27AAPFU0939F1ZV')
  assert.equal(u.pan, 'AAPFU0939F')
})

test('FB-009 — a payout account with a malformed IFSC is refused', async () => {
  const row = (ifsc) => ({ id: 'ba-ifsc', bankName: 'HDFC', ifsc, accountHolderName: 'N', last4: '1234', accountNumberMasked: '****1234', createdAt: new Date().toISOString() })
  for (const bad of ['QQQ', 'HDFC1234567', '']) {
    await assert.rejects(
      () => authorizeOps([{ entity: 'bankAccounts', op: 'upsert', row: row(bad) }], { userId: ids.users.buyerRich, role: 'buyer' }),
      code('invalid_ifsc', 400), bad)
  }
  const { ops, effects } = await authorizeOps([{ entity: 'bankAccounts', op: 'upsert', row: row('HDFC0001234') }], { userId: ids.users.buyerRich, role: 'buyer' })
  await applyMutations(ops, effects)
  assert.equal((await one('SELECT ifsc FROM bank_accounts WHERE id = ?', ['ba-ifsc'])).ifsc, 'HDFC0001234')
})

test('FB-009 — a GSTIN already pending or verified on another account is refused at KYC submission', async () => {
  await pool.query("UPDATE users SET kyc_status = 'none' WHERE id = ?", [ids.users.buyerPoor])
  await pool.query("UPDATE users SET gstin = '27AAPFU0939F1ZV', kyc_status = 'verified' WHERE id = ?", [ids.users.buyerRich])
  await addKycDocs(ids.users.buyerPoor)
  await assert.rejects(
    () => submitKyc(ids.users.buyerPoor, 'buyer', { gstin: '27AAPFU0939F1ZV' }), code('gstin_in_use', 400))
})

/* ============================== own sessions list ============================== */

test('sessions — /me marks the current device; a user can sign out another device and only their own', async () => {
  await giveLogin(ids.users.buyerRich, 'rich@example.com')
  await giveLogin(ids.users.buyerPoor, 'poor@example.com')
  const a = await signIn('rich@example.com')
  const b = await signIn('rich@example.com')
  const other = await signIn('poor@example.com')
  const whoA = await authenticateWith(a.accessToken)
  const me = await auth.me(whoA)
  assert.equal(me.sessions.length, 2)
  assert.equal(me.sessions.filter((s) => s.current).length, 1)
  const theirs = me.sessions.find((s) => !s.current)

  const poorSessionId = (await auth.me(await authenticateWith(other.accessToken))).sessions[0].id
  await assert.rejects(() => auth.revokeSession({ auth: whoA, sessionId: poorSessionId }), code('not_found', 404))

  await auth.revokeSession({ auth: whoA, sessionId: theirs.id })
  assert.equal(await authenticateWith(b.accessToken), null, 'the other device\'s token stops at once')
  assert.ok(await authenticateWith(a.accessToken))
  assert.ok(await authenticateWith(other.accessToken), 'nobody else is affected')
})
