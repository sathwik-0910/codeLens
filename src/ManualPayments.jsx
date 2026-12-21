import { useState, useEffect, useRef } from 'react'
import { QRCodeCanvas } from 'qrcode.react'
import {
  ArrowLeft, Check, ChevronLeft, ChevronRight, CircleCheck, Clock3, Download, Inbox, RefreshCw, ScanLine, ShieldCheck, X,
} from 'lucide-react'
import { plans } from '../shared/plans.js'
import { dayMs, dayStart, indiaDay } from '../shared/paymentDay.js'
import { validateQr } from './upi.js'
import './manual.css'

const date = (time) => new Date(time).toLocaleString('en-IN', {
  day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit',
  timeZone: 'Asia/Kolkata',
}) + ' IST'

export function ReviewStatus({ a }) {
  const review = a.session.review
  const plan = plans[review.plan]
  const pending = review.status === 'pending'
  return (
    <section className="reviewStatus" role="status">
      <strong><Clock3 size={17} />{pending ? 'Payment under review' : 'Payment needs attention'}</strong>
      <p>{plan.name} · ₹{plan.amount / 100} · Reference ending {review.lastFour}</p>
      <small>{date(review.submittedAt)}</small>
      <p>{a.provisional
        ? 'All debugging features are available now. Your paid term starts on approval. If the payment is rejected, access ends.'
        : pending ? 'We’ll check the bank credit. Your plan starts on approval. Please don’t pay again.'
        : review.reason + '. Check your bank record and resubmit the correct reference. Don’t pay twice.'}</p>
      {a.provisional && <button className="payBtn" onClick={() => a.show('')}>Start debugging</button>}
      {pending && <button className="lowKey" disabled={!!a.busy} onClick={a.check}>
        <RefreshCw size={14} /> Refresh payment status
      </button>}
    </section>
  )
}

function PaymentQr({ checkout }) {
  const [saveHint, setSaveHint] = useState('')
  const qr = useRef(null)
  function saveQr() {
    try {
      const link = document.createElement('a')
      link.download = 'CodeLens-' + checkout.plan + '-UPI.png'
      link.href = qr.current.toDataURL('image/png')
      link.click()
      setSaveHint('Select the saved image in your payment app’s scanner if supported, or scan from another phone.')
    } catch {
      setSaveHint('Couldn’t save the QR. Take a screenshot or scan from another phone.')
    }
  }
  return (
    <div className="scanCard">
      <strong>Scan this QR code to pay ₹{checkout.amount / 100}</strong>
      <QRCodeCanvas ref={qr} value={checkout.url} size={540} level="M" marginSize={4}
        style={{width: 180, height: 'auto'}} role="img"
        aria-label={'Scan to pay ₹' + checkout.amount / 100} />
      <button type="button" className="saveQr" onClick={saveQr}><Download size={16} /> Save QR</button>
      {saveHint && <small role="status">{saveHint}</small>}
      <small>Check the recipient and keep the payment note <b>{checkout.note}</b>.</small>
      <small className="upiWarning">Don’t pay again if pending or debited.</small>
    </div>
  )
}

export function ManualCheckout({ a, onScan }) {
  const [checkout, setCheckout] = useState(null)
  const [utr, setUtr] = useState('')
  const [retry, setRetry] = useState(false)
  const plan = plans[a.choice]
  const rejected = a.session.review?.status === 'rejected'
  const correction = rejected && a.session.review.plan === a.choice

  function start() {
    a.task('Preparing QR code…', async () => {
      const result = await a.request('manualCheckout', { plan: a.choice })
      if (result.amount !== plan.amount || result.plan !== a.choice)
        throw new Error('Checkout changed. Reload the page.')
      validateQr(result)
      setCheckout(result)
      onScan(true)
    })
  }
  function submit(event) {
    event.preventDefault()
    a.task('Sending for review…', async () => {
      const review = await a.request('submitManual', { plan: checkout.plan, note: checkout.note, utr })
      a.submitted(review)
    })
  }
  if (!checkout) return (
    <>
      {rejected && <ReviewStatus a={a} />}
      <button className="payBtn" onClick={start} disabled={!!a.busy}>
        <ScanLine size={17} /> {correction ? 'Correct payment reference' : 'Pay ₹' + plan.amount / 100 + ' by QR code'}
      </button>
      <small>{rejected ? 'Corrected references need approval before access starts.'
        : 'Submit your UTR to unlock all debugging features while we verify your payment.'}</small>
    </>
  )
  return (
    <form className="manualCheckout" onSubmit={submit}>
      <div className="upiSummary">
        <button type="button" className="lowKey" onClick={() => { setCheckout(null); onScan(false) }} disabled={!!a.busy}>
          <ArrowLeft size={14} /> Plans
        </button>
        <strong>{plan.name} · {plan.months} months · ₹{plan.amount / 100}</strong>
      </div>
      {correction && !retry ? (
        <>
          <ReviewStatus a={a} />
          <button type="button" className="lowKey" onClick={() => setRetry(true)}>
            No money debited? Show QR
          </button>
        </>
      ) : (
        <PaymentQr checkout={checkout} />
      )}
      <label>Payment reference (UTR)
        <input autoComplete="off" required inputMode="numeric" pattern="[0-9]{12}" maxLength={12}
          value={utr} onChange={(e) => setUtr(e.target.value.replace(/\D/g, ''))}
          placeholder="12 digits from your receipt" />
      </label>
      <small>After a successful payment, enter the 12-digit UTR from your receipt and submit it for approval. Never enter a PIN or OTP here.</small>
      <button className="payBtn" disabled={!!a.busy || utr.length !== 12}>
        {rejected ? 'Submit for approval' : 'Submit UTR and unlock ' + plan.name}
      </button>
    </form>
  )
}

function PaymentRow({ row, decide, busy }) {
  const [action, setAction] = useState('')
  const [verified, setVerified] = useState(false)
  const [reason, setReason] = useState('')
  const approve = action === 'approved'
  const pending = row.status === 'pending'
  const plan = plans[row.plan]
  function choose(value) {
    setAction(value)
    setReason('')
    setVerified(false)
  }
  return (
    <section className="paymentRow">
      <div className="paymentHead">
        <div><strong>{row.name || 'Google user'}</strong><small>{row.email}</small></div>
        <div><strong>₹{row.amount / 100}</strong><small>{plan.name} · {plan.months} months</small></div>
      </div>
      <div className="paymentRefs">
        <span>UPI reference <b>{row.utr}</b></span>
        <span>Payment note <b>{row.note}</b></span>
        {pending && <span>{row.instantAccess ? 'Full access active during review' : 'Waiting for access'}</span>}
      </div>
      <div className="paymentFoot">
        <small>{pending ? 'Submitted ' : 'Reviewed '}{date(row.reviewedAt || row.submittedAt)}</small>
        {pending ? !action && (
          <div className="reviewActions">
            <button disabled={busy} onClick={() => choose('rejected')}><X size={15} />Reject</button>
            <button disabled={busy} className="payBtn" onClick={() => choose('approved')}><Check size={15} />Approve</button>
          </div>
        ) : <strong className={'decision ' + row.status}>{row.status}</strong>}
      </div>
      {row.expiresAt && <small>Access through {date(row.expiresAt)}</small>}
      {row.reason && <small>{row.reason}</small>}
      {action && <div className="reviewConfirm">
        {approve ? (
          <label><input type="checkbox" checked={verified} onChange={(e) => setVerified(e.target.checked)} />
            I matched the ₹{row.amount / 100} credit and UPI reference {row.utr} in my bank account.
          </label>
        ) : (
          <select aria-label="Rejection reason" value={reason} onChange={(e) => setReason(e.target.value)}>
            <option value="">Select a reason to show the customer</option>
            <option>Credit not found</option><option>Amount mismatch</option><option>Incorrect reference</option>
          </select>
        )}
        {!approve && row.instantAccess && <small>Rejecting this payment revokes debugger access immediately.</small>}
        <div className="reviewActions">
          <button disabled={busy} onClick={() => choose('')}>Cancel</button>
          <button className={approve ? 'payBtn' : 'rejectBtn'} disabled={busy || (approve ? !verified : !reason)}
            onClick={() => decide({ id: row.id, decision: action, verified, reason })}>
            {approve ? 'Activate ' + plan.name : 'Confirm rejection'}
          </button>
        </div>
      </div>}
    </section>
  )
}

function DailyApprovals({ day, setDay, data }) {
  const [limit, setLimit] = useState(30)
  useEffect(() => setLimit(30), [day])
  const today = indiaDay()
  const changeDay = delta => setDay(indiaDay(dayStart(day) + delta * dayMs))
  return (
    <section className="dailyApprovals" aria-label="Daily approvals">
      <div className="approvalDate">
        <button aria-label="Previous day" onClick={() => changeDay(-1)} disabled={day <= '0001-01-01'}><ChevronLeft size={16} /></button>
        <input type="date" aria-label="Approval date" min="0001-01-01" max={today} value={day}
          onChange={e => { if (e.target.validity.valid && e.target.value) setDay(e.target.value) }} />
        <button aria-label="Next day" onClick={() => changeDay(1)} disabled={day >= today}><ChevronRight size={16} /></button>
        <button disabled={day === today} onClick={() => setDay(today)}>Today</button>
      </div>
      {data && <>
        <div className="approvalTotal" role="status">
          <div><small>Approved by you · IST</small>
            <strong>₹{(data.total / 100).toLocaleString('en-IN')}</strong>
          </div>
          <div><b>{data.rows.length} {data.rows.length === 1 ? 'payment' : 'payments'}</b>
            <small>{Object.entries(plans).map(([id, plan]) =>
              plan.name + ' ' + data.rows.filter(row => row.plan === id).length).join(' · ')}</small>
          </div>
        </div>
        {!data.rows.length && <div className="reviewEmpty"><Inbox />No approvals on this day</div>}
        {data.rows.slice(0, limit).map(row => (
          <div className="approvalEntry" key={row.id}>
            <div><strong>{row.name || 'Google user'}</strong><small>{row.email}</small></div>
            <div><b>₹{row.amount / 100}</b><small>{plans[row.plan].name}</small></div>
            <span>UTR <code>{row.utr}</code></span>
            <time dateTime={new Date(row.reviewedAt).toISOString()}>{new Date(row.reviewedAt).toLocaleTimeString('en-IN',
              { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' })}</time>
          </div>
        ))}
        {data.rows.length > limit && <button onClick={() => setLimit(limit + 30)}>Load more</button>}
      </>}
    </section>
  )
}

export function PaymentDashboard({ a }) {
  const [view, setView] = useState('Pending')
  const [day, setDay] = useState(() => indiaDay())
  const history = view === 'History'
  const daily = view === 'Daily'
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const uid = a.session.uid
  useEffect(() => {
    let current = true
    setLoading(true)
    setError('')
    setData(null)
    a.request('reviewList', daily ? { day } : { history }).then((page) => {
      if (current) setData(page)
    }).catch((e) => {
      if (current) setError(e.message)
    }).finally(() => {
      if (current) setLoading(false)
    })
    return () => { current = false }
  }, [uid, history, daily, day, reload])

  async function more() {
    setBusy(true)
    setError('')
    try {
      const page = await a.request('reviewList', { history, cursor: data.cursor })
      setData({ ...page, rows: [...data.rows, ...page.rows] })
    } catch (e) { setError(e.message) }
    finally { setBusy(false) }
  }
  async function decide(body) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await a.request('decideManual', body)
      setNotice(body.decision === 'approved' ? 'Payment approved. Paid term started.' : 'Payment rejected. Any access from this request has ended.')
      setReload((n) => n + 1)
    } catch (e) { setError(e.message + ' Refresh to check the latest decision.') }
    finally { setBusy(false) }
  }
  return (
    <>
      <div className="reviewTools">
        {['Pending', 'Daily', 'History'].map(tab => (
          <button key={tab} aria-pressed={view === tab} disabled={busy} onClick={() => { setView(tab); setNotice('') }}>
            {tab}{tab === 'Pending' && data?.count != null && <b>{data.count}</b>}
          </button>
        ))}
        <button aria-label="Refresh payments" disabled={busy || loading}
          onClick={() => { setReload((n) => n + 1); setNotice('') }}><RefreshCw size={16} /></button>
      </div>
      {!a.session.manual && <small>Manual checkout is off. Existing requests can still be reviewed.</small>}
      {view === 'Pending' && <p className="bankReminder"><ShieldCheck size={17} />Check the credit in your bank app before approving. Match the amount and reference number.</p>}
      {error && <p role="alert" className="reviewError">{error}</p>}
      {notice && <p role="status" className="accountNotice">{notice}</p>}
      {loading && <small>Loading payments…</small>}
      {daily ? (
        <DailyApprovals day={day} setDay={setDay} data={data?.day === day ? data : null} />
      ) : !data?.day && (
        <div className="reviewList">
          {data?.rows.length === 0 && (
            <div className="reviewEmpty">{history ? <Inbox /> : <CircleCheck />}
              {history ? 'No reviewed payments yet' : 'No payments awaiting review'}
            </div>
          )}
          {data?.rows.map((row) => <PaymentRow key={row.id} row={row} busy={busy} decide={decide} />)}
          {data?.cursor && <button disabled={busy} onClick={more}>Load more</button>}
        </div>
      )}
    </>
  )
}
