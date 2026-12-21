// Validate the server-provided payment details before rendering or saving the QR.
export function validateQr({ url, amount, note }) {
  if (typeof url !== 'string' || !url.startsWith('upi://pay?') || /[#;\s]/.test(url))
    throw new Error('Invalid payment link. Reopen checkout.')
  const params = new URL(url).searchParams
  if ([...params].length !== 5 || !params.get('pa') || params.get('pn') !== 'CodeLens' ||
      params.get('am') !== (amount / 100).toFixed(2) || params.get('cu') !== 'INR' ||
      !note || params.get('tn') !== note)
    throw new Error('Payment details changed. Reopen checkout.')
}
