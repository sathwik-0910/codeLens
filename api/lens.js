import { languageId, languages } from '../shared/languages.js'
import { cert, getApps, initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { getAuth } from 'firebase-admin/auth'
import { readFileSync } from 'node:fs'
import { handle } from '../server/service.js'
import { manualConfig } from '../server/manual.js'
import { cashfreeConfig } from '../server/billing.js'

import { webConfig, parseServiceAccount } from '../server/firebase-config.js'

let services
function setup() {
  const env = process.env
  let config = webConfig(env)
  let app
  try {
    const account = parseServiceAccount(env.FIREBASE_SERVICE_ACCOUNT_JSON)
    config = webConfig(env, account.project_id)
    if (!config) return { config: null }
    if (config.projectId !== account.project_id) throw new Error('project-mismatch')
    app = getApps()[0] || initializeApp({ credential: cert(account), projectId: account.project_id })
  } catch (error) {
    // No credentials, parser snippets or exception messages in logs or HTTP responses.
    const known = ['missing', 'invalid-json', 'missing-fields', 'project-mismatch']
    const problem = known.includes(error.message) ? error.message : 'invalid-credential'
    console.error('Firebase Admin initialization:', problem)
    return { config, problem }
  }
  return {
    db: getFirestore(app),
    auth: getAuth(app),
    config,
    owner: env.OWNER_FIREBASE_UID?.trim(),
    upi: manualConfig(env),
    manualSelected: env.PAYMENT_PROVIDER === 'manual',
    ...cashfreeConfig(env),
    recorder: (language) => readFileSync(process.cwd() + '/src/debug/Recorder.' + (languages[languageId(language)].recorder || 'js'), 'utf8'),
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
