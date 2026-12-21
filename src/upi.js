const apps = [
  ['PhonePe', 'com.phonepe.app', 'phonepe://pay'],
  ['Google Pay', 'com.google.android.apps.nbu.paisa.user', 'gpay://upi/pay'],
  ['Paytm', 'net.one97.paytm', 'paytmmp://pay'],
]

// Keep the server's exact encoded payment details in every app and in the QR.
export function upiOptions({ url, amount, note }, { userAgent, maxTouchPoints }) {
  if (typeof url !== 'string' || !url.startsWith('upi://pay?') || /[#;\s]/.test(url))
    throw new Error('Invalid payment link. Reopen checkout.')
  const params = new URL(url).searchParams
  if ([...params].length !== 5 || !params.get('pa') || params.get('pn') !== 'CodeLens' ||
      params.get('am') !== (amount / 100).toFixed(2) || params.get('cu') !== 'INR' ||
      !note || params.get('tn') !== note)
    throw new Error('Payment details changed. Reopen checkout.')

  const android = /Android/i.test(userAgent)
  const ios = /iPhone|iPad|iPod/i.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)
  const query = url.slice('upi://pay'.length)
  return apps.map(([name, pkg, scheme]) => ({
    name,
    href: android ? 'intent://pay' + query + '#Intent;scheme=upi;package=' + pkg + ';end'
      : ios ? scheme + query : null,
  }))
}
