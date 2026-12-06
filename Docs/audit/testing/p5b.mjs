/* P5 browser check, part 2 (local stack only): forced password change, seller KYC
   with real uploads, the Sub-Admin's document view, impersonation with a reason. */
import fs from 'node:fs'
import { launch, newCtx } from './harness.mjs'
const H = process.env.H || 'http://localhost:5173'
const API = process.env.API || 'http://localhost:4100'
const LOG = process.env.API_LOG
const SHOTS = process.env.SHOTS || '.'
const DEMO_PW = process.env.FB_DEMO_PW
const stamp = Date.now().toString().slice(-6)
const email = `p5b.${stamp}@example.com`
const PW = 'Correct-Horse-Battery-9'
const out = []
/* a unique, well-formed GSTIN per run (same check-character rule as the server) */
const CH = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'
function makeGstin(n) {
  const pan = `ABCPF${String(n).padStart(4, '0').slice(-4)}K`
  const base = `29${pan}1Z`
  let sum = 0
  for (let i = 0; i < 14; i += 1) { const v = CH.indexOf(base[i]) * (i % 2 === 0 ? 1 : 2); sum += Math.floor(v / 36) + (v % 36) }
  return { gstin: base + CH[(36 - (sum % 36)) % 36], pan }
}
const ids = makeGstin(Number(stamp) % 10000)
const ok = (name, cond, extra = '') => { out.push({ name, pass: !!cond, extra }); console.log(cond ? 'PASS' : 'FAIL', name, extra) }
const lastCode = () => [...fs.readFileSync(LOG, 'utf8').matchAll(/Use (\d{6}) to/g)].at(-1)?.[1]
const api = async (path, body, token) => {
  const r = await fetch(API + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  return { status: r.status, json: await r.json().catch(() => ({})) }
}
/* a 1x1 PNG: real bytes, so the server's structural check passes */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
fs.writeFileSync(`${SHOTS}/doc.png`, PNG)

const b = await launch()
const ctx = await newCtx(b)
const p = await ctx.newPage()
const bad = []
p.on('response', (r) => { if (r.url().includes('/api/') && r.status() >= 400) bad.push(`${r.status()} ${r.request().method()} ${r.url().split('/api/')[1].slice(0, 50)}`) })

/* 1. register a seller through the API, verify, so we have an account to work with */
const reg = await api('/api/auth/register', { role: 'seller', name: `P Fiveb${stamp}`, firm: 'P5B Metals', email, phone: `97${stamp}34`.slice(0, 10), password: PW, acceptTerms: true })
ok('seller registered through the API', reg.status === 201, JSON.stringify(reg.json).slice(0, 80))
const ver = await api('/api/auth/verify-otp', { email, code: lastCode() })
ok('code accepted', ver.status === 200 && ver.json.accessToken)
const userId = ver.json.user.id

/* 2. an unverified seller cannot list a lot (server) */
const lotTry = await api('/api/mutate', { ops: [{ entity: 'lots', op: 'upsert', row: { id: `lot-p5b-${stamp}`, lotNo: 'P5B', sellerId: userId, metal: 'MS', category: 'ferrous', indicativeQty: 5, uom: 'MT', startRate: 30000, increment: 500, reserveRate: 31000, preBidEmd: 5000 } }] }, ver.json.accessToken)
ok('unverified seller is refused a lot', lotTry.status === 403 && lotTry.json.error === 'seller_not_verified', `${lotTry.status} ${lotTry.json.error}`)

/* 3. KYC through the real wizard: validation, uploads, bank */
await p.goto(`${H}/#/home/auth`, { waitUntil: 'networkidle' })
await p.fill('#login-email', email); await p.fill('#login-password', PW)
await p.click('#auth-login-submit'); await p.waitForTimeout(3500)
await p.goto(`${H}/#/seller/verification`, { waitUntil: 'networkidle' }); await p.waitForTimeout(800)
await p.screenshot({ path: `${SHOTS}/p5b-kyc0.png` })
const inputs = p.locator('input.num')
await p.getByPlaceholder('27AAACM1234F1Z5', { exact: true }).fill('123'); await p.getByPlaceholder('AAACM1234F', { exact: true }).fill('ABC')
await p.getByPlaceholder('27AAACM1234F1Z5', { exact: true }).blur()
ok('Continue is disabled with a bad GSTIN', await p.getByRole('button', { name: 'Continue' }).isDisabled())
ok('field message explains the GSTIN problem', (await p.locator('body').innerText()).includes('GSTIN must be 15 characters'))
await p.getByPlaceholder('27AAACM1234F1Z5', { exact: true }).fill(ids.gstin)
await p.getByPlaceholder('AAACM1234F', { exact: true }).fill('ABCDE1234F')
await p.getByPlaceholder('AAACM1234F', { exact: true }).blur()
ok('a PAN that does not match is refused', await p.getByRole('button', { name: 'Continue' }).isDisabled())
await p.getByPlaceholder('AAACM1234F', { exact: true }).fill(ids.pan)
await p.getByPlaceholder('Plot, street, city, state, PIN').fill('Plot 4, Peenya, Bengaluru 560058')
await p.getByRole('button', { name: 'Continue' }).click()
/* documents: real file chooser */
for (const label of ['GST registration certificate', 'PAN card (firm)', 'Cancelled cheque']) {
  const [chooser] = await Promise.all([p.waitForEvent('filechooser'), p.getByText(label, { exact: false }).first().click()])
  await chooser.setFiles(`${SHOTS}/doc.png`)
  await p.waitForTimeout(1200)
}
ok('all three documents show as attached from real uploads', (await p.locator('body').innerText()).split('attached ✓').length - 1 === 3)
await p.screenshot({ path: `${SHOTS}/p5b-kyc1.png` })
await p.getByRole('button', { name: 'Continue' }).click()
await p.getByPlaceholder('HDFC Bank').fill('HDFC Bank')
await p.getByPlaceholder('50100223344556').fill('50100223344556')
await p.getByPlaceholder('HDFC0000060').fill('QQQ')
await p.getByPlaceholder('HDFC0000060').blur()
ok('a bad IFSC keeps Submit disabled', await p.getByRole('button', { name: 'Submit for verification' }).isDisabled())
await p.getByPlaceholder('HDFC0000060').fill('HDFC0000060')
await p.getByRole('switch').click()
await p.getByRole('button', { name: 'Submit for verification' }).click()
await p.waitForTimeout(3500)
await p.screenshot({ path: `${SHOTS}/p5b-kyc2.png` })
ok('page now says KYC is under review', (await p.locator('body').innerText()).includes('KYC under review'))

/* 4. the database agrees (read through the sub admin's API view) */
const sub = await api('/api/auth/login', { identifier: 'sub@gmail.com', password: DEMO_PW })
const files = await api(`/api/uploads?entityType=user&entityId=${userId}`, null, sub.json.accessToken)
ok('sub admin API lists three kyc documents', Array.isArray(files.json) && files.json.filter((f) => f.kind === 'kyc').length === 3, JSON.stringify(files.json).slice(0, 100))

/* 5. the Sub-Admin screen shows them */
const p2 = await (await newCtx(b)).newPage()
p2.on('response', (r) => { if (r.url().includes('/api/') && r.status() >= 400) bad.push(`sub ${r.status()} ${r.url().split('/api/')[1].slice(0, 50)}`) })
await p2.goto(`${H}/#/home/auth`, { waitUntil: 'networkidle' })
await p2.fill('#login-email', 'sub@gmail.com'); await p2.fill('#login-password', DEMO_PW)
await p2.click('#auth-login-submit'); await p2.waitForTimeout(3500)
await p2.goto(`${H}/#/sub/seller-verification`, { waitUntil: 'networkidle' }); await p2.waitForTimeout(1500)
await p2.locator('div,li').filter({ hasText: 'P5B Metals' }).getByRole('button', { name: 'Review' }).last().click()
await p2.waitForTimeout(1500)
const txt = await p2.locator('body').innerText()
ok('sub admin sees the three uploaded documents', txt.includes('GST certificate') && txt.includes('PAN card') && txt.includes('Cancelled cheque'))
await p2.screenshot({ path: `${SHOTS}/p5b-subadmin.png` })

/* 6. impersonation needs a reason; money routes are blocked */
await p2.goto(`${H}/#/admin/users`, { waitUntil: 'networkidle' }); await p2.waitForTimeout(1500)
await p2.getByPlaceholder(/Name, firm/).first().fill('P5B Metals').catch(() => {})
await p2.waitForTimeout(800)
await p2.getByRole('button', { name: /Log in as/ }).first().click().catch(() => {})
await p2.waitForTimeout(600)
const confirm = p2.getByRole('button', { name: 'Sign in as this account' })
ok('impersonation asks for a reason and the button starts disabled', await confirm.isDisabled().catch(() => false))
await p2.getByPlaceholder(/Support ticket/).fill('Checking the KYC wizard for ticket 5501')
await confirm.click(); await p2.waitForTimeout(2500)
ok('impersonated session opens as the seller', (await p2.evaluate(() => location.hash)).startsWith('#/seller') || (await p2.locator('body').innerText()).includes('Back to my account'))
const imp = await api('/api/auth/login', { identifier: 'sub@gmail.com', password: DEMO_PW })
const target = await api('/api/auth/impersonate', { userId, reason: 'money route check for the test' }, imp.json.accessToken)
const fund = await api('/api/emd/fund', { catalogueId: 'x', lotIds: ['x'] }, target.json.accessToken)
ok('a borrowed session cannot fund EMD', fund.status === 403 && fund.json.error === 'impersonation_blocked', `${fund.status} ${fund.json.error}`)
const noReason = await api('/api/auth/impersonate', { userId }, imp.json.accessToken)
ok('server refuses impersonation without a reason', noReason.status === 400 && noReason.json.error === 'reason_required')

/* 7. temporary password forces a change at sign in */
const reset = await api('/api/auth/reset', { userId }, imp.json.accessToken)
ok('admin issues a temporary password', reset.status === 200 && reset.json.temporaryPassword)
const p3 = await (await newCtx(b)).newPage()
await p3.goto(`${H}/#/home/auth`, { waitUntil: 'networkidle' })
await p3.fill('#login-email', email); await p3.fill('#login-password', reset.json.temporaryPassword)
await p3.click('#auth-login-submit'); await p3.waitForTimeout(2500)
ok('the forced-change form appears instead of the portal', await p3.locator('#force-new-password').isVisible())
await p3.screenshot({ path: `${SHOTS}/p5b-force.png` })
const stuck = await api('/api/auth/login', { identifier: email, password: reset.json.temporaryPassword })
const blocked = await api('/api/buyer/' + userId, null, stuck.json.accessToken)
ok('the flagged session is refused everywhere else', blocked.status === 403 && blocked.json.error === 'password_change_required', `${blocked.status} ${blocked.json.error}`)
await p3.fill('#force-new-password', 'Fresh-Passphrase-For-Seller-5')
await p3.fill('#force-confirm-password', 'Fresh-Passphrase-For-Seller-5')
await p3.click('button:has-text("Save and continue")'); await p3.waitForTimeout(3500)
ok('after the change the seller portal opens', (await p3.evaluate(() => location.hash)).startsWith('#/seller'), await p3.evaluate(() => location.hash))

console.log('4xx/5xx seen:', bad.join(' | '))
fs.writeFileSync(`${SHOTS}/p5b-result.json`, JSON.stringify({ email, out, bad }, null, 2))
await b.close()
process.exit(out.every((o) => o.pass) ? 0 : 1)
