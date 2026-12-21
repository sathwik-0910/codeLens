import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { handle } from '../server/service.js'
import { browserSignInLinks, canSaveLogin, embeddedBrowser, isSignInLink, loginConfig, mobileLogin } from '../src/googleLogin.js'

test('In-app sign-in hands only the login path to the device browser', () => {
  const origin = 'https://code-lens-vert-alpha.vercel.app'
  const url = origin + '/?ref=ad#tracking'
  const target = '//code-lens-vert-alpha.vercel.app/?signin=google'
  for (const agent of ['iPhone Instagram', 'iPad Instagram', 'Macintosh Mobile/23 Instagram']) {
    assert.deepEqual(browserSignInLinks(agent, url), {
      primary: 'x-safari-https:' + target, chrome: 'googlechromes:' + target,
    })
  }
  const android = browserSignInLinks('Android Instagram', url)
  const intent = 'intent:' + target + '#Intent;scheme=https;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;'
  assert.equal(android.primary, intent + 'end')
  assert.equal(android.chrome, intent + 'package=com.android.chrome;S.browser_fallback_url=' +
    encodeURIComponent('https:' + target) + ';end')
  assert.deepEqual(browserSignInLinks('Instagram Desktop', url), { primary: 'https:' + target })
  assert.deepEqual(browserSignInLinks('iPhone Instagram', 'http://localhost:5173'), {
    primary: 'http://localhost:5173/?signin=google',
  })
  assert.equal(isSignInLink('?signin=google'), true)
  assert.equal(isSignInLink('?other=value'), false)
})

test('only the approved CodeLens origin uses its own Firebase auth helper', () => {
  const config = { projectId: 'codelens-90b57', authDomain: 'codelens-90b57.firebaseapp.com' }
  const origin = 'https://code-lens-vert-alpha.vercel.app'
  assert.equal(loginConfig(config, origin).authDomain, new URL(origin).host)
  for (const other of [origin + '.example.org', 'https://preview.vercel.app', 'http://localhost:3000'])
    assert.equal(loginConfig(config, other), config)
  assert.equal(loginConfig({ ...config, projectId: 'other' }, origin).authDomain, config.authDomain)
})

test('mobile Google login stays in one tab and recognizes social webviews', () => {
  for (const userAgent of ['iPhone CriOS/132 Mobile', 'iPad Safari', 'Android Chrome Mobile'])
    assert.equal(mobileLogin({ userAgent }), true)
  assert.equal(mobileLogin({ userAgent: 'Macintosh', maxTouchPoints: 5 }), true)
  assert.equal(mobileLogin({ userAgent: 'Macintosh', maxTouchPoints: 0 }), false)
  assert.equal(embeddedBrowser('iPhone CriOS/132.0 Mobile Safari/604.1'), false)
  for (const agent of ['iPhone Instagram 350', 'iPhone [FBAN/FBIOS]', 'Android; wv)'])
    assert.equal(embeddedBrowser(agent), true)
})

test('failed storage access stops sign-in before leaving CodeLens', () => {
  assert.equal(canSaveLogin({ get sessionStorage() { throw new Error('disabled') } }), false)
  const items = new Map()
  const sessionStorage = { setItem: items.set.bind(items), getItem: items.get.bind(items), removeItem: items.delete.bind(items) }
  assert.equal(canSaveLogin({ sessionStorage }), true)
  assert.equal(items.size, 0)
  assert.equal(canSaveLogin({ sessionStorage: { ...sessionStorage, setItem() {} } }), false)
})

test('the Vercel entry point starts when CommonJS cannot require ESM', () => {
  // Vercel failed while loading jwks-rsa 4 and its ESM-only jose dependency.
  const result = spawnSync(
    process.execPath,
    ['--no-experimental-require-module', '--input-type=module', '-e', "import './api/lens.js'"],
    { encoding: 'utf8' },
  )
  assert.equal(result.status, 0, result.stderr)
})

test('public settings and the former count endpoint never expose user totals', async () => {
  let reads = 0
  const config = { projectId: 'demo-codelens' }
  const services = {
    config,
    db: {
      doc() {
        reads++
        return { get: async () => ({ data: () => ({ count: 5 }) }) }
      },
    },
  }
  const request = (action) =>
    handle(new Request('https://example.org/api/lens?action=' + action), services)
  const settings = await request('public')
  assert.deepEqual(await settings.json(), { config, payments: false })
  assert.equal(reads, 0)
  const count = await request('count')
  assert.equal(count.status, 405)
  assert.equal(reads, 0)
})

test('web login configuration survives missing admin credentials, without granting paid access', async () => {
  const { webConfig, parseServiceAccount } = await import('../server/firebase-config.js')
  const config = webConfig({
    FIREBASE_WEB_API_KEY: 'test',
    FIREBASE_WEB_APP_ID: '1:441937354766:web:b11396fda6b6a20b581c5f',
  })
  assert.equal(config.projectId, 'codelens-90b57')
  const broken = { config, problem: 'invalid-json' }
  const settings = await handle(new Request('https://example.org/api/lens?action=public'), broken)
  assert.deepEqual(await settings.json(), { config, payments: false })
  const denied = await handle(
    new Request('https://example.org/api/lens?action=debug', { method: 'POST' }),
    broken,
  )
  assert.equal(denied.status, 503)
  const sample = { project_id: 'demo', client_email: 'test@example.com', private_key: 'a\nb' }
  for (const raw of [
    JSON.stringify(sample),
    JSON.stringify(JSON.stringify(sample)),
    JSON.stringify(sample).replace('\\n', '\n'),
  ]) {
    assert.deepEqual(parseServiceAccount(raw), sample)
  }
  assert.throws(() => parseServiceAccount('some non-json text'), /invalid-json/)
})
