import assert from 'node:assert/strict'
import { initializeApp as admin } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { getAuth as adminAuth } from 'firebase-admin/auth'
import { initializeApp } from 'firebase/app'
import { getAuth, connectAuthEmulator, signInWithCredential, GoogleAuthProvider } from 'firebase/auth'
import { createHmac, randomUUID } from 'node:crypto'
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
  id: 'pay_one',
  method: 'upi',
  amount: 900,
  currency: 'INR',
  status: 'captured',
  captured: true,
}
const mock = {
  db,
  auth: adminAuth(app),
  owner: owner.uid,
  secret: 'fixture',
  key: 'key',
  webhookSecret: 'hook',
  config: {},
  recorder: () => 'recorder',
  request: async (path, data) =>
    path === 'orders' ? { ...data, id: 'order_' + randomUUID().replaceAll('-', '') } : payment,
}
const mac = (key, bytes) => createHmac('sha256', key).update(bytes).digest('hex')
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
            'x-razorpay-signature': signature || '',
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
const order = await api('order', alice, { plan: 'pro', amount: 1 })
assert.equal(order.amount, 900)
assert.equal((await api('order', alice, { plan: 'pro' })).id, order.id)
payment.order_id = order.id
const proof = {
  razorpay_order_id: order.id,
  razorpay_payment_id: payment.id,
  razorpay_signature: mac('fixture', order.id + '|' + payment.id),
}
await api('verify', owner, proof, 403)
await api('verify', alice, { ...proof, razorpay_signature: 'fake' }, 403)
payment.amount = 1
await api('verify', alice, proof, 409)
payment.amount = 900
payment.captured = false
assert.ok((await api('verify', alice, proof)).pending)
await api('debug', alice, {}, 403)
payment.captured = true
const event = { event: 'payment.captured', payload: { payment: { entity: payment } } }
const hook = () => api('webhook', null, event, 200, mac('hook', JSON.stringify(event)))
await api('webhook', null, event, 401, 'fake')
await Promise.all([hook(), api('verify', alice, proof), hook()])
const sub = (await api('session', alice)).subscription
assert.equal(sub.end, addMonths(sub.start, 2))
assert.equal((await api('debug', alice)).recorder, 'recorder')
await api('order', alice, { plan: 'max' }, 409)
payment.status = 'refunded'
event.event = 'refund.processed'
await hook()
await api('debug', alice, {}, 403)
payment.status = 'captured'
await api('verify', alice, proof)
await api('debug', alice, {}, 403)
const max = await api('order', alice, { plan: 'max' })
payment.amount = 4900
payment.id = 'pay_max'
payment.order_id = max.id
event.event = 'payment.captured'
await hook()
const maxSub = (await api('session', alice)).subscription
assert.equal(maxSub.end, addMonths(maxSub.start, 10))
await db.doc('members/' + alice.uid).update({ 'subscription.end': Date.now() - 1 })
await api('debug', alice, {}, 403)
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
