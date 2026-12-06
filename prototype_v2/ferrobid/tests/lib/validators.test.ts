import { describe, expect, it } from 'vitest'
import {
  gstinProblem, panProblem, ifscProblem, gstinPanMismatch, panOfGstin, normalizePhone, passwordProblem,
} from '../../src/lib/validators'

/* The same vectors server/tests/integration/identity.test.mjs uses: the two
   copies of the rule must agree (FB-009, FB-007). */

describe('GSTIN', () => {
  it('accepts a well-formed GSTIN, case and spaces aside', () => {
    expect(gstinProblem('27AAPFU0939F1ZV')).toBeNull()
    expect(gstinProblem(' 27aapfu0939f1zv ')).toBeNull()
  })
  it.each(['123', '', '27AAPFU0939F1ZX', '99AAPFU0939F1ZV', '27AAPFU0939F1AV', '00AAPFU0939F1ZV'])(
    'refuses %j', (bad) => { expect(gstinProblem(bad)).toBeTruthy() })
  it('the PAN is characters 3-12 and has to match', () => {
    expect(panOfGstin('27AAPFU0939F1ZV')).toBe('AAPFU0939F')
    expect(gstinPanMismatch('27AAPFU0939F1ZV', 'AAPFU0939F')).toBeNull()
    expect(gstinPanMismatch('27AAPFU0939F1ZV', 'ABCDE1234F')).toBeTruthy()
  })
})

describe('PAN and IFSC', () => {
  it('PAN', () => {
    expect(panProblem('AAPFU0939F')).toBeNull()
    for (const bad of ['ABC', 'AAPFU0939', '1APFU0939F', 'AAPXU0939F', '']) expect(panProblem(bad)).toBeTruthy()
  })
  it('IFSC', () => {
    expect(ifscProblem('HDFC0001234')).toBeNull()
    for (const bad of ['HDFC1001234', 'HDF0001234', 'HDFC000123', '']) expect(ifscProblem(bad)).toBeTruthy()
  })
})

describe('mobile number', () => {
  it('accepts the usual ways of writing one', () => {
    for (const ok of ['9876543210', '+91 98765 43210', '09876543210', '91 9876543210']) expect(normalizePhone(ok)).toBe('9876543210')
  })
  it('refuses landlines and short numbers', () => {
    for (const bad of ['1234567890', '12345', '', '98765']) expect(normalizePhone(bad)).toBeNull()
  })
})

describe('password rule (mirrors the server)', () => {
  it('wants length first', () => {
    expect(passwordProblem('Correct-Horse-Battery-9')).toBeNull()
    expect(passwordProblem('short')).toMatch(/at least 12/)
    expect(passwordProblem('aaaaaaaaaaaa')).toBeTruthy()
    expect(passwordProblem('password123')).toBeTruthy()
    expect(passwordProblem(' leading-space-pass1')).toBeTruthy()
  })
  it('keeps your own name and email out of it', () => {
    expect(passwordProblem('ravi-ravi-ravi-ravi-1', { email: 'ravi@x.com' })).toMatch(/email/)
    expect(passwordProblem('hello-Ravi-Kumar-99', { name: 'Ravi Kumar' })).toBeNull()
    expect(passwordProblem('hello-ravi kumar-99', { name: 'Ravi Kumar' })).toMatch(/name/)
  })
})
