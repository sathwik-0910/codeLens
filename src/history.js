import { languageId, languages } from '../shared/languages.js'
// Code and standard input stay in the current browser profile.
export const historyLimit = 30
export function historyKey(uid) {
  return 'cl1.history.' + (uid ? 'user.' + uid : 'guest')
}

function valid(entry) {
  return (
    entry &&
    typeof entry.source === 'string' &&
    entry.source.trim() &&
    typeof entry.input === 'string' &&
    Number.isSafeInteger(entry.time) &&
    entry.time >= 0 &&
    entry.time <= 8640000000000000 &&
    (entry.mode === 'debug' || entry.mode === 'run')
  )
}
export function remember(items, entry) {
  if (!valid(entry) || entry.source.length > 50000 || entry.input.length > 50000) return items
  return [
    entry,
    ...items.filter((item) => item.source !== entry.source || item.input !== entry.input),
  ].slice(0, historyLimit)
}

export function programName(source, language) {
  const file = languages[languageId(language)].file
  if (file) return file
  const name =
    source.match(
      /\b(?:public\s+)(?:(?:abstract|final)\s+)?(?:class|interface|record|enum)\s+([\w$]+)/,
    )?.[1] || source.match(/\bclass\s+([\w$]+)/)?.[1]
  return (name || 'Main') + '.java'
}

export function searchHistory(entries, query, language) {
  const text = query.trim().toLowerCase()
  return entries.filter(
    ({ source }) =>
      !text || programName(source, language).toLowerCase().includes(text) || source.toLowerCase().includes(text),
  )
}

// If the browser refuses a write, keep this tab usable and tell the user.
const temporary = new Map()
export function loadHistory(key) {
  if (temporary.has(key)) return { entries: temporary.get(key), temporary: true }
  try {
    const stored = JSON.parse(localStorage.getItem(key) || '[]')
    if (Array.isArray(stored)) return { entries: stored.filter(valid).slice(0, historyLimit) }
  } catch {
    return { entries: [], temporary: true }
  }
  return { entries: [] }
}

export function storeHistory(key, entries) {
  try {
    if (entries.length) localStorage.setItem(key, JSON.stringify(entries))
    else localStorage.removeItem(key)
    temporary.delete(key)
    return { entries }
  } catch {
    temporary.set(key, entries)
    return { entries, temporary: true }
  }
}
export function saveExecution(key, entry) {
  const { entries } = loadHistory(key)
  storeHistory(key, remember(entries, entry))
}
