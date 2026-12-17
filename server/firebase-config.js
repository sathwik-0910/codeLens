// Only the public Firebase client settings are returned to the browser.
// Keep the CodeLens web app tied to its own project even if a server key is missing.
export function webConfig(env, accountProject) {
  const apiKey = env.FIREBASE_WEB_API_KEY?.trim()
  const appId = env.FIREBASE_WEB_APP_ID?.trim()
  const projectId =
    appId === '1:441937354766:web:b11396fda6b6a20b581c5f'
      ? 'codelens-90b57'
      : env.FIREBASE_PROJECT_ID?.trim() || accountProject
  if (!apiKey || !appId || !projectId) return null
  return { apiKey, appId, projectId, authDomain: projectId + '.firebaseapp.com' }
}

export function parseServiceAccount(input) {
  if (!input?.trim()) throw new Error('missing')
  let raw = input.trim().replace(/^FIREBASE_SERVICE_ACCOUNT_JSON\s*=\s*/, '')
  if (raw.startsWith("'") && raw.endsWith("'")) raw = raw.slice(1, -1)
  let account
  try {
    // Some environment editors unescape newlines in the PEM inside the JSON.
    const fixed = raw.replace(/"private_key"\s*:\s*"[^"]*"/g, (part) => part.replace(/\r?\n/g, '\\n'))
    account = JSON.parse(fixed)
    if (typeof account === 'string') account = JSON.parse(account)
  } catch {
    throw new Error('invalid-json')
  }
  if (!account?.project_id || !account.client_email || typeof account.private_key !== 'string')
    throw new Error('missing-fields')
  account.private_key = account.private_key.replace(/\\n/g, '\n')
  return account
}
