import { languageId, languages } from '../shared/languages.js'
export const REPORT_EMAIL = 'mailforsathwik@gmail.com'
const urlLimit = 1800

// Some mail clients silently ignore long links. Limit the encoded URI, preserving
// whole Unicode characters, and always keep the complete body available to copy.
function fitBody(body, limit) {
  const suffix = encodeURIComponent('\r\n[Shortened in email]')
  let encoded = ''
  let previewEnd = 0
  for (const char of body) {
    encoded += encodeURIComponent(char)
    if (encoded.length + suffix.length <= limit) previewEnd = encoded.length
    if (encoded.length > limit) {
      return { encoded: encoded.slice(0, previewEnd) + suffix, shortened: true }
    }
  }
  return { encoded, shortened: false }
}

export function reportLinks(details, snapshot, page) {
  const language = languages[languageId(snapshot?.language)].name
  const subject = 'CodeLens ' + language + ' Bug Report'
  const lines = [
    'Bug description',
    details.trim() || '(Please describe what happened)',
    '',
    'Page: ' + page,
  ]
  if (snapshot) {
    lines.push('Step: ' + snapshot.step + ' / ' + snapshot.count)
    for (const [title, value] of [
      ['Error', snapshot.error],
      ['Output', snapshot.output],
      [language + ' code', snapshot.source],
      ['Input', snapshot.input],
    ]) {
      if (value) lines.push('', title + ':', value)
    }
  }
  const body = lines.join('\n').replace(/\r?\n/g, '\r\n').toWellFormed()
  const topic = encodeURIComponent(subject)
  const mailto = 'mailto:' + REPORT_EMAIL + '?subject=' + topic + '&body='
  const gmail =
    'https://mail.google.com/mail/?view=cm&fs=1&to=' + REPORT_EMAIL + '&su=' + topic + '&body='
  const outlook =
    'https://outlook.live.com/mail/0/deeplink/compose?to=' +
    REPORT_EMAIL +
    '&subject=' +
    topic +
    '&body='
  const { encoded, shortened } = fitBody(
    body,
    urlLimit - Math.max(mailto.length, gmail.length, outlook.length),
  )
  return {
    body,
    shortened,
    mailto: mailto + encoded,
    gmail: gmail + encoded,
    outlook: outlook + encoded,
  }
}
