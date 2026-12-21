import test from 'node:test'
import assert from 'node:assert/strict'
import { manualCheckout } from '../server/manual.js'
import { upiOptions } from '../src/upi.js'

const db = { collection: () => ({ doc: () => ({ get: async () => ({ data: () => ({}) }) }) }) }
for (const plan of ['pro', 'max']) {
  test(plan + ' keeps the server QR details unchanged for all three UPI apps', async () => {
    const checkout = await manualCheckout({ db, upi: 'example@invalid' }, 'buyer', { plan }, Date.now())
    const query = new URL(checkout.url).search
    const options = userAgent => upiOptions(checkout, { userAgent }).map(app => app.href)
    assert.deepEqual(options('Android'), ['com.phonepe.app','com.google.android.apps.nbu.paisa.user','net.one97.paytm']
      .map(pkg => 'intent://pay' + query + '#Intent;scheme=upi;package=' + pkg + ';end'))
    assert.deepEqual(options('iPhone'), ['phonepe://pay','gpay://upi/pay','paytmmp://pay'].map(prefix => prefix + query))
    assert.deepEqual(options('Windows'), [null, null, null])
    for (const suffix of ['&am=1', '&pa=other%40invalid', '#Intent;end'])
      assert.throws(() => upiOptions({ ...checkout, url: checkout.url + suffix }, {userAgent:'Android'}))
    assert.throws(() => upiOptions({ ...checkout, amount: 1 }, {userAgent:'iPhone'}))
  })
}
