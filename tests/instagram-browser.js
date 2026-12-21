import assert from 'node:assert/strict'

export async function testInstagram(browser, outDir) {
  const origin = 'https://code-lens-vert-alpha.vercel.app'
  const target = '//code-lens-vert-alpha.vercel.app/?signin=google'
  for (const os of ['Android', 'iPhone']) {
    const page = await browser.newPage({
      userAgent: os + ' Mobile Instagram 420', hasTouch: true, isMobile: true,
      viewport: { width: 360, height: 720 },
    })
    try {
      // Serve the local bundle on a simulated HTTPS origin. No real login or OS launch.
      await page.route('**/*', route => {
        const url = new URL(route.request().url())
        if (url.origin !== origin) return route.abort()
        if (url.pathname === '/api/lens') return route.fulfill({ json: { config: null } })
        if (url.pathname === '/') return route.fulfill({ path: outDir + '/index.html' })
        if (/^\/(assets\/[\w.-]+|codenloop\.jpg|symbol\.svg)$/.test(url.pathname))
          return route.fulfill({ path: outDir + url.pathname })
        return route.abort()
      })
      await page.addInitScript(() => {
        window.requests = []
        window.open = (uri, frame) => {
          window.requests.push({ uri, frame, tapped: navigator.userActivation.isActive })
          if (/iPhone/.test(navigator.userAgent)) throw new Error('Blocked by app')
          return null
        }
      })
      await page.goto(origin + '/?utm_source=instagram')
      const signIn = page.getByRole('button', { name: 'Continue with Google' })
      const chrome = page.getByRole('button', { name: 'Open in Chrome' })
      await signIn.tap()
      await chrome.tap()
      const [first, second] = await page.evaluate(() => window.requests)
      assert.ok(first.tapped && second.tapped)
      assert.equal(first.frame, '_blank')
      assert.equal(second.frame, '_self')
      if (os === 'iPhone') {
        assert.equal(first.uri, 'x-safari-https:' + target)
        assert.equal(second.uri, 'googlechromes:' + target)
      } else {
        assert.ok(first.uri.startsWith('intent:' + target + '#Intent;scheme=https;'))
        assert.ok(!first.uri.includes('package='))
        assert.ok(second.uri.includes(';package=com.android.chrome;'))
      }
      // If Instagram kept the handoff inside its webview, never auto-launch in a loop.
      await page.goto(origin + '/?signin=google')
      await chrome.waitFor()
      assert.ok(await signIn.isEnabled())
      assert.deepEqual(await page.evaluate(() => window.requests), [])
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    } finally {
      await page.close()
    }
  }
}
