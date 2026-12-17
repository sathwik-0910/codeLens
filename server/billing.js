import { createHmac, timingSafeEqual, randomUUID } from 'node:crypto'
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
export function validSignature(secret, raw, signature) {
  if (!secret || typeof signature !== 'string' || !/^[a-f0-9]{64}$/i.test(signature)) return false
  return timingSafeEqual(
    createHmac('sha256', secret).update(raw).digest(),
    Buffer.from(signature, 'hex'),
  )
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

export function gateway(key, secret) {
  return async (path, body) => {
    const response = await fetch('https://api.razorpay.com/v1/' + path, {
      method: body ? 'POST' : 'GET',
      signal: AbortSignal.timeout(10000),
      headers: {
        'content-type': 'application/json',
        authorization: 'Basic ' + Buffer.from(key + ':' + secret).toString('base64'),
      },
      body: body ? JSON.stringify(body) : undefined,
    })
    requireThat(response.ok, 502, 'Razorpay could not verify this request. Please retry.')
    return response.json()
  }
}

export async function orderFor(db, uid, plan, request, key, now = Date.now()) {
  const product = planFor(plan)
  requireThat(product, 400, 'Unknown plan.')
  const member = db.collection('members').doc(uid)
  const profile = (await member.get()).data()
  requireThat(profile, 403, 'Sign in again before paying.')
  requireThat(!membership(profile, now), 409, 'Your membership is already active.')
  // Reuse an unpaid order for retries. Never accept a client-supplied price.
  const pending = profile.pending
  if (pending?.plan === plan && pending.key === key && pending.created > now - 15 * 60000) {
    const saved = (await db.collection('orders').doc(pending.id).get()).data()
    if (saved?.uid === uid && saved.status === 'created' && saved.amount === product.amount)
      return { id: pending.id, amount: product.amount, key, plan }
  }
  const receipt = randomUUID()
  const order = await request('orders', {
    amount: product.amount,
    currency: 'INR',
    receipt,
    partial_payment: false,
  })
  requireThat(
    /^order_[a-zA-Z0-9]+$/.test(order.id) && order.currency === 'INR' && order.amount === product.amount,
    502,
    'Order creation failed.',
  )
  const data = { uid, plan, amount: order.amount, key, status: 'created', created: now, receipt }
  const batch = db.batch()
  batch.create(db.collection('orders').doc(order.id), data)
  batch.update(member, { pending: { plan, key, id: order.id, created: now } })
  await batch.commit()
  return { id: order.id, amount: product.amount, key, plan }
}

export async function reconcile(
  db,
  request,
  { orderId, paymentId, uid, key, now = Date.now(), dispute = false },
) {
  requireThat(
    /^order_[a-zA-Z0-9]+$/.test(orderId) && /^pay_[a-zA-Z0-9]+$/.test(paymentId),
    400,
    'Invalid payment reference.',
  )
  const ref = db.collection('orders').doc(orderId)
  const order = (await ref.get()).data()
  if (!order && !uid) return { ignored: true }
  requireThat(
    order && (!uid || order.uid === uid) && order.key === key,
    403,
    'This order does not match your account.',
  )
  const payment = await request('payments/' + paymentId)
  requireThat(
    payment.id === paymentId &&
      payment.order_id === orderId &&
      payment.currency === 'INR' &&
      payment.amount === order.amount &&
      payment.amount === planFor(order.plan)?.amount &&
      payment.method === 'upi',
    409,
    'Payment details do not match the order.',
  )
  const revoked = dispute || payment.status === 'refunded' || payment.amount_refunded > 0
  if (!revoked && (payment.status !== 'captured' || payment.captured !== true)) return { pending: true }
  const member = db.collection('members').doc(order.uid)
  return db.runTransaction(async (tx) => {
    const current = (await tx.get(ref)).data()
    const user = (await tx.get(member)).data()
    if (current.status === 'revoked') return { revoked: true }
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
    const purchases = [
      ...(active ? user.purchases : []),
      { plan: order.plan, confirmedAt: now, orderId },
    ]
    const subscription = terms(purchases)
    tx.update(ref, { status: 'paid', paymentId, confirmedAt: now, start, end })
    tx.update(member, { subscription, purchases, pending: null })
    return { subscription: membership({ subscription }, now) }
  })
}
