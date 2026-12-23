import { useEffect, useRef, useState } from 'react'
import {
  Users,
  ReceiptIndianRupee,
  UserRound,
  Check,
  X,
  ShieldCheck,
  ScanLine,
  ArrowRight,
  LogOut,
  LockKeyhole,
  RefreshCw,
} from 'lucide-react'
import { plans } from '../shared/plans'
import { browserSignInLinks, embeddedBrowser, isSignInLink } from './googleLogin'
import { ManualCheckout, ReviewStatus, PaymentDashboard } from './ManualPayments.jsx'
import './account.css'
const date = (value) =>
  new Date(value).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  }) + ' IST'

function Count({ value }) {
  return (
    <span className="memberCount" title="Registered Google accounts">
      <Users size={15} />
      {value == null ? '—' : value.toLocaleString('en-IN')} {value === 1 ? 'user' : 'users'}
    </span>
  )
}
export function AccountButtons({ account: a }) {
  return (
    <div className="accountbar">
      <button className="planButton" onClick={() => a.show('plans')}>
        {a.session?.sandbox ? 'Test plans' : a.session?.admin ? 'Owner' : plans[a.session?.subscription?.plan || a.provisional]?.name || 'Plans'}
        {a.session?.subscription && <span className="expires">Expires {date(a.session.subscription.end).split(',')[0]}</span>}
      </button>
      <button
        className="userButton"
        aria-label={a.user ? 'My account' : 'Sign in'}
        onClick={() => a.show('profile')}
      >
        <UserRound size={15} />
        <span>{a.user ? a.user.displayName?.split(' ')[0] || 'Account' : 'Sign in'}</span>
      </button>
    </div>
  )
}
function Directory({ a }) {
  return (
    <>
      <div className="directoryControls">
        <button aria-pressed={a.members?.activeOnly} disabled={!!a.busy} onClick={() => a.list(null, true)}>Active</button>
        <button aria-pressed={!a.members?.activeOnly} disabled={!!a.busy} onClick={() => a.list(null, false)}>
          All <Count value={a.members?.count} />
        </button>
        <button aria-label="Refresh users" disabled={!!a.busy} onClick={() => a.list(null, a.members?.activeOnly)}>
          <RefreshCw size={15} />
        </button>
      </div>
      <p>Active users had CodeLens open in the last 3 minutes.</p>
      {!a.members?.members.length && <small>No users in this view.</small>}
      <div className="directory">
        {a.members?.members.map((m) => (
          <section key={m.email}>
            <b>{m.name || 'Google user'}</b>
            {m.recent && <em className="recent">Active</em>}
            <span>{plans[m.subscription?.plan]?.name || (m.provisional ? plans[m.provisional].name + ' · Under review' : 'Free')}</span>
            <div>{m.email}</div>
            <small>
              Joined {date(m.joined)} · Last sign-in {date(m.lastLogin)}
            </small>
            {m.subscription && <small>Expires {date(m.subscription.end)}</small>}
          </section>
        ))}
      </div>
      {a.members?.cursor && (
        <button disabled={!!a.busy} onClick={() => a.list(a.members.cursor)}>
          Load more
        </button>
      )}
    </>
  )
}
export function Welcome({ account: a, onGuest }) {
  return (
    <div className="welcome" role="main">
      <section className="welcomeCard" aria-labelledby="welcomeTitle">
        <div className="intro">
          <div className="brand">
            <span className="loopLogo"><img src="/codenloop.jpg" alt="" /></span>
            CodeLens
          </div>
          <h2>See your code<br /> <em>step by step.</em></h2>
          <div className="introDemo" aria-label="Example. Doubling the second value changes 4 to 8.">
            <code><b>int</b>[] a = {'{2, 4, 6}'};</code>
            <code>a[<b>1</b>] *= 2;</code>
            <div className="introArray">
              {[2, 8, 6].map((v, i) => (
                <span key={i}><small>[{i}]</small><b>{v}</b></span>
              ))}
            </div>
          </div>
        </div>
        <div className="entry">
          <h1 id="welcomeTitle">Sign in to CodeLens</h1>
          <p>Run Java, C++, C and Python or build with HTML, CSS and JavaScript for free. Sign in to use your plan on any device.</p>
          <Login a={a} onGuest={onGuest} />
          {(a.busy || a.message) && <div role="status">{a.busy || a.message}</div>}
        </div>
      </section>
    </div>
  )
}

function Login({ a, onGuest }) {
  const embedded = embeddedBrowser(navigator.userAgent)
  const [attempt, setAttempt] = useState(() => isSignInLink(location.search) ? 'primary' : '')
  const links = embedded && browserSignInLinks(navigator.userAgent, location.origin)
  function openBrowser(choice) {
    // Stay in the original tap. Webviews may intercept anchors or ignore
    // delayed navigation, and a blocked popup doesn't always throw.
    setAttempt(choice)
    try {
      // Use a direct navigation for Chrome if the app disallows new windows.
      window.open(links[choice], choice === 'chrome' ? '_self' : '_blank', 'noopener,noreferrer')
    } catch {
      // Keep the alternative available on the current page.
    }
  }
  return (
    <>
      <button className="googleSign" type="button"
        disabled={!embedded && (!a.ready || !a.info.config || !!a.busy)}
        onClick={embedded ? () => openBrowser('primary') : a.login}>
        <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
          <path
            fill="#4285f4"
            d="M22.6 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6a5.1 5.1 0 0 1-2.3 3.4v2.9h3.7c2.1-2 3.2-4.9 3.2-8.4Z"
          />
          <path
            fill="#34a853"
            d="M12 23c3 0 5.5-1 7.4-2.7l-3.7-2.8A6.7 6.7 0 0 1 5.8 14H2v3a11 11 0 0 0 10 6Z"
          />
          <path fill="#fbbc05" d="M5.8 14a7 7 0 0 1 0-4V7H2a11 11 0 0 0 0 10z" />
          <path
            fill="#ea4335"
            d="M12 5.3c1.7 0 3.1.6 4.3 1.7l3.3-3.2A11 11 0 0 0 2 7l3.8 3A6.6 6.6 0 0 1 12 5.3Z"
          />
        </svg>
        Continue with Google
      </button>
      {embedded && <div className="browserHint">
        <span role="status">
          {!attempt ? (links.primary.startsWith('x-safari-') ? 'Opens Safari for Google sign-in.' : 'Opens your browser for Google sign-in.')
            : attempt === 'primary' && links.chrome ? 'Still here? Try Chrome if it’s installed.'
            : <>If this app blocks browsers, visit <b>{location.host}</b> directly in your browser.</>}
        </span>
        {attempt && links.chrome && <button type="button" onClick={() => openBrowser('chrome')}>
          Open in Chrome <ArrowRight size={16} />
        </button>}
      </div>}
      {onGuest && <button className="lowKey" onClick={onGuest} disabled={!!a.busy}>
        Skip for now <ArrowRight />
      </button>}
      {embedded ? null : !a.ready ? <div role="status">Checking your session…</div> : a.info.failed ? (
        <div className="accountNotice" role="alert">
          The sign-in service did not load. You can still run code and preview web pages for free.
          <button className="lowKey" onClick={() => window.location.reload()}>
            Reload and retry
          </button>
        </div>
      ) : (
        a.info.config === null && (
          <p className="accountNotice">
            Sign-in is unavailable until Firebase is connected. You can still run code and preview web pages for free.
          </p>
        )
      )}
      <small>
        Signing in shares your Google name, email, sign-in dates, recent activity and plan with the site owner. Your
        code and input stay in this browser unless you include them in a report.
      </small>
    </>
  )
}
// Display-only reference prices in rupees. Checkout always uses the plan amount in paise.
const regularPrice = { pro: 39, max: 79 }
function OfferPrice({ id }) {
  const current = plans[id].amount / 100
  return (
    <span className="offerPrice">
      <s aria-label={'Regular price ₹' + regularPrice[id]}>₹{regularPrice[id]}</s>
      <strong aria-label={'Now ₹' + current}>₹{current}</strong>
    </span>
  )
}

function Pricing({ a }) {
  const [phone, setPhone] = useState('')
  const sandbox = a.session?.sandbox
  const enabled = sandbox || a.info.payments
  const plan = plans[a.choice]
  const [scanning, setScanning] = useState(false)
  useEffect(() => setScanning(false), [a.session?.review?.id])
  if (a.session?.review?.status === 'pending') return <ReviewStatus a={a} />
  return (
    <>
      {!scanning && (
        <>
          <p>
            Step through Java, C++, C, Python and JavaScript line by line. Replay loops and see how your data changes.
          </p>
          <div className="priceGrid" role="group" aria-label="Choose a plan">
            {Object.entries(plans).map(([id, p]) => (
              <button
                key={id}
                disabled={!!a.busy}
                aria-pressed={a.choice === id}
                onClick={() => a.setChoice(id)}
              >
                <span>
                  {p.name}
                  {a.choice === id && <Check size={16} />}
                </span>
                <OfferPrice id={id} />
                <small>for {p.months} months</small>
                <b className="equivalent">₹{(p.amount / 100 / p.months).toFixed(2)}/month</b>
                {id === 'max' && <i className="bestValue">Best value</i>}
              </button>
            ))}
          </div>
          {a.session?.manual && (
            <div className="upiLine">
              <ScanLine size={17} />
              Manual QR payment · UTR required
            </div>
          )}
          <small>One payment, no auto-renewal. Your paid term starts on confirmation.</small>
        </>
      )}
      {a.session?.manual ? (
        <ManualCheckout key={a.choice} a={a} onScan={setScanning} />
      ) : a.user ? (
        <>
          {sandbox ? (
            <p className="accountNotice">Cashfree test mode · No real charge or paid access</p>
          ) : enabled && (
            <label className="checkoutPhone">
              Mobile number for Cashfree checkout
              <input type="tel" inputMode="numeric" autoComplete="tel-national" placeholder="10-digit Indian number"
                value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))} />
            </label>
          )}
          <button
            className="payBtn"
            disabled={!enabled || !!a.busy || !a.session || (!sandbox && !/^[6-9]\d{9}$/.test(phone))}
            onClick={() => a.pay(sandbox ? undefined : phone)}
          >
            <LockKeyhole size={16} />
            {sandbox ? 'Test' : 'Pay'} ₹{plan.amount / 100} for {plan.name}
            <ArrowRight size={16} />
          </button>
          {!enabled && <small>Payments are temporarily unavailable.</small>}
          <button className="lowKey" disabled={!!a.busy} onClick={a.check}>
            <RefreshCw size={14} />
            Refresh payment status
          </button>
        </>
      ) : (
        <Login a={a} />
      )}
    </>
  )
}
// Offer a preview once after a successful free run without covering the output.
export function PlanPreview({ account: a, ran }) {
  const [open, setOpen] = useState(false)
  const seen = useRef(false)
  const eligible = !a.active && (!a.user || a.session) && !a.session?.review && !a.page
  useEffect(() => {
    if (!eligible) { setOpen(false); return }
    if (!ran || seen.current) return
    seen.current = true
    try {
      if (sessionStorage.getItem('cl1.plansSeen')) return
      sessionStorage.setItem('cl1.plansSeen','1')
    } catch {}
    setOpen(true)
  }, [ran, eligible])
  if (!open || !eligible || !ran) return null
  return (
    <aside className="planPreview" aria-label="Debugger plans">
      <button className="tool" aria-label="Dismiss offer" onClick={() => setOpen(false)}><X size={15} /></button>
      <strong>Explore every step</strong>
      {Object.entries(plans).map(([id, p]) => (
        <span key={id}>{p.name} <OfferPrice id={id} /> {p.months} months
          <b>₹{(p.amount/100/p.months).toFixed(2)}/mo</b>
        </span>
      ))}
      <button className="compare" onClick={() => a.show('plans')}>Compare plans <ArrowRight size={14}/></button>
    </aside>
  )
}

export function AccountDialog({ account: a }) {
  const ref = useRef()
  useEffect(() => {
    ref.current.showModal()
  }, [])
  const sub = a.session?.subscription
  const dashboard = a.page === 'payments' && a.session?.admin
  const directory = a.page === 'members' && a.session?.admin
  const pricing = a.page === 'plans' && (!a.active || a.session?.sandbox || a.provisional)
  return (
    <dialog
      className={dashboard ? 'accountDialog reviewDashboard' : 'accountDialog'}
      ref={ref}
      aria-labelledby="accountTitle"
      onClose={() => a.show('')}
    >
      <article>
        <header>
          <h2 id="accountTitle">
            {dashboard ? 'Payment approvals'
              : directory ? 'User directory'
              : pricing && a.provisional ? plans[a.provisional].name + ' access unlocked'
              : pricing ? (a.session?.review?.status === 'pending' ? 'Payment submitted' : 'Unlock visual debugging')
              : a.user ? 'Your account' : 'Sign in to CodeLens'}
          </h2>
          <button aria-label="Close" className="tool" onClick={() => ref.current.close()}>
            <X size={17} />
          </button>
        </header>
        {dashboard ? (
          <PaymentDashboard a={a} />
        ) : directory ? (
          <Directory a={a} />
        ) : pricing ? (
          <Pricing a={a} />
        ) : a.user ? (
          <>
            <div className="profileRow">
              <ShieldCheck size={20} />
              <div>
                <b>{a.user.displayName}</b>
                <br />
                {a.user.email}
              </div>
            </div>
            <p>
              {a.provisional ? plans[a.provisional].name + ' access unlocked' : a.session?.admin
                ? 'Owner access'
                : sub
                  ? plans[sub.plan].name + ' · Expires ' + date(sub.end)
                  : 'Free · Run code and preview web pages'}
            </p>
            {a.session?.admin && (
              <button className="payBtn" onClick={() => a.show('payments')}>
                <ReceiptIndianRupee size={16} /> Payment approvals
              </button>
            )}
            {a.session?.admin && (
              <button className="lowKey" disabled={!!a.busy} onClick={() => a.list()}>
                <Users size={16} />
                View registered users
              </button>
            )}
            {(a.provisional || !a.active) && a.session?.review?.status === 'pending' && <ReviewStatus a={a} />}
            {!a.active && a.session?.review?.status !== 'pending' && (
              <button className="payBtn" onClick={() => a.show('plans')}>
                View plans <ArrowRight size={16} />
              </button>
            )}
            {sub && (
              <button className="payBtn" onClick={() => a.show('')}>
                Back to debugger
              </button>
            )}
            {a.session?.review?.status !== 'pending' && <button className="lowKey" onClick={a.check} disabled={!!a.busy}>
              <RefreshCw size={14} />
              Refresh status
            </button>}
            <button className="lowKey" onClick={a.logout} disabled={!!a.busy}>
              <LogOut size={14} />
              Sign out
            </button>
          </>
        ) : (
          <>
            <p>Keep your subscription linked to your Google account and use it across devices.</p>
            <Login a={a} />
          </>
        )}
        {(a.message || a.busy) && (
          <p className="accountNotice" role="status">
            {a.busy || a.message}
          </p>
        )}
      </article>
    </dialog>
  )
}
