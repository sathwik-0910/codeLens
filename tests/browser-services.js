import { readFileSync } from 'node:fs'
import { languageId, languages } from '../shared/languages.js'
import { build } from 'vite'
// Test-only Firebase identity shim, injected by this test's separate Vite build.
// It is never part of the production app or its server.
export async function testBundle(outDir = 'node_modules/.cache/browser-test') {
  await build({
    logLevel: 'error',
    build: { outDir, emptyOutDir: true },
    plugins: [
      {
        name: 'test-google',
        enforce: 'pre',
        resolveId(id) {
          if (id === 'firebase/auth') return 'virtual:test-auth'
        },
        load(id) {
          if (id === 'virtual:test-auth')
            return `
      const user={uid:'buyer',email:'buyer@example.invalid',displayName:'Example',getIdToken:async()=>'fixture'}
      const auth={currentUser:localStorage.getItem('signed')?user:null}
      let changed
      export const getAuth=(app)=>{auth.app=app;return auth}
      export const getRedirectResult=async()=>null
      export const signInWithRedirect=async()=>{throw new Error('Unexpected redirect in local tests')}
      export const onAuthStateChanged=(auth,fn)=>{changed=fn;fn(auth.currentUser);return ()=>{}}
      export class GoogleAuthProvider{setCustomParameters(){}}
      export async function signInWithPopup(){localStorage.setItem('signed','1');auth.currentUser=user;changed(user);return {user}}
      export async function signOut(){localStorage.removeItem('signed');auth.currentUser=null;changed(null)}
    `
        },
      },
    ],
  })
  return outDir
}
export async function stubAccount(page, sandbox = false) {
  let paid = false
  await page.route('**/api/lens?*', (route) => {
    const req = route.request()
    const action = new URL(req.url()).searchParams.get('action')
    const now = Date.now()
    if (action !== 'public' && req.headers().authorization !== 'Bearer fixture')
      return route.fulfill({ status: 401, json: {} })
    const send = (json) => route.fulfill({ json })
    if (action === 'public')
      return send({
        config: { appId: 'fixture', projectId: 'demo-test', apiKey: 'fake' },
        payments: !sandbox,
      })
    if (action === 'session')
      return send({
        now,
        uid: 'buyer',
        admin: sandbox,
        sandbox,
        subscription: paid ? { plan: 'max', start: now, end: now + 900000 } : null,
      })
    if (action === 'debug' && (paid || sandbox))
      return send({ recorder: readFileSync('src/debug/Recorder.' + languages[languageId(req.postDataJSON().language)].recorder, 'utf8') })
    if (action === 'order' && req.postDataJSON().plan === 'max' &&
        (sandbox ? !req.postDataJSON().phone : req.postDataJSON().phone === '9999999999'))
      return send({ id: 'order_demo', amount: 4900, mode: sandbox ? 'sandbox' : 'production', sessionId: 'session_demo', plan: 'max' })
    if (action === 'verify' && req.postDataJSON().orderId === 'order_demo') {
      if (sandbox) return send({ tested: true })
      paid = true
      return send({})
    }
    return route.fulfill({ status: 403, json: {} })
  })
  await page.route('https://sdk.cashfree.com/js/v3/cashfree.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `
    window.Cashfree=({mode})=>({async checkout(opts){
      if(mode!=='${sandbox ? 'sandbox' : 'production'}'||opts.paymentSessionId!=='session_demo'||opts.redirectTarget!=='_modal')throw Error('Checkout mismatch')
      return {paymentDetails:{paymentMessage:'Success'}}
    }})`,
    }),
  )
}
