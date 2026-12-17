import { useState, useEffect, useRef } from 'react'
import { initializeApp } from 'firebase/app'
import { getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth'
import { plans } from '../shared/plans.js'

let auth
async function call(action, data = {}, user = auth?.currentUser) {
  const headers = {}
  const isPublic = action === 'public' || action === 'count'
  if (!isPublic) {
    if (!user) throw new Error('Sign in with Google to continue.')
    headers.Authorization = 'Bearer ' + (await user.getIdToken())
    headers['Content-Type'] = 'application/json'
  }
  const response = await fetch('/api/lens?action=' + action, {
    method: isPublic ? 'GET' : 'POST',
    headers,
    body: isPublic ? undefined : JSON.stringify(data),
    cache: 'no-store',
    signal: AbortSignal.timeout(20000),
  })
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw new Error('Account services are unavailable.')
  const result = await response.json()
  if (!response.ok) throw new Error(result.error || 'Please try again.')
  return result
}

function loadCheckout() {
  if (window.Razorpay) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://checkout.razorpay.com/v1/checkout.js'
    script.onload = resolve
    script.onerror = () => reject(new Error('Could not load secure checkout. Try again.'))
    document.head.append(script)
  })
}

function openCheckout(order, email) {
  return new Promise((resolve, reject) => {
    const checkout = new window.Razorpay({
      key: order.key,
      order_id: order.id,
      amount: order.amount,
      currency: 'INR',
      name: 'CodeLens',
      description: plans[order.plan].name + ' · ' + plans[order.plan].months + ' months',
      prefill: { email },
      theme: { color: '#245843' },
      config: {
        display: {
          blocks: { payupi: { name: 'Pay with UPI', instruments: [{ method: 'upi' }] } },
          sequence: ['block.payupi'],
          preferences: { show_default_blocks: false },
        },
      },
      handler: resolve,
      modal: { ondismiss: () => resolve(null) },
    })
    checkout.open()
  })
}

export function useAccount() {
  const [info, setInfo] = useState({})
  const [user, setUser] = useState(null)
  const [session, setSession] = useState(null)
  const [busy, setBusy] = useState('')
  const [message, setMessage] = useState('')
  const [page, setPage] = useState('')
  const [members, setMembers] = useState(null)
  const generation = useRef(0)
  const [choice, setChoice] = useState('pro')
  const active = !!(session?.subscription || session?.admin)
  function show(name) {
    setPage(name)
    setMessage('')
  }
  async function refresh(current = auth?.currentUser) {
    if (!current) return
    const id = ++generation.current
    const data = await call('session', {}, current)
    if (id !== generation.current || data.uid !== auth?.currentUser?.uid) return
    setSession(data)
    return data
  }
  useEffect(() => {
    let done = false,
      off
    call('public')
      .then((data) => {
        if (done) return
        setInfo(data)
        if (!data.config) return
        auth ??= getAuth(initializeApp(data.config))
        off = onAuthStateChanged(auth, (current) => {
          generation.current++
          setUser(current)
          setMembers(null)
          setSession(null)
          if (current)
            refresh(current).catch(() => setMessage('Cannot verify your account. Try refreshing.'))
          else setPage((old) => (old === 'members' ? '' : old))
        })
      })
      .catch(() => {
        if (!done) setInfo({ config: null, count: null, failed: true })
      })
    return () => {
      done = true
      off?.()
    }
  }, [])
  useEffect(() => {
    if (!info.config) return
    let done = false
    const update = () =>
      call('count')
        .then(({ count }) => {
          if (!done) setInfo((old) => ({ ...old, count }))
        })
        .catch(() => {}) // A missing counter must never block login.
    update()
    const interval = setInterval(() => {
      if (!document.hidden) update()
    }, 120000)
    return () => {
      done = true
      clearInterval(interval)
    }
  }, [info.config, session?.uid])
  useEffect(() => {
    if (!user) return
    const update = () => {
      if (!document.hidden) refresh(user).catch(() => {})
    }
    const interval = setInterval(update, 120000)
    window.addEventListener('focus', update)
    return () => {
      clearInterval(interval)
      window.removeEventListener('focus', update)
    }
  }, [user])
  useEffect(() => {
    if (!session?.subscription) return
    const timeout = setTimeout(
      () => {
        if (session.subscription.end - session.now <= 2100000000) setSession(null)
        refresh().catch(() => {})
      },
      Math.min(session.subscription.end - session.now, 2100000000),
    )
    return () => clearTimeout(timeout)
  }, [session])

  async function task(label, fn) {
    if (busy) return
    setBusy(label)
    setMessage('')
    try {
      await fn()
    } catch (e) {
      if (e.code === 'auth/unauthorized-domain') {
        setMessage(
          'Google sign-in is not authorized for ' +
            location.hostname +
            '. Add this hostname in Firebase Authentication settings.',
        )
        return
      }
      if (e.code === 'auth/operation-not-allowed') {
        setMessage('Enable Google under Sign-in method in Firebase Authentication.')
        return
      }
      setMessage(
        e.code?.startsWith('auth/')
          ? 'Google sign-in did not finish. Allow pop-ups and try again.'
          : e.message || 'Please try again.',
      )
    } finally {
      setBusy('')
    }
  }
  function login() {
    return task('Signing in…', async () => {
      const provider = new GoogleAuthProvider()
      provider.setCustomParameters({ prompt: 'select_account' })
      const signed = await signInWithPopup(auth, provider)
      await refresh(signed.user)
    })
  }
  function pay() {
    return task('Preparing checkout…', async () => {
      const order = await call('order', { plan: choice })
      if (order.amount !== plans[choice].amount || order.plan !== choice)
        throw new Error('Plan mismatch. Reload the page.')
      await loadCheckout()
      setPage('')
      try {
        const proof = await openCheckout(order, user.email)
        setPage('plans')
        if (!proof) {
          setMessage('Checkout closed. If you paid, refresh your status before trying again.')
          return
        }
        setBusy('Verifying payment…')
        const verified = await call('verify', proof)
        if (verified.revoked) throw new Error('Payment reversed.')
        for (let n = 0; n < 5; n++) {
          const data = await refresh()
          if (data?.subscription) {
            setMessage('Payment confirmed. Your debugger is ready.')
            return
          }
          await new Promise((resolve) => setTimeout(resolve, 2500))
        }
        setMessage('Confirmation pending. Refresh your status before paying again.')
      } catch {
        setPage('plans')
        setMessage(
          'Payment not confirmed. If debited, refresh your status before paying again. Order ' +
            order.id,
        )
      }
    })
  }
  function list(cursor) {
    return task('Loading users…', async () => {
      const data = await call('members', { cursor })
      if (!auth.currentUser || auth.currentUser.uid !== user.uid) return
      setMembers((old) => ({
        ...data,
        members: [...(cursor ? old?.members || [] : []), ...data.members],
      }))
      setPage('members')
    })
  }
  return {
    info,
    user,
    session,
    active,
    busy,
    message,
    page,
    show,
    choice,
    setChoice,
    login,
    pay,
    members,
    list,
    logout: () =>
      task('Signing out…', async () => {
        await signOut(auth)
        show('')
      }),
    check: () =>
      task('Checking…', async () => {
        await refresh()
        setMessage('Account status updated.')
      }),
    recorder: async () => {
      try {
        return (await call('debug')).recorder
      } catch (e) {
        setSession(null)
        show('plans')
        setMessage(e.message)
        throw e
      }
    },
  }
}
