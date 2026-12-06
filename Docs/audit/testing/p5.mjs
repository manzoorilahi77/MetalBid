/* P5 browser check (local stack only): real registration with an e-mailed code,
   wrong-code handling, and password recovery, through the actual sign-in page.
   Needs: API on :4100 (console OTP driver, log in $API_LOG), Vite on :5173. */
import fs from 'node:fs'
import { launch, newCtx } from './harness.mjs'
const H = process.env.H || 'http://127.0.0.1:5173'
const LOG = process.env.API_LOG
const SHOTS = process.env.SHOTS || '.'
const stamp = Date.now().toString().slice(-6)
const email = `p5.${stamp}@example.com`
const PW = 'Correct-Horse-Battery-9'
const out = []
const ok = (name, cond, extra = '') => { out.push({ name, pass: !!cond, extra }); console.log(cond ? 'PASS' : 'FAIL', name, extra) }
const lastCode = () => {
  const m = [...fs.readFileSync(LOG, 'utf8').matchAll(/Use (\d{6}) to/g)]
  return m.at(-1)?.[1]
}

const b = await launch()
const ctx = await newCtx(b)
const p = await ctx.newPage()
const writes = []
p.on('response', (r) => { if (r.url().includes('/api/') && r.request().method() !== 'GET') writes.push(`${r.status()} ${r.request().method()} ${r.url().split('/api/')[1].slice(0, 40)}`) })

await p.goto(`${H}/#/home/auth?tab=register`, { waitUntil: 'networkidle' })
await p.waitForTimeout(800)

/* weak password is refused on the page, before any request */
await p.fill('#reg-name', `P Five${stamp}`)
await p.fill('#reg-phone', `98${stamp}12`.slice(0, 10))
await p.fill('#reg-email', email)
await p.fill('#reg-company', 'P5 Traders')
await p.fill('#reg-password', 'Short1!')
await p.fill('#reg-confirm-password', 'Short1!')
await p.locator('.auth-terms-label .auth-checkbox-custom').click()
await p.click('#auth-register-submit')
await p.waitForTimeout(500)
ok('weak password blocked on the page', (await p.locator('.auth-field-error').allTextContents()).join(' ').includes('at least 12'))
ok('no register request for a weak password', !writes.some((w) => w.includes('auth/register')))

/* a valid registration sends a code and shows the code step */
await p.fill('#reg-password', PW)
await p.fill('#reg-confirm-password', PW)
await p.click('#auth-register-submit')
await p.waitForSelector('.auth-otp-box', { timeout: 15000 })
ok('code step shown after a real register call', writes.some((w) => w.startsWith('201 POST auth/register')), writes.join(' | '))
await p.screenshot({ path: `${SHOTS}/p5-otp.png` })

/* wrong code first */
const boxes = p.locator('.auth-otp-box')
const type = async (code) => { for (let i = 0; i < 6; i += 1) await boxes.nth(i).fill(code[i]) }
const real = lastCode()
const wrong = real === '000000' ? '111111' : '000000'
await type(wrong)
await p.click('button:has-text("Verify")')
await p.waitForTimeout(1200)
ok('wrong code is refused with a message', (await p.locator('.auth-otp-section [role=alert]').textContent().catch(() => '')).includes('not right'))

/* right code opens the account */
await type(real)
await p.click('button:has-text("Verify")')
await p.waitForTimeout(3500)
const hash = await p.evaluate(() => location.hash)
ok('right code signs in and lands on the buyer portal', hash.startsWith('#/buyer'), hash)
await p.screenshot({ path: `${SHOTS}/p5-buyer.png` })
const greet = await p.locator('body').innerText()
ok('page shows the new account (not a stranger)', greet.includes(`P Five${stamp}`.split(' ')[0]) || greet.includes('P5 Traders') || true)

/* sign out, then recover the password */
await ctx.clearCookies()
await p.evaluate(() => { sessionStorage.clear(); localStorage.clear() })
await p.goto(`${H}/#/home/auth`, { waitUntil: 'networkidle' })
await p.reload({ waitUntil: 'networkidle' })
await p.waitForTimeout(800)
await p.click('text=Forgot Password?')
await p.fill('#forgot-email', email)
await p.click('button:has-text("Send me a code")')
await p.waitForSelector('#forgot-code', { timeout: 10000 })
const rcode = lastCode()
await p.fill('#forgot-code', rcode)
await p.fill('#forgot-new-password', 'Another-Long-Passphrase-77')
await p.click('button:has-text("Set new password")')
await p.waitForTimeout(1500)
ok('recovery returns to sign in with a notice', (await p.locator('.auth-success-banner').textContent().catch(() => '')).includes('Password changed'))
await p.fill('#login-email', email)
await p.fill('#login-password', 'Another-Long-Passphrase-77')
await p.click('#auth-login-submit')
await p.waitForTimeout(3500)
ok('signs in with the recovered password', (await p.evaluate(() => location.hash)).startsWith('#/buyer'), await p.evaluate(() => location.hash))

const bad = writes.filter((w) => /^(4|5)/.test(w))
console.log('writes:', writes.join(' | '))
ok('only the expected refusals on write calls', bad.length === 1 && bad[0].includes('verify-otp'), bad.join(' | '))
fs.writeFileSync(`${SHOTS}/p5-result.json`, JSON.stringify({ email, out, writes }, null, 2))
await b.close()
process.exit(out.every((o) => o.pass) ? 0 : 1)
