import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { validSignature, addMonths, membership, terms } from '../server/billing.js'
import { planFor } from '../shared/plans.js'

test('Pro and Max have fixed prices in paise and calendar-month terms', () => {
  assert.deepEqual(planFor('pro'), { name: 'Pro', months: 2, amount: 900 })
  assert.deepEqual(planFor('max'), { name: 'Max', months: 10, amount: 4900 })
  assert.equal(planFor('__proto__'), null)
  const dec = Date.parse('2027-12-31T00:02:00+05:30')
  assert.equal(addMonths(dec, 2), Date.parse('2028-02-29T00:02:00+05:30'))
  assert.equal(addMonths(dec, 10), Date.parse('2028-10-31T00:02:00+05:30'))
})
test('access expires at the exact deadline', () => {
  const profile = { subscription: { plan: 'pro', start: 10, end: 99 } }
  assert.equal(membership(profile, 9), null)
  assert.ok(membership(profile, 10))
  assert.ok(membership(profile, 98))
  assert.equal(membership(profile, 99), null)
})
test('webhook HMAC requires the original bytes', () => {
  const raw = Buffer.from('{ "a": 1 }')
  const sig = createHmac('sha256', 'fixture').update(raw).digest('hex')
  assert.ok(validSignature('fixture', raw, sig))
  assert.ok(!validSignature('fixture', '{"a":1}', sig))
  assert.ok(!validSignature('fixture', raw, ''))
  assert.ok(!validSignature('fixture', raw, sig + '00'))
})

test('two completed checkouts stack and can be reversed independently', () => {
  const t = Date.parse('2027-01-15T08:00:00+05:30')
  const first = { plan: 'pro', orderId: 'one', confirmedAt: t }
  const second = { plan: 'max', orderId: 'two', confirmedAt: t + 1 }
  assert.equal(terms([first, second]).end, addMonths(t, 12))
  assert.equal(terms([second]).end, addMonths(t + 1, 10))
  assert.equal(terms([]), null)
})
