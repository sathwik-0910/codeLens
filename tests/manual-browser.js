import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { indiaDay } from '../shared/paymentDay.js'

export async function testManual(browser, url) {
  let request
  const note = 'CL123456789A'
  const buyer = await browser.newPage({ viewport: { width: 390, height: 844 }, userAgent: 'Android Mobile' })
  const owner = await browser.newPage({ viewport: { width: 1040, height: 820 } })
  const tap = (page, name) => page.getByRole('button', { name, exact: true }).click({ timeout: 5000 })
  const seen = (page, text) => page.getByText(text, { exact: true }).first().waitFor({ timeout: 5000 })
  async function checkLayout(page, name) {
    const dialog = page.locator('dialog.accountDialog')
    assert.equal(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), true)
    if (process.env.MANUAL_SHOTS) await page.screenshot({ path: process.env.MANUAL_SHOTS + '/' + name + '.png' })
  }
  for (const page of [buyer, owner]) {
    const admin = page === owner
    await page.route('**/api/lens?*', (route) => {
      const req = route.request()
      const action = new URL(req.url()).searchParams.get('action')
      const data = req.postDataJSON() || {}
      const send = (json) => route.fulfill({ json })
      if (action === 'public') return send({ config: { apiKey: 'fake', projectId: 'demo-test', appId: 'demo' } })
      if (action === 'session') return send({ uid: 'buyer', admin, manual: true, now: Date.now(),
        review: admin ? null : request, subscription: !admin && request?.status === 'approved'
          ? { plan: 'pro', start: Date.now(), end: Date.now() + 3600000 } : null })
      if (action === 'manualCheckout') {
        const amount = data.plan === 'max' ? 4900 : 900
        return send({ plan: data.plan, amount, note,
          url: 'upi://pay?pa=test%40invalid&pn=CodeLens&am=' + (amount / 100).toFixed(2) + '&cu=INR&tn=' + note })
      }
      if (action === 'submitManual') {
        assert.equal(data.note, note)
        request = { id: 'sample', status: 'pending', plan: data.plan, submittedAt: Date.now(),
          instantAccess: request?.status !== 'rejected',
          note, amount: 900, email: 'buyer@example.invalid', name: 'Example Buyer',
          utr: data.utr, lastFour: data.utr.slice(-4) }
        return send(request)
      }
      if (!admin && action === 'debug' && request?.status === 'pending' && request.instantAccess)
        return send({ recorder: readFileSync('src/debug/Recorder.java', 'utf8') })
      if (admin && action === 'members') {
        const sample = { email:'owner@example.invalid', joined:Date.now(), lastLogin:Date.now(), recent:true }
        return send({activeOnly:data.activeOnly, count:2, members:data.activeOnly ? [sample] :
          [sample, {...sample, email:'buyer@example.invalid', recent:false}]})
      }
      if (admin && action === 'reviewList') {
        if (data.day) {
          const approved = request.status === 'approved' && indiaDay(request.reviewedAt) === data.day
          return send({ day: data.day, rows: approved ? [request] : [], total: approved ? request.amount : 0 })
        }
        const pending = request.status === 'pending'
        return send({ rows: pending !== data.history ? [request] : [], count: Number(pending) })
      }
      if (admin && action === 'decideManual') {
        if (data.decision === 'approved') assert.equal(data.verified, true)
        request = { ...request, status: data.decision, reason: data.reason, reviewedAt: Date.now() }
        return send(request)
      }
      return route.fulfill({ status: 403, json: {} })
    })
    await page.goto(url)
    await tap(page, 'Continue with Google')
    await tap(page, 'My account')
    await seen(page, admin ? 'Owner access' : 'Free · Run code and preview web pages')
  }
  assert.equal(await buyer.getByText('Payment approvals').count(), 0)
  assert.equal(await buyer.getByText('View registered users').count(), 0)
  await tap(owner, 'View registered users')
  await seen(owner, 'owner@example.invalid')
  assert.equal(await owner.locator('.directory section').count(), 1)
  await owner.locator('.directoryControls button').nth(1).click()
  await seen(owner, 'buyer@example.invalid')
  await tap(owner, 'Close')
  await tap(owner, 'My account')
  await tap(buyer.locator('dialog.accountDialog'), 'View plans')
  await buyer.locator('.priceGrid button').last().click()
  await tap(buyer, 'Pay ₹49 by QR code')
  const checkQr = async (plan, amount) => {
    const qr = buyer.getByRole('img', { name: 'Scan to pay ₹' + amount })
    await qr.waitFor({timeout:5000})
    assert.equal(await buyer.locator('.manualCheckout a, .manualCheckout details').count(), 0)
    assert.doesNotMatch(await buyer.locator('dialog').innerText(), /PhonePe|Google Pay|Paytm|UPI app|unavailable/i)
    await seen(buyer, 'Scan this QR code to pay ₹' + amount)
    const pending = buyer.waitForEvent('download', {timeout:5000})
    await tap(buyer, 'Save QR')
    const download = await pending
    assert.equal(download.suggestedFilename(), 'CodeLens-' + plan + '-UPI.png')
    const bytes = []
    for await (const chunk of await download.createReadStream()) bytes.push(chunk)
    const png = Buffer.concat(bytes)
    assert.equal(png.readUInt32BE(16), 540)
    assert.equal('data:image/png;base64,' + png.toString('base64'), await qr.evaluate(el => el.toDataURL()))
    assert.equal(request, undefined)
  }
  await checkQr('max', 49)
  await tap(buyer.locator('dialog.accountDialog'), 'Plans')
  await buyer.locator('.priceGrid button').first().click()
  await tap(buyer, 'Pay ₹9 by QR code')
  const utr = buyer.getByLabel('Payment reference (UTR)')
  await utr.waitFor({ timeout: 5000 })
  await checkLayout(buyer, 'qr-first')
  await checkQr('pro', 9)
  await checkLayout(buyer, 'checkout')
  await utr.fill('012345678901')
  await tap(buyer, 'Submit UTR and unlock Pro')
  await seen(buyer, 'Pro access unlocked')
  await seen(buyer, 'Payment under review')
  await checkLayout(buyer, 'unlocked')
  await tap(buyer, 'Start debugging')
  assert.equal(await buyer.locator('.lockedViz').count(), 0)
  await tap(buyer, 'Debug')
  await buyer.locator('.step').filter({ hasText: /Step 1 \/ [1-9]/ }).waitFor({ timeout: 80000 })
  await tap(buyer, 'Next step')
  assert.match(await buyer.locator('.step').innerText(), /Step 2 \//)
  await buyer.reload()
  await tap(buyer, 'Pro')
  await seen(buyer, 'Pro access unlocked')
  assert.equal(await buyer.locator('.lockedViz').count(), 0)
  await tap(owner, 'Payment approvals')
  await seen(owner, '012345678901')
  await seen(owner, 'Full access active during review')
  await checkLayout(owner, 'approvals')
  await tap(owner, 'Reject')
  await owner.getByLabel('Rejection reason').selectOption({ label: 'Incorrect reference' })
  await tap(owner, 'Confirm rejection')
  await seen(owner, 'No payments awaiting review')
  await tap(buyer, 'Refresh payment status')
  await tap(buyer, 'Correct payment reference')
  assert.equal(await buyer.locator('.lockedViz').count(), 1)
  await utr.fill('012345678902')
  await tap(buyer, 'Submit for approval')
  await seen(buyer, 'Payment under review')
  assert.equal(await buyer.getByRole('button', { name: 'Start debugging' }).count(), 0)
  await owner.setViewportSize({ width: 320, height: 720 })
  await tap(owner, 'Refresh payments')
  await tap(owner, 'Approve')
  assert.ok(await owner.getByRole('button', { name: 'Activate Pro' }).isDisabled())
  await owner.getByRole('checkbox').check()
  await checkLayout(owner, 'approval-mobile')
  await tap(owner, 'Activate Pro')
  await seen(owner, 'No payments awaiting review')
  await tap(owner, 'History')
  await seen(owner, 'approved')
  await tap(owner, 'Daily')
  await seen(owner, '1 payment')
  assert.equal(await owner.locator('.approvalTotal strong').innerText(), '₹9')
  assert.equal(await owner.locator('.approvalEntry code').innerText(), request.utr)
  await checkLayout(owner, 'daily-mobile')
  await tap(owner, 'Previous day')
  await seen(owner, 'No approvals on this day')
  await tap(owner, 'Today')
  await seen(owner, '1 payment')
  await tap(buyer, 'Refresh payment status')
  await seen(buyer, 'Back to debugger')
  assert.equal(await buyer.locator('.lockedViz').count(), 0)
  await buyer.close()
  await owner.close()
  console.log('Manual checkout, rejection, correction, approval and history passed.')
}
