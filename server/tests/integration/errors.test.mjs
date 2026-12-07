import { test } from 'node:test'
import assert from 'node:assert/strict'
import { describeError } from '../../src/http/errors.mjs'

test('FB-024 — a duplicate key is a 409 and never names the key', () => {
  const r = describeError(Object.assign(new Error("Duplicate entry 'INV-1' for key 'uq_invoices_number'"), { code: 'ER_DUP_ENTRY' }))
  assert.equal(r.status, 409)
  assert.equal(r.body.error, 'duplicate')
  assert.doesNotMatch(JSON.stringify(r), /uq_invoices|INV-1|ER_/)
})

test('FB-024 — missing or malformed values are 400s; unknown SQL errors are a generic 500', () => {
  assert.equal(describeError({ code: 'ER_NO_DEFAULT_FOR_FIELD', message: "Field 'status' doesn't have a default value" }).status, 400)
  assert.equal(describeError({ code: 'ER_PARSE_ERROR', message: 'You have an error in your SQL syntax near -1' }).status, 400)
  const r = describeError({ code: 'ER_LOCK_DEADLOCK', message: 'Deadlock found when trying to get lock; table lots' })
  assert.equal(r.status, 500)
  assert.doesNotMatch(JSON.stringify(r), /Deadlock|lots|ER_/)
})

test('FB-024 — expected application errors keep their own status, code and message', () => {
  const r = describeError(Object.assign(new Error('Minimum next bid is 500'), { status: 409, expected: true, code: 'too_low' }))
  assert.deepEqual(r, { status: 409, body: { error: 'too_low', message: 'Minimum next bid is 500' } })
})

test('FB-024 — in production an unexpected 500 hides its message', () => {
  const r = describeError(new Error('secret stack detail'), { production: true })
  assert.equal(r.status, 500)
  assert.doesNotMatch(r.body.message, /secret/)
})
