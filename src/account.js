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
  if (window.Cashfree) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://sdk.cashfree.com/js/v3/cashfree.js'
    script.onload = resolve
    script.onerror = () => reject(new Error('Could not load secure checkout. Try again.'))
    document.head.append(script)
  })
}

function openCheckout(order) {
  return window.Cashfree({ mode: order.mode }).checkout({
    paymentSessionId: order.sessionId,
    redirectTarget: '_modal',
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
    const interval = setInterval(update, session?.review?.status === 'pending' ? 20000 : 120000)
    window.addEventListener('focus', update)
    return () => {
      clearInterval(interval)
      window.removeEventListener('focus', update)
    }
  }, [user, session?.review?.status])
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
  async function verify(orderId) {
    const result = await call('verify', { orderId }, user)
    if (auth.currentUser?.uid !== user.uid) return
    await refresh(user)
    if (result.revoked) setMessage('Payment reversed.')
    else if (result.tested) setMessage('Test payment verified. No charge or live subscription.')
    else if (result.subscription) setMessage('Payment confirmed. Your debugger is ready.')
    else if (result.pending) setMessage('Payment unconfirmed. If debited, refresh status before paying again.')
    else setMessage('Account status updated.')
    return result
  }
  function pay(phone) {
    return task('Preparing checkout…', async () => {
      const order = await call('order', { plan: choice, phone }, user)
      if (order.amount !== plans[choice].amount || order.plan !== choice ||
          order.mode !== (session.sandbox ? 'sandbox' : 'production'))
        throw new Error('Checkout changed. Reload the page.')
      await loadCheckout()
      if (auth.currentUser?.uid !== user.uid) return
      setPage('')
      try {
        const result = await openCheckout(order)
        setPage('plans')
        setBusy('Verifying payment…')
        const status = await verify(order.id)
        if (status?.pending && result?.paymentDetails) {
          await new Promise((resolve) => setTimeout(resolve, 2500))
          await verify(order.id)
        }
      } catch {
        setPage('plans')
        setMessage('Payment unconfirmed. If debited, refresh status before paying again. Order ' + order.id)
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
    task,
    request: (action, data) => call(action, data, user),
    submitted: (review) => {
      if (auth.currentUser?.uid !== user.uid) return
      generation.current++
      setSession((old) => old && { ...old, review })
    },
    logout: () =>
      task('Signing out…', async () => {
        await signOut(auth)
        show('')
      }),
    check: () =>
      task('Checking…', async () => {
        if ((info.payments || session?.sandbox) && session?.review?.status !== 'pending') await verify()
        else {
          await refresh()
          setMessage('Account status updated.')
        }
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
