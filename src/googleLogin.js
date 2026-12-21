// Only this host has both a Vercel rewrite and a registered OAuth callback.
// Never send credentials to an arbitrary preview hostname.
const liveHost = 'code-lens-vert-alpha.vercel.app'

export function loginConfig(config, origin) {
  return config.projectId === 'codelens-90b57' && origin === 'https://' + liveHost
    ? { ...config, authDomain: liveHost }
    : config
}

export function mobileLogin({ userAgent, maxTouchPoints }) {
  return /Android|iPhone|iPad|iPod|Mobile/i.test(userAgent) ||
    (/Macintosh/.test(userAgent) && maxTouchPoints > 1)
}

export function embeddedBrowser(agent) {
  return /Instagram|FBAN|FBAV|FB_IAB|Messenger|TikTok|BytedanceWebview|Line\/|MicroMessenger|; wv\)/i.test(agent)
}

const handoff = '?signin=google'

export function browserSignInLinks(agent, origin) {
  const url = new URL('/' + handoff, origin)
  // Forward only our own sign-in route, never referral parameters or tokens.
  const target = '//' + url.host + '/' + handoff
  if (url.protocol === 'https:' && /Android/i.test(agent)) {
    const intent = 'intent:' + target +
      '#Intent;scheme=https;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;'
    return {
      primary: intent + 'end',
      chrome: intent + 'package=com.android.chrome;S.browser_fallback_url=' + encodeURIComponent(url.href) + ';end',
    }
  }
  if (url.protocol === 'https:' && /iPhone|iPad|iPod|Macintosh.*Mobile/i.test(agent)) {
    // iOS has no web API for choosing the user's default browser from a webview.
    return { primary: 'x-safari-https:' + target, chrome: 'googlechromes:' + target }
  }
  return { primary: url.href }
}

export function isSignInLink(search) {
  return new URLSearchParams(search).get('signin') === 'google'
}

export function canSaveLogin(browser) {
  try {
    const storage = browser.sessionStorage
    const key = 'cl1.loginProbe'
    storage.setItem(key, '1')
    const ok = storage.getItem(key) === '1'
    storage.removeItem(key)
    return ok
  } catch {
    return false
  }
}
