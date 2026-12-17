import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { handle } from '../server/service.js'

test('the Vercel entry point starts when CommonJS cannot require ESM', () => {
  // Vercel failed while loading jwks-rsa 4 and its ESM-only jose dependency.
  const result = spawnSync(
    process.execPath,
    ['--no-experimental-require-module', '--input-type=module', '-e', "import './api/lens.js'"],
    { encoding: 'utf8' },
  )
  assert.equal(result.status, 0, result.stderr)
})

test('the user count cannot block Firebase sign-in settings', async () => {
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
  assert.deepEqual(await count.json(), { count: 5 })
  assert.equal(reads, 1)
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
