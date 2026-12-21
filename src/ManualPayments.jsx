import { useState, useEffect, useRef } from 'react'
import { QRCodeCanvas } from 'qrcode.react'
import {
  ArrowLeft, ArrowUpRight, Check, CircleCheck, Clock3, Download, Inbox, RefreshCw, ScanLine, ShieldCheck, X,
} from 'lucide-react'
import { plans } from '../shared/plans.js'
import { upiOptions } from './upi.js'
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
      <strong><Clock3 size={17} />{pending ? 'Awaiting approval' : 'Payment needs attention'}</strong>
      <p>{plan.name} · ₹{plan.amount / 100} · Reference ending {review.lastFour}</p>
      <small>{date(review.submittedAt)}</small>
      <p>{pending ? 'We’ll check the bank credit. Your plan starts on approval. Please don’t pay again.'
        : review.reason + '. Check your bank record and resubmit the correct reference. Don’t pay twice.'}</p>
      {pending && <button className="lowKey" disabled={!!a.busy} onClick={a.check}>
        <RefreshCw size={14} /> Refresh payment status
      </button>}
    </section>
  )
}

function PaymentApps({ checkout }) {
  const [selected, setSelected] = useState('')
  const [saveHint, setSaveHint] = useState('')
  const qr = useRef(null)
  const mobile = !!checkout.options[0].href
  function saveQr() {
    try {
      const link = document.createElement('a')
      link.download = 'CodeLens-' + checkout.plan + '-UPI.png'
      link.href = qr.current.toDataURL('image/png')
      link.click()
      setSaveHint('Open Scan in your UPI app and select the saved image if supported. You can also scan from another phone.')
    } catch {
      setSaveHint('Couldn’t save the QR. Take a screenshot or scan from another phone.')
    }
  }
  const apps = (
    <div className="upiApps" role="group" aria-label="Choose a UPI app">
      {checkout.options.map(({ name, href }) => href ? (
        <a key={name} href={href} onClick={() => setSelected(name)}>{name}</a>
      ) : (
        <button key={name} type="button" aria-pressed={selected === name}
          onClick={() => setSelected(name)}>{name}</button>
      ))}
    </div>
  )
  return (
    <div className="scanCard">
      <strong>Scan to pay ₹{checkout.amount / 100} · Check the recipient</strong>
      <QRCodeCanvas ref={qr} value={checkout.url} size={540} level="M" marginSize={4}
        style={{width: 180, height: 'auto'}} role="img"
        aria-label={'Scan to pay ₹' + checkout.amount / 100 + ' with UPI'} />
      <button type="button" className="saveQr" onClick={saveQr}><Download size={16} /> Save QR</button>
      <small role="status">{saveHint || (mobile
        ? 'On one phone? Save the QR and select it in your UPI scanner if supported.'
        : 'Open ' + (selected || 'your UPI app') + ' on your phone and scan this QR code.')}</small>
      <small>Keep the payment note <b>{checkout.note}</b></small>
      {mobile ? (
        <details className="directUpi">
          <summary>Open PhonePe, Google Pay or Paytm</summary>
          <a className="anyUpi" href={checkout.url} onClick={() => setSelected('your UPI app')}>
            Pay by any UPI app <ArrowUpRight size={15} />
          </a>
          {apps}
        </details>
      ) : apps}
      <small className="upiWarning">Declined? Check {mobile && selected ? selected : 'your app'} and bank history.
        Don’t pay again if pending or debited.</small>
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
    a.task('Preparing UPI payment…', async () => {
      const result = await a.request('manualCheckout', { plan: a.choice })
      if (result.amount !== plan.amount || result.plan !== a.choice)
        throw new Error('Checkout changed. Reload the page.')
      setCheckout({ ...result, options: upiOptions(result, navigator) })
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
        <ScanLine size={17} /> {correction ? 'Correct payment reference' : 'Pay ₹' + plan.amount / 100 + ' with UPI'}
      </button>
      <small>The owner checks your reference and the bank credit before activating your plan.</small>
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
        <PaymentApps checkout={checkout} />
      )}
      <label>UPI reference number (UTR)
        <input autoComplete="off" required inputMode="numeric" pattern="[0-9]{12}" maxLength={12}
          value={utr} onChange={(e) => setUtr(e.target.value.replace(/\D/g, ''))}
          placeholder="12 digits from your receipt" />
      </label>
      <small>Only submit a successful payment’s 12-digit reference. Never enter a PIN or OTP here.</small>
      <button className="payBtn" disabled={!!a.busy || utr.length !== 12}>Submit for approval</button>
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

export function PaymentDashboard({ a }) {
  const [history, setHistory] = useState(false)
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
    a.request('reviewList', { history }).then((page) => {
      if (current) setData(page)
    }).catch((e) => {
      if (current) setError(e.message)
    }).finally(() => {
      if (current) setLoading(false)
    })
    return () => { current = false }
  }, [uid, history, reload])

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
      setNotice(body.decision === 'approved' ? 'Payment approved. Access activated.' : 'Payment request rejected.')
      setReload((n) => n + 1)
    } catch (e) { setError(e.message + ' Refresh to check the latest decision.') }
    finally { setBusy(false) }
  }
  return (
    <>
      <div className="reviewTools">
        <button aria-pressed={!history} disabled={busy} onClick={() => { setHistory(false); setNotice('') }}>
          Pending {data && <b>{data.count}</b>}
        </button>
        <button aria-pressed={history} disabled={busy} onClick={() => { setHistory(true); setNotice('') }}>History</button>
        <button aria-label="Refresh payments" disabled={busy || loading}
          onClick={() => { setReload((n) => n + 1); setNotice('') }}><RefreshCw size={16} /></button>
      </div>
      {!a.session.manual && <small>Manual checkout is off. Existing requests can still be reviewed.</small>}
      {!history && <p className="bankReminder"><ShieldCheck size={17} />Check the credit in your bank app before approving. Match the amount and reference number.</p>}
      {error && <p role="alert" className="reviewError">{error}</p>}
      {notice && <p role="status" className="accountNotice">{notice}</p>}
      <div className="reviewList">
        {loading && <small>Loading payments…</small>}
        {data?.rows.length === 0 && (
          <div className="reviewEmpty">{history ? <Inbox /> : <CircleCheck />}
            {history ? 'No reviewed payments yet' : 'No payments awaiting review'}
          </div>
        )}
        {data?.rows.map((row) => <PaymentRow key={row.id} row={row} busy={busy} decide={decide} />)}
        {data?.cursor && <button disabled={busy} onClick={more}>Load more</button>}
      </div>
    </>
  )
}
