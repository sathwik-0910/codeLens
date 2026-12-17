import { readFileSync } from 'node:fs'
import { build } from 'vite'
// Test-only Firebase identity shim, injected by this test's separate Vite build.
// It is never part of the production app or its server.
export async function testBundle() {
  const outDir = 'node_modules/.cache/browser-test'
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
      export const getAuth=()=>auth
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
export async function stubAccount(page) {
  let paid = false
  await page.route('**/api/lens?*', (route) => {
    const req = route.request()
    const action = new URL(req.url()).searchParams.get('action')
    const now = Date.now()
    if (action !== 'public' && action !== 'count' && req.headers().authorization !== 'Bearer fixture')
      return route.fulfill({ status: 401, json: {} })
    const send = (json) => route.fulfill({ json })
    if (action === 'count') return send({ count: 7 })
    if (action === 'public')
      return send({
        config: { appId: 'fixture', projectId: 'demo-test', apiKey: 'fake' },
        payments: true,
      })
    if (action === 'session')
      return send({
        now,
        uid: 'buyer',
        subscription: paid ? { plan: 'max', start: now, end: now + 900000 } : null,
      })
    if (action === 'debug' && paid)
      return send({ recorder: readFileSync('src/debug/Recorder.java', 'utf8') })
    if (action === 'order' && req.postDataJSON().plan === 'max')
      return send({ id: 'order_demo', amount: 4900, key: 'test', plan: 'max' })
    if (action === 'verify' && req.postDataJSON().razorpay_payment_id === 'pay_demo') {
      paid = true
      return send({})
    }
    return route.fulfill({ status: 403, json: {} })
  })
  await page.route('https://checkout.razorpay.com/**', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `
    window.Razorpay=class {constructor(opts){this.opts=opts}open(){
      if(this.opts.amount!==4900||this.opts.order_id!=='order_demo'||this.opts.config.display.blocks.payupi.instruments[0].method!=='upi')throw Error('Checkout mismatch')
      this.opts.handler({razorpay_payment_id:'pay_demo'})
    }}`,
    }),
  )
}
