import { useState, useEffect, useRef } from 'react'
import { initializeApp } from 'firebase/app'
import {
  getAuth, getRedirectResult, onAuthStateChanged, GoogleAuthProvider,
  signInWithPopup, signInWithRedirect, signOut,
} from 'firebase/auth'
import { canSaveLogin, embeddedBrowser, isSignInLink, loginConfig, mobileLogin } from './googleLogin'
import { plans, provisionalPlan } from '../shared/plans.js'

let auth
const storageHelp = 'This browser could not save your sign-in. Open CodeLens directly in a regular Safari or Chrome tab and try again.'
async function call(action, data = {}, user = auth?.currentUser) {
  const headers = {}
  const isPublic = action === 'public'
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
  const [ready, setReady] = useState(false)
  const [user, setUser] = useState(null)
  const [session, setSession] = useState(null)
  const [busy, setBusy] = useState('')
  const [message, setMessage] = useState('')
  const [page, setPage] = useState('')
  const [members, setMembers] = useState(null)
  const generation = useRef(0)
  const [choice, setChoice] = useState('pro')
  const provisional = !session?.subscription && !session?.admin ? provisionalPlan(session?.review) : null
  const active = !!(session?.subscription || session?.admin || provisional)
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
        if (!data.config) {
          setInfo({ ...data, config: null })
          setReady(true)
          return
        }
        const config = loginConfig(data.config, location.origin)
        auth ??= getAuth(initializeApp(config))
        if (config.authDomain === location.host && canSaveLogin(window)) {
          // The auth listener restores the signed-in user. Consume redirect errors
          // separately so a cancelled return never prevents guest access.
          getRedirectResult(auth).catch((error) => {
            if (!done && !auth.currentUser) {
              setMessage(error.code === 'auth/web-storage-unsupported' ? storageHelp :
                'Google sign-in was interrupted. Start again here and stay in this tab.')
              setPage('profile')
            }
          })
        }
        off = onAuthStateChanged(auth, (current) => {
          if (done) return
          generation.current++
          setUser(current)
          setReady(true)
          setMembers(null)
          setSession(null)
          if (current)
            refresh(current).catch(() => setMessage('Cannot verify your account. Try refreshing.'))
          else setPage((old) => (old === 'members' ? '' : old))
        })
      })
      .catch(() => {
        if (!done) {
          setInfo({ config: null, failed: true })
          setReady(true)
        }
      })
    return () => {
      done = true
      off?.()
    }
  }, [])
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
  useEffect(() => {
    if (!ready || embeddedBrowser(navigator.userAgent) || !isSignInLink(location.search)) return
    // Consume the handoff before Firebase redirects, including on a cancelled sign-in.
    const url = new URL(location.href)
    url.searchParams.delete('signin')
    window.history.replaceState(window.history.state, '', url)
    if (!user && !busy && !message && auth?.app.options.authDomain === location.host && mobileLogin(navigator)) {
      login()
    }
  }, [ready, user])

  function login() {
    return task('Signing in…', async () => {
      if (!canSaveLogin(window)) throw new Error(storageHelp)
      const provider = new GoogleAuthProvider()
      provider.setCustomParameters({ prompt: 'select_account' })
      const sameSite = auth.app.options.authDomain === location.host
      if (sameSite && mobileLogin(navigator)) return signInWithRedirect(auth, provider)
      try {
        await signInWithPopup(auth, provider)
      } catch (error) {
        if (sameSite && error.code === 'auth/popup-blocked') return signInWithRedirect(auth, provider)
        if (error.code === 'auth/web-storage-unsupported') throw new Error(storageHelp)
        if (error.code === 'auth/popup-closed-by-user') throw new Error('The Google window closed. You can sign in again.')
        throw error
      }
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
  function list(cursor, activeOnly = cursor ? members?.activeOnly : true) {
    return task('Loading users…', async () => {
      const data = await call('members', { cursor, activeOnly })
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
    ready,
    user,
    session,
    active,
    provisional,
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
    recorder: async (language) => {
      try {
        return (await call('debug', { language })).recorder
      } catch (e) {
        if (auth.currentUser?.uid !== user?.uid) throw e
        await refresh(user).catch(() => setSession(null))
        show('plans')
        setMessage(e.message)
        throw e
      }
    },
  }
}
