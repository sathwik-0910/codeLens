import { cert, getApps, initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { getAuth } from 'firebase-admin/auth'
import { readFileSync } from 'node:fs'
import { handle } from '../server/service.js'
import { gateway } from '../server/billing.js'

let services
function setup() {
  const env = process.env
  if (!env.FIREBASE_SERVICE_ACCOUNT_JSON || !env.FIREBASE_WEB_API_KEY || !env.FIREBASE_WEB_APP_ID)
    return { config: null }
  const account = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON)
  const app = getApps()[0] || initializeApp({ credential: cert(account), projectId: account.project_id })
  const config = {
    apiKey: env.FIREBASE_WEB_API_KEY,
    appId: env.FIREBASE_WEB_APP_ID,
    projectId: account.project_id,
    authDomain: account.project_id + '.firebaseapp.com',
  }
  // Keep live checkout on production and test checkout in a separate environment.
  const expected = env.VERCEL_ENV === 'production' ? 'rzp_live_' : 'rzp_test_'
  const key = env.RAZORPAY_KEY_ID?.startsWith(expected) ? env.RAZORPAY_KEY_ID : null
  const secret = env.RAZORPAY_KEY_SECRET
  return {
    db: getFirestore(app),
    auth: getAuth(app),
    config,
    owner: env.OWNER_FIREBASE_UID,
    key,
    secret,
    webhookSecret: env.RAZORPAY_WEBHOOK_SECRET,
    request: gateway(key, secret),
    recorder: () => readFileSync(process.cwd() + '/src/debug/Recorder.java', 'utf8'),
  }
}
export default {
  async fetch(req) {
    try {
      services ??= setup()
      return await handle(req, services)
    } catch {
      return Response.json(
        { error: 'Account service configuration error.' },
        { status: 503, headers: { 'cache-control': 'no-store' } },
      )
    }
  },
}
