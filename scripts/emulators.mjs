import assert from 'node:assert/strict'
import { initializeApp as admin } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { getAuth as adminAuth } from 'firebase-admin/auth'
import { initializeApp } from 'firebase/app'
import { getAuth, connectAuthEmulator, signInWithCredential, GoogleAuthProvider } from 'firebase/auth'
import { createHmac } from 'node:crypto'
import { handle } from '../server/service.js'
import { addMonths } from '../server/billing.js'
import { indiaDay, dayStart, dayMs } from '../shared/paymentDay.js'
const projectId = 'demo-codelens'
const env = process.env
for (const host of [env.FIRESTORE_EMULATOR_HOST, env.FIREBASE_AUTH_EMULATOR_HOST])
  assert.match(host || '', /^(127\.0\.0\.1|localhost):\d+$/)
const app = admin({ projectId }),
  db = getFirestore(app)
const auth = getAuth(initializeApp({ projectId, apiKey: 'demo' }))
connectAuthEmulator(auth, 'http://' + env.FIREBASE_AUTH_EMULATOR_HOST, { disableWarnings: true })
const sign = async (label) => {
  const credential = GoogleAuthProvider.credential(
    JSON.stringify({ sub: label, email: label + '@example.com', email_verified: true, name: label }),
  )
  const { user } = await signInWithCredential(auth, credential)
  return { uid: user.uid, token: await user.getIdToken() }
}
const alice = await sign('alice'),
  owner = await sign('owner')
const payment = {
  cf_payment_id: '12345',
  payment_group: 'upi',
  payment_amount: 9,
  payment_currency: 'INR',
  payment_status: 'SUCCESS',
  is_captured: true,
}
const orders = new Map()
const mock = {
  db,
  auth: adminAuth(app),
  owner: owner.uid,
  secret: 'fixture',
  mode: 'production',
  config: {},
  recorder: () => 'recorder',
  request: async (path, data) => {
    if (path === 'orders') {
      assert.equal(data.order_meta.payment_methods, 'upi')
      assert.equal(data.order_currency, 'INR')
      const order = { ...data, payment_session_id: 'session_fixture', order_status: 'ACTIVE' }
      orders.set(data.order_id, order)
      return order
    }
    if (path.endsWith('/payments')) return [payment]
    return orders.get(path.split('/')[1])
  },
}
const ts = String(Date.now())
const mac = (event) => createHmac('sha256', mock.secret).update(ts).update(JSON.stringify(event)).digest('base64')
async function api(action, subject, data = {}, status = 200, signature) {
  const req = new Request(
    'https://test.invalid/api/lens?action=' + action,
    action === 'public' || action === 'count'
      ? {}
      : {
          method: 'POST',
          headers: {
            authorization: 'Bearer ' + (subject?.token || ''),
            'content-type': 'application/json',
            'x-webhook-timestamp': ts,
            'x-webhook-signature': signature || '',
          },
          body: JSON.stringify(data),
        },
  )
  const res = await handle(req, mock)
  const result = await res.json()
  assert.equal(res.status, status, action + ' ' + JSON.stringify(result))
  return result
}
await api('debug', null, {}, 401)
await Promise.all([api('session', alice), api('session', alice)])
await api('session', owner)
await api('count', null, {}, 405)
const directory = await api('members', owner)
assert.equal(directory.count, 2)
assert.ok(directory.members.every(m => m.recent))
await api('members', alice, {}, 403)
await api('members', alice, {activeOnly:true}, 403)
const aliceMember = mock.db.collection('members').doc(alice.uid)
await aliceMember.update({lastSeen: Date.now()-181000})
assert.equal((await api('members', owner, {activeOnly:true})).members.length, 1)
await api('session', alice)
assert.equal((await api('members', owner, {activeOnly:true})).members.length, 2)
assert.equal((await api('members', owner)).members.length, 2)
await api('debug', alice, {}, 403)
await api('order', alice, { plan: 'unknown' }, 400)
const phone = '9999999999'
await api('order', alice, { plan: 'pro' }, 400)
const order = await api('order', alice, { plan: 'pro', amount: 1, phone })
assert.equal(order.amount, 900)
assert.equal(orders.get(order.id).order_amount, 9)
assert.equal((await api('order', alice, { plan: 'pro', phone })).id, order.id)
payment.order_id = order.id
const proof = { orderId: order.id }
await api('verify', owner, proof, 403)
assert.ok((await api('verify', alice, { ...proof, paid: true })).pending)
orders.get(order.id).order_status = 'PAID'
payment.payment_amount = 1
await api('verify', alice, proof, 409)
payment.payment_amount = 9
payment.is_captured = false
assert.ok((await api('verify', alice, proof)).pending)
await api('debug', alice, {}, 403)
payment.is_captured = true
const event = { type: 'PAYMENT_SUCCESS_WEBHOOK', data: { order: { order_id: order.id } } }
const hook = (body = event) => api('webhook', null, body, 200, mac(body))
await api('webhook', null, event, 401, 'fake')
await Promise.all([hook(), api('verify', alice, proof), hook()])
const sub = (await api('session', alice)).subscription
assert.equal(sub.end, addMonths(sub.start, 2))
assert.equal((await api('debug', alice)).recorder, 'recorder')
await api('order', alice, { plan: 'max', phone }, 409)
await hook({ type: 'REFUND_STATUS_WEBHOOK', data: { refund: {
  refund_status: 'SUCCESS', order_id: order.id, cf_payment_id: 12345,
} } })
await api('debug', alice, {}, 403)
await api('verify', alice, proof)
await api('debug', alice, {}, 403)
mock.mode = 'sandbox'
mock.tester = alice.uid
assert.equal((await api('public')).payments, false)
assert.equal((await api('session', alice)).sandbox, true)
await api('order', owner, {plan: 'pro'}, 503)
const testOrder = await api('order', alice, {plan: 'pro'})
orders.get(testOrder.id).order_status = 'PAID'
payment.order_id = testOrder.id
assert.equal((await api('verify', alice, {})).tested, true)
await api('debug', alice, {}, 403)
mock.mode = 'production'
await api('verify', alice, {orderId: testOrder.id}, 403)
const max = await api('order', alice, { plan: 'max', phone })
payment.payment_amount = 49
payment.cf_payment_id = '987654'
payment.order_id = max.id
orders.get(max.id).order_status = 'PAID'
event.data.order.order_id = max.id
await hook()
const maxSub = (await api('session', alice)).subscription
assert.equal(maxSub.end, addMonths(maxSub.start, 12))
await db.doc('members/' + alice.uid).update({ 'subscription.end': Date.now() - 1 })
await api('debug', alice, {}, 403)
await hook({ type: 'DISPUTE_CREATED', data: { order_details: {
  order_id: max.id, cf_payment_id: 987654,
} } })
assert.equal((await api('session', alice)).subscription, null)
// Immediate debugging never starts the paid term. Only the owner can do that.
const bob = await sign('bob')
await api('session', bob)
mock.mode = undefined
await api('manualCheckout', alice, { plan: 'pro' }, 503)
mock.manualSelected = true
mock.upi = 'test@invalid'
await api('reviewList', null, {}, 401)
await api('reviewList', alice, {}, 403)
await api('decideManual', alice, {}, 403)
await api('manualCheckout', owner, { plan: 'pro' }, 403)
await api('manualCheckout', alice, { plan: 'bad' }, 400)
const first = await api('manualCheckout', alice, { plan: 'pro' })
const link = new URL(first.url)
assert.equal(link.protocol, 'upi:')
assert.equal(link.searchParams.get('am'), '9.00')
assert.equal(link.searchParams.get('pa'), mock.upi)
assert.equal(link.searchParams.get('tn'), first.note)
assert.equal(link.searchParams.get('cu'), 'INR')
const request = { ...first, uid: owner.uid, amount: 1, status: 'approved', utr: '012345678901' }
await api('submitManual', alice, { ...request, utr: 'invalid' }, 400)
await api('submitManual', alice, { ...request, plan: 'max' }, 409)
const submitted = await api('submitManual', alice, request)
assert.equal(submitted.status, 'pending')
assert.equal(submitted.instantAccess, true)
await api('submitManual', alice, request, 409)
assert.equal((await api('debug', alice)).recorder, 'recorder')
const mine = await api('session', alice)
assert.equal(mine.subscription, null)
assert.equal(mine.review.instantAccess, true)
assert.equal(mine.review.lastFour, '8901')
assert.equal(mine.review.utr, undefined)
const second = await api('manualCheckout', bob, { plan: 'max' })
assert.equal(new URL(second.url).searchParams.get('am'), '49.00')
await api('submitManual', bob, { ...second, utr: request.utr }, 409)
const queue = await api('reviewList', owner)
assert.equal(queue.count, 1)
assert.equal(queue.rows[0].uid, alice.uid)
assert.equal(queue.rows[0].amount, 900)
assert.equal(queue.rows[0].instantAccess, true)
const approval = { id: submitted.id, decision: 'approved', verified: true }
await api('decideManual', owner, { ...approval, verified: false }, 400)
await api('decideManual', alice, approval, 403)
const accepted = await api('decideManual', owner, approval)
await api('decideManual', owner, approval, 409)
const active = (await api('session', alice)).subscription
assert.equal(active.start, accepted.reviewedAt)
assert.equal(active.end, addMonths(active.start, 2))
assert.equal((await api('debug', alice)).recorder, 'recorder')
await api('submitManual', bob, { ...second, utr: request.utr }, 409)
const mistake = await api('submitManual', bob, { ...second, utr: '123456789012' })
assert.equal((await api('debug', bob, { language: 'cpp' })).recorder, 'recorder')
const rejection = { id: mistake.id, decision: 'rejected', reason: 'Incorrect reference' }
await api('decideManual', owner, rejection)
assert.equal((await api('session', bob)).review.reason, rejection.reason)
await api('debug', bob, {}, 403)
const history = await api('reviewList', owner, { history: true })
assert.equal(history.count, 0)
assert.equal(history.rows.length, 2)
const fixed = await api('manualCheckout', bob, { plan: 'max' })
assert.equal(fixed.note, second.note)
const submittedMax = await api('submitManual', bob, { ...fixed, utr: '987654321000', instantAccess: true })
assert.equal(submittedMax.instantAccess, false)
await api('debug', bob, {}, 403)
await api('decideManual', owner, { ...approval, id: submittedMax.id })
assert.equal((await api('debug', bob)).recorder, 'recorder')
const activeMax = (await api('session', bob)).subscription
assert.equal(activeMax.end, addMonths(activeMax.start, 12))
const day = indiaDay(activeMax.start)
await api('reviewList', alice, { day }, 403)
await api('reviewList', owner, { day: '2026-02-30' }, 400)
const daily = await api('reviewList', owner, { day })
assert.deepEqual(daily.rows.map(row => row.id), indiaDay(active.start) === day
  ? [submittedMax.id, submitted.id] : [submittedMax.id])
assert.equal(daily.total, indiaDay(active.start) === day ? 5800 : 4900)
const start = dayStart('2024-02-29')
const batch = db.batch()
for (const [index, offset] of [-1, 0, dayMs - 1, dayMs, 100].entries()) {
  const ref = db.collection('manualPayments').doc()
  batch.set(ref, { id: ref.id, reviewedBy: index === 4 ? bob.uid : owner.uid,
    reviewedAt: start + offset, status: 'approved', amount: 900 })
}
await batch.commit()
const leap = await api('reviewList', owner, { day: '2024-02-29' })
assert.equal(leap.total, 1800)
assert.deepEqual(leap.rows.map(row => row.reviewedAt), [start + dayMs - 1, start])
await db.doc('members/' + bob.uid).update({ 'subscription.end': Date.now() - 1 })
await api('debug', bob, {}, 403)
console.log('Manual UPI, approval, rejection, duplicate references, isolation and expiry passed.')
const direct = await fetch(
  'http://' +
    env.FIRESTORE_EMULATOR_HOST +
    '/v1/projects/' +
    projectId +
    '/databases/(default)/documents/members/' +
    owner.uid,
  { headers: { authorization: 'Bearer ' + alice.token } },
)
assert.equal(direct.status, 403)
console.log(
  'Firebase emulator checks passed for accounts, roles, rules, payment verification, duplicate delivery, refunds and expiry.',
)
await db.terminate()
process.exit(0)
