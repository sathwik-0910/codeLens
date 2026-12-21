import { createHash } from 'node:crypto'
import { membership, requireThat, grantTerm } from './billing.js'
import { planFor } from '../shared/plans.js'
import { dayStart, dayMs } from '../shared/paymentDay.js'

export function manualConfig(env) {
  if (env.PAYMENT_PROVIDER !== 'manual' || env.VERCEL_ENV !== 'production') return null
  const address = env.MANUAL_UPI_ID?.trim()
  if (!env.OWNER_FIREBASE_UID?.trim() || !address || !/^[\w.-]{2,128}@[a-zA-Z0-9.-]{2,64}$/.test(address))
    return null
  return address
}

const requests = (db) => db.collection('manualPayments')
const digest = (text) => createHash('sha256').update(text).digest('hex')
// Keep the same note when a buyer corrects a typo after rejection.
const reference = (uid, plan, address, user) =>
  'CL' + digest([uid, plan, address, user.subscription?.end || 'first'].join(':')).slice(0, 10).toUpperCase()

function checkBuyer(user, now) {
  requireThat(user, 403, 'Sign in again before paying.')
  requireThat(!membership(user, now), 409, 'Your membership is already active.')
  requireThat(user.manualReview?.status !== 'pending', 409, 'Already submitted. Refresh your status.')
}

// The personal address is available only to a signed-in buyer opening a payment.
export async function manualCheckout({ db, upi }, uid, { plan }, now) {
  const product = planFor(plan)
  requireThat(product, 400, 'Unknown plan.')
  const user = (await db.collection('members').doc(uid).get()).data()
  checkBuyer(user, now)
  const note = reference(uid, plan, upi, user)
  const amount = (product.amount / 100).toFixed(2)
  const url = 'upi://pay?pa=' + encodeURIComponent(upi) + '&pn=CodeLens&am=' + amount + '&cu=INR&tn=' + note
  return { url, note, plan, amount: product.amount }
}

export async function submitManual({ db, upi }, uid, { plan, utr, note }, now) {
  const product = planFor(plan)
  requireThat(product, 400, 'Unknown plan.')
  requireThat(typeof utr === 'string' && /^\d{12}$/.test(utr), 400, 'Enter the 12-digit UPI reference number.')
  const member = db.collection('members').doc(uid)
  const record = requests(db).doc()
  const lock = db.collection('manualReferences').doc(digest(utr))
  return db.runTransaction(async (tx) => {
    const user = (await tx.get(member)).data()
    checkBuyer(user, now)
    requireThat(note === reference(uid, plan, upi, user), 409, 'Reopen checkout and check your plan.')
    requireThat(!(await tx.get(lock)).exists, 409,
      'This reference is already submitted. Check your payment history before paying again.')
    // Corrections need verification so rejection cannot be undone by entering
    // another number. A confirmed purchase restores eligibility at renewal.
    const instantAccess = user.manualReview?.status !== 'rejected'
    const review = { id: record.id, status: 'pending', plan, submittedAt: now, lastFour: utr.slice(-4), instantAccess }
    tx.create(lock, { id: record.id })
    tx.create(record, {
      ...review, uid, email: user.email, name: user.name, utr, note,
      amount: product.amount, queuedAt: now,
    })
    tx.update(member, { manualReview: review })
    return review
  })
}

// Use separate timestamp fields for pending and reviewed lists. Each query only
// needs a Firestore single-field index, even after a long history of approvals.
export async function reviewList(db, { history, cursor, day }, owner) {
  if (day !== undefined) {
    const start = dayStart(day)
    requireThat(Number.isFinite(start), 400, 'Choose a valid approval date.')
    // Bound the read to one day using the existing reviewedAt index. Older
    // approvals also have reviewedAt and reviewedBy, so no migration is needed.
    const snapshot = await requests(db)
      .where('reviewedAt', '>=', start).where('reviewedAt', '<', start + dayMs)
      .orderBy('reviewedAt', 'desc')
      .select('id', 'name', 'email', 'utr', 'amount', 'plan', 'reviewedAt', 'status', 'reviewedBy')
      .get()
    const rows = snapshot.docs
      .filter(doc => doc.get('status') === 'approved' && doc.get('reviewedBy') === owner)
      .map(doc => {
        const { id, name, email, utr, amount, plan, reviewedAt } = doc.data()
        return { id, name, email, utr, amount, plan, reviewedAt }
      })
    return { day, rows, total: rows.reduce((sum, row) => sum + row.amount, 0) }
  }
  const field = history ? 'reviewedAt' : 'queuedAt'
  let query = requests(db).orderBy(field, 'desc').limit(31)
  if (cursor) {
    requireThat(typeof cursor === 'string' && /^[a-zA-Z0-9]{20}$/.test(cursor), 400, 'Invalid page.')
    const last = await requests(db).doc(cursor).get()
    requireThat(last.get(field), 409, 'List changed. Refresh payments.')
    query = query.startAfter(last)
  }
  const { docs } = await query.get()
  const count = await requests(db).orderBy('queuedAt').count().get()
  return {
    rows: docs.slice(0, 30).map((doc) => doc.data()),
    cursor: docs.length > 30 ? docs[29].id : null,
    count: count.data().count,
  }
}

export async function decideManual(db, owner, { id, decision, verified, reason }, now) {
  requireThat(typeof id === 'string' && /^[a-zA-Z0-9]{20}$/.test(id), 400, 'Invalid request.')
  requireThat(['approved', 'rejected'].includes(decision), 400, 'Choose a decision.')
  const approve = decision === 'approved'
  if (approve) requireThat(verified === true, 400, 'Check the credit in your bank account first.')
  else requireThat(['Credit not found', 'Amount mismatch', 'Incorrect reference'].includes(reason),
    400, 'Choose a reason.')
  const record = requests(db).doc(id)
  return db.runTransaction(async (tx) => {
    const row = (await tx.get(record)).data()
    requireThat(row, 404, 'Payment request not found.')
    requireThat(row.status === 'pending', 409, 'Already reviewed. Refresh payments.')
    requireThat(row.uid !== owner, 403, 'You cannot review your own payment.')
    requireThat(planFor(row.plan)?.amount === row.amount, 409, 'Plan or price changed. Review manually.')
    const member = db.collection('members').doc(row.uid)
    const lock = db.collection('manualReferences').doc(digest(row.utr))
    const user = (await tx.get(member)).data()
    const reserved = (await tx.get(lock)).data()
    requireThat(user?.manualReview?.id === id && reserved?.id === id, 409, 'Payment record mismatch.')
    const outcome = { status: decision, reviewedAt: now, instantAccess: false, ...(approve ? {} : { reason }) }
    const changes = { manualReview: { ...user.manualReview, ...outcome } }
    if (approve) {
      Object.assign(changes, grantTerm(user, 'manual_' + id, row.plan, now))
    } else {
      // Releasing a rejected reference lets the rightful payer correct a typo.
      tx.delete(lock)
    }
    const { queuedAt, ...original } = row
    tx.set(record, { ...original, ...outcome, reviewedBy: owner,
      ...(approve ? { expiresAt: changes.subscription.end } : {}) })
    tx.update(member, changes)
    return outcome
  })
}
