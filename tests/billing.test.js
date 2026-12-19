import { manualConfig } from '../server/manual.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { cashfreeConfig, validSignature, addMonths, membership, terms } from '../server/billing.js'
import { planFor } from '../shared/plans.js'

test('Pro and Max have fixed prices in paise and calendar-month terms', () => {
  assert.deepEqual(planFor('pro'), { name: 'Pro', months: 2, amount: 900 })
  assert.deepEqual(planFor('max'), { name: 'Max', months: 12, amount: 4900 })
  assert.equal(planFor('__proto__'), null)
  const dec = Date.parse('2027-12-31T00:02:00+05:30')
  assert.equal(addMonths(dec, 2), Date.parse('2028-02-29T00:02:00+05:30'))
  assert.equal(addMonths(dec, 12), Date.parse('2028-12-31T00:02:00+05:30'))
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
  const ts = '1780000000000'
  const sig = createHmac('sha256', 'fixture').update(ts).update(raw).digest('base64')
  assert.ok(validSignature('fixture', raw, ts, sig))
  assert.ok(!validSignature('fixture', '{"a":1}', ts, sig))
  assert.ok(!validSignature('fixture', raw, '1780000000001', sig))
  assert.ok(!validSignature('fixture', raw, ts, ''))
  assert.ok(!validSignature('fixture', raw, ts, sig + '00'))
})

test('Cashfree requires explicit mode, fails closed on previews and isolates test credentials', async (t) => {
  const keys = { CASHFREE_APP_ID: 'app', CASHFREE_SECRET_KEY: 'fixture' }
  assert.deepEqual(cashfreeConfig(keys), {})
  const live = { ...keys, CASHFREE_MODE: 'production' }
  assert.deepEqual(cashfreeConfig({ ...live, VERCEL_ENV: 'preview' }), {})
  const test = { ...keys, CASHFREE_MODE: 'sandbox' }
  assert.deepEqual(cashfreeConfig(test), {})
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.headers['x-client-secret'], 'fixture')
    assert.equal(options.headers['x-client-id'], 'app')
    return Response.json({ url })
  })
  const sandbox = cashfreeConfig({ ...test, OWNER_FIREBASE_UID: 'me', VERCEL_ENV: 'production' })
  assert.equal((await sandbox.request('orders')).url, 'https://sandbox.cashfree.com/pg/orders')
  const prod = cashfreeConfig({ ...live, VERCEL_ENV: 'production' })
  assert.equal((await prod.request('orders')).url, 'https://api.cashfree.com/pg/orders')
})

test('two completed checkouts stack and can be reversed independently', () => {
  const t = Date.parse('2027-01-15T08:00:00+05:30')
  const first = { plan: 'pro', orderId: 'one', confirmedAt: t }
  const second = { plan: 'max', orderId: 'two', confirmedAt: t + 1 }
  assert.equal(terms([first, second]).end, addMonths(t, 14))
  assert.equal(terms([second]).end, addMonths(t + 1, 12))
  assert.equal(terms([]), null)
})

test('manual collection is off by default and requires the owner and production configuration', () => {
  const env = { VERCEL_ENV: 'production', MANUAL_UPI_ID: 'test@invalid', OWNER_FIREBASE_UID: 'owner' }
  assert.equal(manualConfig(env), null)
  env.PAYMENT_PROVIDER = 'manual'
  assert.equal(manualConfig(env), 'test@invalid')
  assert.equal(manualConfig({ ...env, VERCEL_ENV: 'preview' }), null)
  assert.equal(manualConfig({ ...env, OWNER_FIREBASE_UID: '' }), null)
  assert.equal(manualConfig({ ...env, MANUAL_UPI_ID: 'bad&am=22' }), null)
})
