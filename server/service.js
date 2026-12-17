import { Failure, requireThat, validSignature, orderFor, membership, reconcile } from './billing.js'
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
      tx.create(ref, { ...profile, joined: now })
    } else if (
      profile.lastLogin >= current.lastLogin &&
      (current.email !== profile.email ||
        current.name !== profile.name ||
        current.lastLogin !== profile.lastLogin)
    ) {
      tx.update(ref, profile)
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
  const { db, request, webhookSecret, key } = services
  const raw = Buffer.from(await req.arrayBuffer())
  requireThat(
    validSignature(webhookSecret, raw, req.headers.get('x-razorpay-signature')),
    401,
    'Invalid webhook.',
  )
  const { event, payload } = JSON.parse(raw)
  if (!['payment.captured', 'order.paid', 'refund.processed', 'payment.dispute.created'].includes(event))
    return reply({ ignored: true })
  const paymentId =
    payload.payment?.entity?.id ||
    payload.refund?.entity?.payment_id ||
    payload.dispute?.entity?.payment_id
  requireThat(/^pay_[a-zA-Z0-9]+$/.test(paymentId), 400, 'Missing payment reference.')
  const orderId = payload.payment?.entity?.order_id || (await request('payments/' + paymentId)).order_id
  if (!orderId) return reply({ ignored: true })
  const result = await reconcile(db, request, {
    orderId,
    paymentId,
    key,
    dispute: event === 'payment.dispute.created',
  })
  requireThat(!result.pending, 503, 'Capture pending.')
  return reply({ received: true })
}

export async function handle(req, services) {
  try {
    const { db, auth, config, owner, key, secret, webhookSecret, request, recorder } = services
    const action = new URL(req.url).searchParams.get('action')
    requireThat(
      req.method === (action === 'public' || action === 'count' ? 'GET' : 'POST'),
      405,
      'Wrong request method.',
    )
    const payments = !!(key && secret && webhookSecret)
    // The browser can initialize Google sign-in even while Firestore is slow or unavailable.
    if (action === 'public') return reply({ config, payments })
    if (services.problem)
      return reply({ error: 'The site owner needs to check the Firebase service account.' }, 503)
    if (action === 'count') {
      const count = db ? ((await db.doc('stats/registered').get()).data()?.count ?? 0) : null
      return reply({ count })
    }
    requireThat(db && auth, 503, 'Google sign-in is not configured yet.')
    if (action === 'webhook') {
      requireThat(payments, 503, 'Payments unavailable.')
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
    const now = Date.now()
    const body = await json(req)
    if (action === 'session') {
      const user = await register(db, claims, now)
      return reply({ uid, admin, subscription: membership(user, now), now })
    }
    if (action === 'members') {
      requireThat(admin, 403, 'Owner access only.')
      let query = db.collection('members').orderBy('joined', 'desc').limit(51)
      if (body.cursor) {
        requireThat(safeId(body.cursor), 400, 'Invalid page.')
        const last = await db.collection('members').doc(body.cursor).get()
        requireThat(last.exists, 400, 'Invalid page.')
        query = query.startAfter(last)
      }
      const { docs } = await query.get()
      return reply({
        members: docs.slice(0, 50).map((d) => {
          const data = d.data()
          const { name, email, joined, lastLogin } = data
          return { name, email, joined, lastLogin, subscription: membership(data, now) }
        }),
        cursor: docs.length > 50 ? docs[49].id : null,
      })
    }
    if (action === 'debug') {
      const user = (await db.collection('members').doc(uid).get()).data()
      requireThat(admin || membership(user, now), 403, 'An active plan is required to debug.')
      return reply({ recorder: recorder(), subscription: membership(user, now), now })
    }
    requireThat(payments, 503, 'Payments are not enabled yet.')
    if (action === 'order') return reply(await orderFor(db, uid, body.plan, request, key))
    if (action === 'verify') {
      const {
        razorpay_order_id: orderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: signature,
      } = body
      requireThat(/^order_[a-zA-Z0-9]+$/.test(orderId), 400, 'Invalid order.')
      const order = await db.collection('orders').doc(orderId).get()
      requireThat(
        order.data()?.uid === uid && validSignature(secret, order.id + '|' + paymentId, signature),
        403,
        'Could not confirm this payment.',
      )
      return reply(await reconcile(db, request, { orderId: order.id, paymentId, uid, key }))
    }
    throw new Failure(404, 'Unknown request.')
  } catch (e) {
    if (e instanceof Failure) return reply({ error: e.message }, e.status)
    console.error('CodeLens service failure', e.code || e.name)
    return reply({ error: 'Service temporarily unavailable. Please try again.' }, 503)
  }
}
