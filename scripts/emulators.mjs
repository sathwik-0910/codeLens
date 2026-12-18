import assert from 'node:assert/strict'
import { initializeApp as admin } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { getAuth as adminAuth } from 'firebase-admin/auth'
import { initializeApp } from 'firebase/app'
import { getAuth, connectAuthEmulator, signInWithCredential, GoogleAuthProvider } from 'firebase/auth'
import { createHmac } from 'node:crypto'
import { handle } from '../server/service.js'
import { addMonths } from '../server/billing.js'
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
assert.equal((await api('count')).count, 2)
await api('members', alice, {}, 403)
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
