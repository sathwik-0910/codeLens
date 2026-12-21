import { manualCheckout, submitManual, reviewList, decideManual } from './manual.js'
import { provisionalPlan } from '../shared/plans.js'
import { Failure, requireThat, validSignature, validOrder, pendingField, orderFor, membership, reconcile } from './billing.js'
const reply = (data, status = 200) =>
  Response.json(data, {
    status,
    headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
  })
const safeId = (id) => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id)
export async function register(db, claims, now) {
  const ref = db.collection('members').doc(claims.uid)
  const counter = db.doc('stats/registered')
  return db.runTransaction(async (tx) => {
    const current = (await tx.get(ref)).data()
    const profile = {
      email: claims.email,
      name: String(claims.name || '').slice(0, 120),
      lastLogin: claims.auth_time * 1000,
    }
    if (!current) {
      const count = (await tx.get(counter)).data()?.count || 0
      tx.set(counter, { count: count + 1 })
      tx.create(ref, { ...profile, lastSeen: now, joined: now })
    } else if (
      profile.lastLogin >= current.lastLogin &&
      (current.email !== profile.email ||
        current.name !== profile.name ||
        current.lastLogin !== profile.lastLogin)
    ) {
      tx.update(ref, { ...profile, lastSeen: now })
    } else if (now - (current.lastSeen || 0) >= 60000) {
      tx.update(ref, { lastSeen: now })
    }
    return current
  })
}
async function json(req) {
  requireThat(req.headers.get('content-type')?.startsWith('application/json'), 415, 'Expected JSON.')
  const text = await req.text()
  requireThat(text.length <= 5000, 413, 'Request is too large.')
  try {
    const data = JSON.parse(text)
    if (data && typeof data === 'object') return data
  } catch {}
  throw new Failure(400, 'Invalid request.')
}
async function notify(req, services) {
  const raw = Buffer.from(await req.arrayBuffer())
  requireThat(validSignature(services.secret, raw, req.headers.get('x-webhook-timestamp'),
    req.headers.get('x-webhook-signature')), 401, 'Invalid webhook.')
  const { type, data } = JSON.parse(raw)
  let orderId, reversalId
  if (type === 'PAYMENT_SUCCESS_WEBHOOK') {
    orderId = data.order?.order_id
  } else if (type === 'DISPUTE_CREATED') {
    orderId = data.order_details?.order_id
    reversalId = String(data.order_details?.cf_payment_id)
  } else if (type === 'REFUND_STATUS_WEBHOOK' || type === 'AUTO_REFUND_STATUS_WEBHOOK') {
    const refund = data.refund || data.auto_refund
    if (refund?.refund_status !== 'SUCCESS') return reply({ ignored: true })
    orderId = refund.order_id
    reversalId = String(refund.cf_payment_id)
  }
  // Other products on this merchant account may share the same webhook.
  if (!validOrder(orderId)) return reply({ ignored: true })
  const result = await reconcile(services, { orderId, reversalId })
  requireThat(!result.pending, 503, 'Capture pending.')
  return reply({ received: true })
}

export async function handle(req, services) {
  try {
    const { db, auth, config, owner, mode, tester, recorder } = services
    const action = new URL(req.url).searchParams.get('action')
    requireThat(
      req.method === (action === 'public' ? 'GET' : 'POST'),
      405,
      'Wrong request method.',
    )
    const payments = mode === 'production' && !services.manualSelected
    const manual = !!(owner && services.upi && !payments)
    // The browser can initialize Google sign-in even while Firestore is slow or unavailable.
    if (action === 'public') return reply({ config, payments })
    if (services.problem)
      return reply({ error: 'The site owner needs to check the Firebase service account.' }, 503)

    requireThat(db && auth, 503, 'Google sign-in is not configured yet.')
    if (action === 'webhook') {
      requireThat(mode, 503, 'Payments unavailable.')
      return await notify(req, services)
    }
    const token = req.headers.get('authorization')?.match(/^Bearer (\S+)$/)?.[1]
    requireThat(token, 401, 'Sign in with Google first.')
    const claims = await auth.verifyIdToken(token, true).catch(() => null)
    requireThat(
      claims?.email_verified &&
        claims.email &&
        claims.firebase?.sign_in_provider === 'google.com' &&
        safeId(claims.uid),
      401,
      'Sign in again with a verified Google account.',
    )
    const { uid } = claims
    const admin = !!owner && uid === owner
    const sandbox = !services.manualSelected && mode === 'sandbox' && uid === tester
    const now = Date.now()
    const body = await json(req)
    if (action === 'session') {
      const user = await register(db, claims, now)
      return reply({ uid, admin, sandbox, manual, review: user?.manualReview,
        subscription: membership(user, now), now })
    }
    if (action === 'manualCheckout' || action === 'submitManual') {
      requireThat(manual, 503, 'Manual checkout is unavailable.')
      requireThat(!admin, 403, 'Owner access is already active.')
      const handler = action === 'manualCheckout' ? manualCheckout : submitManual
      return reply(await handler(services, uid, body, now))
    }
    if (action === 'reviewList' || action === 'decideManual') {
      requireThat(admin, 403, 'Owner access only.')
      return reply(action === 'reviewList'
        ? await reviewList(db, body, uid)
        : await decideManual(db, uid, body, now))
    }
    if (action === 'members') {
      requireThat(admin, 403, 'Owner access only.')
      const activeOnly = body.activeOnly === true
      const members = db.collection('members')
      const cutoff = now - 180000
      let query = (activeOnly
        ? members.where('lastSeen', '>', cutoff).orderBy('lastSeen', 'desc')
        : members.orderBy('joined', 'desc')).limit(51)
      if (body.cursor) {
        requireThat(safeId(body.cursor), 400, 'Invalid page.')
        const last = await db.collection('members').doc(body.cursor).get()
        requireThat(last.exists, 400, 'Invalid page.')
        query = query.startAfter(last)
      }
      const [{ docs }, stats] = await Promise.all([query.get(), db.doc('stats/registered').get()])
      return reply({
        activeOnly, count: stats.data()?.count ?? null,
        members: docs.slice(0, 50).map((d) => {
          const data = d.data()
          const { name, email, joined, lastLogin } = data
          return { name, email, joined, lastLogin, recent: data.lastSeen > cutoff,
            subscription: membership(data, now), provisional: provisionalPlan(data.manualReview) }
        }),
        cursor: docs.length > 50 ? docs[49].id : null,
      })
    }
    if (action === 'debug') {
      const user = (await db.collection('members').doc(uid).get()).data()
      requireThat(admin || membership(user, now) || provisionalPlan(user?.manualReview),
        403, 'An active plan is required to debug.')
      return reply({ recorder: recorder(body.language), subscription: membership(user, now), now })
    }
    requireThat(payments || sandbox, 503, 'Payments are not enabled yet.')
    if (action === 'order') return reply(await orderFor(services, uid, body))
    if (action === 'verify') {
      let orderId = body.orderId
      if (orderId === undefined) {
        const profile = (await db.collection('members').doc(uid).get()).data()
        orderId = profile?.[pendingField(mode)]?.id
        if (!validOrder(orderId)) return reply({ pending: false })
      }
      return reply(await reconcile(services, { orderId, uid }))
    }
    throw new Failure(404, 'Unknown request.')
  } catch (e) {
    if (e instanceof Failure) return reply({ error: e.message }, e.status)
    console.error('CodeLens service failure', e.code || e.name)
    return reply({ error: 'Service temporarily unavailable. Please try again.' }, 503)
  }
}
