import test from 'node:test'
import assert from 'node:assert/strict'
import { manualCheckout } from '../server/manual.js'
import { validateQr } from '../src/upi.js'

const db = { collection: () => ({ doc: () => ({ get: async () => ({ data: () => ({}) }) }) }) }
for (const plan of ['pro', 'max']) {
  test(plan + ' validates the payment amount and recipient for manual QR checkout', async () => {
    const checkout = await manualCheckout({ db, upi: 'example@invalid' }, 'buyer', { plan }, Date.now())
    assert.doesNotThrow(() => validateQr(checkout))
    const params = new URL(checkout.url).searchParams
    assert.equal(params.get('pa'), 'example@invalid')
    assert.equal(params.get('am'), plan === 'pro' ? '9.00' : '49.00')
    assert.equal(params.get('tn'), checkout.note)
    for (const suffix of ['&am=1', '&pa=other%40invalid', '#Intent;end'])
      assert.throws(() => validateQr({ ...checkout, url: checkout.url + suffix }))
    assert.throws(() => validateQr({ ...checkout, amount: 1 }))
  })
}
