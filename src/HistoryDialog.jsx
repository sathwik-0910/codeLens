import { useState, useRef, useEffect } from 'react'
import { History, Search, X, Trash2, FileCode2, ArrowLeft, RotateCcw } from 'lucide-react'
import { historyLimit, loadHistory, storeHistory, searchHistory, programName } from './history'
import './history.css'

const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
function excerpt(source, query) {
  const value = query.trim()
  const start = source.toLowerCase().indexOf(value.toLowerCase())
  if (!value || start < 0)
    return (
      source
        .split('\n')
        .map((s) => s.trim())
        .find((s) => s && !s.startsWith('import ')) || source
    )
  const before = source
    .slice(Math.max(0, start - 22), start)
    .split('\n')
    .at(-1)
  return (
    <>
      {before}
      <mark>{source.slice(start, start + value.length)}</mark>
      {source.slice(start + value.length).split('\n')[0]}
    </>
  )
}
export default function HistoryDialog({ language, storageKey, signedIn, onClose, onRestore }) {
  const dialog = useRef(null)
  const search = useRef(null)
  const [history, setHistory] = useState(() => loadHistory(storageKey))
  const [query, setQuery] = useState('')
  const [selected, select] = useState(null)
  const [clearing, setClearing] = useState(false)
  const results = searchHistory(history.entries, query, language)
  useEffect(() => {
    dialog.current.showModal()
    search.current.focus()
    const refresh = (e) => {
      if (e.key === storageKey || e.key === null) {
        setHistory(loadHistory(storageKey))
        select(null)
        setClearing(false)
      }
    }
    window.addEventListener('storage', refresh)
    return () => window.removeEventListener('storage', refresh)
  }, [storageKey])
  function remove() {
    const next = selected ? history.entries.filter((item) => item !== selected) : []
    setHistory(storeHistory(storageKey, next))
    select(null)
    setClearing(false)
    if (!next.length) setQuery('')
  }
  return (
    <dialog ref={dialog} className="historyDialog" aria-labelledby="history-title" onClose={onClose}>
      <article>
        <header>
          <History size={19} />
          <h2 id="history-title">Code history</h2>
          <span className="spacer" />
          <button className="tool" aria-label="Close history" onClick={() => dialog.current.close()}>
            <X />
          </button>
        </header>
        <p className="historyInfo">
          {signedIn ? 'Your account' : 'Guest'} · Last {historyLimit} versions in this browser
        </p>
        {history.temporary && (
          <p role="alert">Browser storage is unavailable. Changes may only last in this tab.</p>
        )}
        {selected ? (
          <>
            <div className="historyVersion">
              <button
                className="tool"
                aria-label="Back to history"
                onClick={() => {
                  select(null)
                  setClearing(false)
                }}
              >
                <ArrowLeft />
              </button>
              <strong>{programName(selected.source, language)}</strong>
              <time>{date.format(selected.time)}</time>
            </div>
            <div className="historyPreview">
              <pre>{selected.source}</pre>
              {selected.input && (
                <>
                  <strong>Standard input</strong>
                  <pre>{selected.input}</pre>
                </>
              )}
            </div>
          </>
        ) : (
          <>
            <label className="historySearch">
              <Search size={17} />
              <input
                ref={search}
                value={query}
                type="search"
                placeholder="Search by class name or code"
                aria-label="Search code history"
                onChange={(e) => {
                  setQuery(e.target.value)
                  setClearing(false)
                }}
              />
            </label>
            <div className="historyList">
              {results.map((entry) => (
                <button
                  className="historyEntry"
                  key={entry.time}
                  onClick={() => {
                    select(entry)
                    setClearing(false)
                  }}
                >
                  <FileCode2 size={18} />
                  <span>
                    <strong>{programName(entry.source, language)}</strong>
                    <small className={entry.failed ? 'issue' : ''}>
                      {entry.mode === 'debug' ? 'Debug' : 'Run'}
                      {entry.failed ? ' · Error' : ''}
                    </small>
                    <time>{date.format(entry.time)}</time>
                  </span>
                  <code>{excerpt(entry.source, query)}</code>
                </button>
              ))}
              {!results.length && (
                <div className="historyBlank">
                  {history.entries.length
                    ? 'No matching programs. Try a different search.'
                    : 'Run or debug a program to save it here.'}
                </div>
              )}
            </div>
          </>
        )}
        <div className="historyActions">
          {clearing ? (
            <>
              <span>{selected ? 'Delete this version?' : 'Clear all versions in this history?'}</span>
              <button onClick={() => setClearing(false)}>Cancel</button>
              <button className="issue" onClick={remove}>
                Delete
              </button>
            </>
          ) : (
            <>
              <span>
                {selected
                  ? 'Restoring replaces the editor and input.'
                  : results.length + ' of ' + history.entries.length + ' versions'}
              </span>
              {history.entries.length > 0 && (
                <button onClick={() => setClearing(true)}>
                  <Trash2 size={14} />
                  {selected ? 'Remove' : 'Clear history'}
                </button>
              )}
              {selected && (
                <button
                  className="restoreCode"
                  onClick={() => {
                    onRestore({ source: selected.source, input: selected.input })
                    dialog.current.close()
                  }}
                >
                  <RotateCcw size={14} />
                  Restore code
                </button>
              )}
            </>
          )}
        </div>
      </article>
    </dialog>
  )
}
