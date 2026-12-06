/* D9 — the public site makes no unsupported claims, and the enquiry funnel that
   replaced the paid subscription is wired to the server API.

   There is no jsdom, so pages are rendered to a string with react-dom/server
   inside a MemoryRouter: enough to prove each one renders, carries the honeypot
   and the honest copy, and no longer asks for card details. */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import RequestAccess from '../../src/guest1/pages/RequestAccess.jsx'
import Pricing from '../../src/guest1/pages/Pricing.jsx'
import { ContactUs } from '../../src/guest1/pages/ContactUs.jsx'
import { Grievance } from '../../src/guest1/pages/Grievance.jsx'

const render = (component: unknown): string =>
  renderToString(
    createElement(MemoryRouter, { initialEntries: ['/'] }, createElement(component as never)),
  )

describe('request access page', () => {
  const html = render(RequestAccess)

  it('is an enquiry form with an empty honeypot named website', () => {
    expect(html).toContain('Request access to FerroBid')
    expect(html).toMatch(/<input[^>]*name="website"[^>]*value=""/)
    expect(html).toContain('Send enquiry')
  })

  it('asks for no card, UPI, CVV or bank details and shows no price', () => {
    expect(html).not.toMatch(/CVV|Card number|UPI ID|Net banking|₹\s?\d/)
  })
})

describe('pricing page', () => {
  const html = render(Pricing)

  it('says fees are agreed during onboarding and links to request access', () => {
    expect(html).toContain('Fees are agreed')
    expect(html).toContain('href="/request-access"')
  })

  it('carries no plan price, referral coupon or subscribe call to action', () => {
    expect(html).not.toMatch(/4,999|referral|coupon|Subscribe/i)
  })
})

describe('contact and grievance pages', () => {
  it('contact form carries the honeypot and no invented phone number', () => {
    const html = render(ContactUs)
    expect(html).toMatch(/<input[^>]*name="website"/)
    expect(html).not.toMatch(/1800|Prestige Tech Park|BKC Financial/)
  })

  it('grievance page never names an officer until one is published, and has a tracker', () => {
    const html = render(Grievance)
    expect(html).toContain('details will be published here')
    expect(html).not.toContain('Iyer')
    expect(html).toContain('Track a grievance')
    expect(html).toMatch(/<input[^>]*name="website"/)
  })
})

/* The claims the owner told us to remove must not creep back into any public-site source. */
const BANNED = [
  /escrow/i, /ISO 27001/, /CERT-In/, /256-bit/, /\d+\+ (verified|states)/i, /Trusted By Thousands/i,
  /100% (Verified|KYC)/i, /India's #1/, /Pan[- ]India/i, /GMV realised/i, /Total Traded/i,
  /₹\s?\d+ Cr/, /Subscribe for/i, /Payment received/i,
]

const sources = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return sources(path)
    return /\.(jsx?|tsx?)$/.test(name) ? [path] : []
  })

describe('public-site source copy', () => {
  for (const file of sources(join(__dirname, '../../src/guest1'))) {
    it(`has no removed claim in ${file.slice(file.indexOf('guest1'))}`, () => {
      const text = readFileSync(file, 'utf8')
      for (const banned of BANNED) expect(text, String(banned)).not.toMatch(banned)
    })
  }
})
