import { createHmac, timingSafeEqual, randomUUID, createHash } from 'node:crypto'
import { planFor } from '../shared/plans.js'

export class Failure extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}
export function requireThat(ok, status, message) {
  if (!ok) throw new Failure(status, message)
}
export function validSignature(secret, raw, timestamp, signature) {
  if (!secret || !/^\d{10,16}$/.test(timestamp) || typeof signature !== 'string') return false
  const expected = createHmac('sha256', secret).update(timestamp).update(raw).digest('base64')
  const given = Buffer.from(signature)
  return given.length === expected.length && timingSafeEqual(given, Buffer.from(expected))
}

// Calendar months in India, clamped to the final day of shorter months.
export function addMonths(start, months) {
  const offset = 330 * 60000
  const date = new Date(start + offset)
  const day = date.getUTCDate()
  date.setUTCMonth(date.getUTCMonth() + months + 1, 0)
  date.setUTCDate(Math.min(day, date.getUTCDate()))
  return date.getTime() - offset
}

export function membership(user, now) {
  const { plan, start, end } = user?.subscription || {}
  return planFor(plan) && start <= now && now < end ? { plan, start, end } : null
}

// Retain overlapping purchases independently so a reversal only removes the
// affected period, even if two orders were confirmed concurrently.
export function terms(purchases) {
  let current = null
  for (const { orderId, plan, confirmedAt } of purchases) {
    const start = Math.max(confirmedAt, current?.end || 0)
    const end = addMonths(start, planFor(plan).months)
    current = { plan, start: current?.end >= confirmedAt ? current.start : confirmedAt, end, orderId }
  }
  return current
}

export function grantTerm(user, orderId, plan, now) {
  const purchases = [
    ...(membership(user, now) ? user.purchases : []),
    { plan, confirmedAt: now, orderId },
  ]
  return { purchases, subscription: terms(purchases) }
}

export function cashfreeConfig(env) {
  const mode = env.CASHFREE_MODE?.trim()
  const key = env.CASHFREE_APP_ID?.trim()
  const secret = env.CASHFREE_SECRET_KEY?.trim()
  const tester = env.CASHFREE_TEST_UID?.trim() || env.OWNER_FIREBASE_UID
  if (!key || !secret) return {}
  if (mode === 'sandbox' ? !tester : mode !== 'production' || env.VERCEL_ENV !== 'production')
    return {}
  const base = mode === 'sandbox' ? 'https://sandbox.cashfree.com/pg/' : 'https://api.cashfree.com/pg/'
  const request = async (path, body) => {
    const response = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      signal: AbortSignal.timeout(10000),
      redirect: 'error',
      headers: {
        'content-type': 'application/json',
        'x-client-id': key,
        'x-client-secret': secret,
        'x-api-version': '2025-01-01',
      },
      body: body ? JSON.stringify(body) : undefined,
    })
    requireThat(response.ok, 502, 'Cashfree could not complete this request. Check your payment status.')
    return response.json()
  }
  return { mode, secret, request, tester }
}

export const pendingField = (mode) => mode === 'sandbox' ? 'sandboxPending' : 'pending'
export const validOrder = (id) => typeof id === 'string' && /^cl_[a-f0-9]{32}$/.test(id)

export async function orderFor({ db, mode, request }, uid, { plan, phone }, now = Date.now()) {
  const product = planFor(plan)
  requireThat(product, 400, 'Unknown plan.')
  const sandbox = mode === 'sandbox'
  const mobile = sandbox ? '9999999999' : phone
  requireThat(typeof mobile === 'string' && /^[6-9]\d{9}$/.test(mobile), 400, 'Enter a 10-digit mobile number.')
  const member = db.collection('members').doc(uid)
  const profile = (await member.get()).data()
  requireThat(profile, 403, 'Sign in again before paying.')
  requireThat(sandbox || profile.manualReview?.status !== 'pending', 409, 'A payment is awaiting review.')
  requireThat(sandbox || !membership(profile, now), 409, 'Your membership is already active.')
  const field = pendingField(mode)
  const pending = profile[field]
  const checkout = (order) => {
    requireThat(order.order_currency === 'INR' && order.order_amount === product.amount / 100 &&
      order.order_status === 'ACTIVE' && !!order.payment_session_id, 409,
      'Order unavailable. Refresh your payment status before trying again.')
    return { id: order.order_id, amount: product.amount, plan, mode, sessionId: order.payment_session_id }
  }
  // Reuse an open checkout without persisting mobile numbers or payment session tokens.
  if (pending?.plan === plan && validOrder(pending.id) && pending.created > now - 15 * 60000) {
    const saved = (await db.collection('orders').doc(pending.id).get()).data()
    if (saved?.uid === uid && saved.mode === mode && saved.status === 'created' && saved.plan === plan) {
      const existing = await request('orders/' + pending.id)
      requireThat(existing.order_id === pending.id && existing.order_status !== 'PAID',
        409, 'Payment received. Refresh your payment status.')
      if (existing.order_status === 'ACTIVE' && existing.customer_details?.customer_phone === mobile)
        return checkout(existing)
    }
  }
  const id = 'cl_' + randomUUID().replaceAll('-', '')
  const order = await request('orders', {
    order_id: id,
    order_amount: product.amount / 100,
    order_currency: 'INR',
    customer_details: {
      customer_id: createHash('sha256').update(uid).digest('hex').slice(0, 32),
      customer_phone: mobile,
    },
    order_meta: { payment_methods: 'upi' },
    order_note: 'CodeLens ' + product.name + ' for ' + product.months + ' months',
  })
  requireThat(order.order_id === id, 502, 'Order creation failed.')
  const result = checkout(order)
  const batch = db.batch()
  batch.create(db.collection('orders').doc(id), {
    uid, plan, amount: product.amount, mode, status: 'created', created: now,
  })
  batch.update(member, { [field]: { plan, id, created: now } })
  await batch.commit()
  return result
}

export async function reconcile(
  { db, request, mode },
  { orderId, uid, now = Date.now(), reversalId },
) {
  requireThat(validOrder(orderId), 400, 'Invalid payment reference.')
  const ref = db.collection('orders').doc(orderId)
  const order = (await ref.get()).data()
  if (!uid && order?.mode !== mode) return { ignored: true }
  requireThat(order && (!uid || order.uid === uid) && order.mode === mode,
    403, 'This order does not match your account.')
  if (order.status === 'revoked') return { revoked: true }
  const path = 'orders/' + orderId
  const [remote, attempts] = await Promise.all([request(path), request(path + '/payments')])
  const payment = attempts.find((p) => p.payment_status === 'SUCCESS' && p.is_captured === true)
  if (remote.order_status !== 'PAID' || !payment) return { pending: true }
  const paymentId = String(payment.cf_payment_id)
  requireThat(
    remote.order_id === orderId && payment.order_id === orderId && /^\d+$/.test(paymentId) &&
      remote.order_currency === 'INR' && payment.payment_currency === 'INR' &&
      payment.payment_amount === order.amount / 100 && remote.order_amount === payment.payment_amount &&
      order.amount === planFor(order.plan)?.amount && payment.payment_group === 'upi',
    409, 'Payment details do not match the order.',
  )
  const revoked = reversalId !== undefined
  if (revoked && paymentId !== reversalId) return { ignored: true }
  const member = db.collection('members').doc(order.uid)
  return db.runTransaction(async (tx) => {
    const current = (await tx.get(ref)).data()
    const user = (await tx.get(member)).data()
    if (current.status === 'revoked') return { revoked: true }
    // A sandbox transaction can only mark a test order. Never change live entitlements.
    if (mode === 'sandbox') {
      tx.update(ref, { status: revoked ? 'revoked' : 'tested', paymentId })
      if (user.sandboxPending?.id === orderId) tx.update(member, { sandboxPending: null })
      return revoked ? { revoked: true } : { tested: true }
    }
    if (revoked) {
      if (current.paymentId && current.paymentId !== paymentId) return { ignored: true }
      tx.update(ref, { status: 'revoked', paymentId, revokedAt: now })
      if (user?.purchases?.some((p) => p.orderId === orderId)) {
        const purchases = user.purchases.filter((p) => p.orderId !== orderId)
        tx.update(member, { purchases, subscription: terms(purchases) })
      }
      return { revoked: true }
    }
    if (current.status === 'paid') {
      requireThat(current.paymentId === paymentId, 409, 'This order was already settled.')
      return { subscription: membership(user, now) }
    }
    // Two browser tabs may complete different valid orders together. Preserve
    // both terms, with each payment recorded exactly once.
    const active = membership(user, now)
    const start = active?.end || now
    const end = addMonths(start, planFor(order.plan).months)
    const { purchases, subscription } = grantTerm(user, orderId, order.plan, now)
    tx.update(ref, { status: 'paid', paymentId, confirmedAt: now, start, end })
    tx.update(member, { subscription, purchases, ...(user.pending?.id === orderId && { pending: null }) })
    return { subscription: membership({ subscription }, now) }
  })
}
