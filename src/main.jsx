import React, { useEffect, useRef, useState, useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Bug,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  CircleHelp,
  Coffee,
  Copy,
  Download,
  Flag,
  Layers,
  ListTree,
  Mail,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Square,
  Terminal,
  X,
  Check,
  LoaderCircle,
  Code2,
  Box,
  Minus,
  Plus,
} from 'lucide-react'
import '@fontsource-variable/inter'
import '@fontsource-variable/jetbrains-mono'
import './style.css'
import Editor from './Editor'
import Diagram from './Diagram'
import { changed, diagramKind, explain, names, obj, pick, summary } from './debug/model'
import { timeline, inputHint, inputError } from './debug/timeline'
import Loops from './Loops'
import { run, stop } from './debug/runner'
import { array as starter } from './samples.json'

function read(key, defaultValue) {
  try {
    return JSON.parse(localStorage.getItem('sw1.' + key)) ?? defaultValue
  } catch {
    return defaultValue
  }
}
function save(key, value) {
  try {
    localStorage.setItem('sw1.' + key, JSON.stringify(value))
  } catch {
    /* Storage may be disabled. */
  }
}
function Tool({ title, children, className = '', ...props }) {
  return (
    <button className={'tool ' + className} title={title} aria-label={title} {...props}>
      {children}
    </button>
  )
}
function Select({ label, children, icon, value, onChange, disabled, className = '' }) {
  return (
    <label className={'select ' + className}>
      {icon}
      <span>
        {
          React.Children.toArray(children).find((c) => String(c?.props?.value) === String(value))?.props
            .children
        }
      </span>
      <ChevronDown size={14} />
      <select
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      >
        {children}
      </select>
    </label>
  )
}
function Help({ close }) {
  const el = useRef()
  useEffect(() => {
    el.current.showModal()
  }, [])
  return (
    <dialog
      ref={el}
      onClose={close}
      onClick={(e) => {
        if (e.target === el.current) el.current.close()
      }}
    >
      <article>
        <header>
          <h2>Using Stepwise</h2>
          <Tool title="Close" onClick={() => el.current.close()}>
            <X />
          </Tool>
        </header>
        <p>
          Write Java statements directly, or use one file with a{' '}
          <code>public static void main(String[] args)</code> method. Enter values for{' '}
          <code>System.in</code> below the editor. Use spaces or new lines between numbers.
        </p>
        <p>
          <b>Debug</b> pauses at <b>Step 1</b> so you can inspect every line and variable box one step at
          a time. <b>Run</b> plays through the steps starting from <b>Step 1</b> (click{' '}
          <b>Last step</b> to jump straight to the end). Move the slider or click a line number to
          revisit a statement. Conditions show whether they passed or failed, and return statements pause
          before returning.
        </p>
        <p>
          All active variables in your current scope appear together as separate boxes so you can see
          every value created or updated on each step. Click any box or table row to inspect a data
          structure. Each numbered button jumps to a loop iteration.
        </p>
        <div className="shortcut">
          <span>Run</span>
          <kbd>Ctrl / ⌘ + Enter</kbd>
        </div>
        <div className="shortcut">
          <span>Debug</span>
          <kbd>Ctrl / ⌘ + Shift + Enter</kbd>
        </div>
        <div className="shortcut">
          <span>Previous / next outside the editor</span>
          <kbd>← / →</kbd>
        </div>
        <p className="muted">
          Code and input stay in this browser. Drafts are saved locally when storage is available. Java
          runs via javac and TeaVM with a subset of the JDK. Use a recent browser with WasmGC. Traces
          hold up to 800 steps. Runs stop after 20 seconds.
        </p>
        <a href="/java/THIRD-PARTY-NOTICES.md" target="_blank" rel="noreferrer">
          Runtime notices ↗
        </a>
      </article>
    </dialog>
  )
}

const REPORT_EMAIL = 'mailforsathwik@gmail.com'

function ReportDialog({ close, snapshot }) {
  const el = useRef()
  const [details, setDetails] = useState('')
  const [includeContext, setIncludeContext] = useState(true)
  const [copied, setCopied] = useState(false)
  const pressedOutside = useRef(false)

  useEffect(() => {
    el.current.showModal()
  }, [])

  const isOutside = (e) => {
    const r = el.current.getBoundingClientRect()
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
  }

  const buildReportBody = (limit = 3500) => {
    const lines = [
      'Bug description:',
      details.trim() || '(Please describe what happened)',
      '',
      `Page: ${window.location.href}`,
    ]
    if (includeContext && snapshot) {
      lines.push(`Step: ${snapshot.count ? `${snapshot.step} / ${snapshot.count}` : '0 / 0'}`)
      if (snapshot.error) lines.push('', 'Error:', snapshot.error.slice(0, 600))
      if (snapshot.output) lines.push('', 'Output:', snapshot.output.slice(0, 500))
      if (snapshot.source) lines.push('', 'Java Code:', snapshot.source.slice(0, 1500))
      if (snapshot.input) lines.push('', 'Input:', snapshot.input.slice(0, 300))
    }
    return lines.join('\n').slice(0, limit)
  }

  const subject = 'Stepwise Java Bug Report'
  const mailtoHref =
    'mailto:' +
    REPORT_EMAIL +
    '?subject=' +
    encodeURIComponent(subject) +
    '&body=' +
    encodeURIComponent(buildReportBody(1500))

  const copyReport = async () => {
    const text = `To: ${REPORT_EMAIL}\nSubject: ${subject}\n\n${buildReportBody(5000)}`
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      /* Clipboard may be unavailable. */
    }
  }

  return (
    <dialog
      ref={el}
      className="reportDialog"
      aria-labelledby="report-title"
      closedby="any"
      onClose={close}
      onPointerDown={(e) => {
        pressedOutside.current = isOutside(e)
      }}
      onPointerUp={(e) => {
        if (pressedOutside.current && isOutside(e)) el.current.close()
        pressedOutside.current = false
      }}
    >
      <article>
        <header>
          <h2 id="report-title">Report a bug</h2>
          <Tool title="Close" onClick={() => el.current.close()}>
            <X />
          </Tool>
        </header>
        <p className="muted">
          Send bug details to <a href={'mailto:' + REPORT_EMAIL}>{REPORT_EMAIL}</a>.
        </p>
        <label className="reportLabel" htmlFor="bug-details">
          What went wrong?
        </label>
        <textarea
          id="bug-details"
          className="reportInput"
          rows={4}
          autoFocus
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          placeholder="Describe what you expected vs. what happened..."
        />
        <label className="reportCheck">
          <input
            type="checkbox"
            checked={includeContext}
            onChange={(e) => setIncludeContext(e.target.checked)}
          />
          <span>Include current Java code, step, and output</span>
        </label>
        <div className="reportActions">
          <button type="button" onClick={copyReport}>
            {copied ? <Check size={15} /> : <Copy size={15} />}
            {copied ? 'Copied report' : 'Copy report'}
          </button>
          <a className="btnLink" href={mailtoHref} onClick={() => setTimeout(() => el.current?.close(), 250)}>
            <Mail size={15} />
            Email {REPORT_EMAIL}
          </a>
        </div>
      </article>
    </dialog>
  )
}

function Workspace({ fontSize, resize, help, report, snapshotRef }) {
  const [draft, setDraft] = useState(() =>
    read('program', read(read('example', 'stack'), { source: starter.source, input: starter.input })),
  )
  const { source, input } = draft
  const baseline = starter
  const original = baseline?.source === source && baseline?.input === input
  const [trace, setTrace] = useState(original ? baseline : null)
  const [index, setIndex] = useState(0)
  const [busy, setBusy] = useState('')
  const [playing, setPlaying] = useState(false)
  const [rate, setRate] = useState(1)
  const [selected, setSelected] = useState('')
  const [panel, setPanel] = useState('vars')
  const [expanded, setExpanded] = useState('')
  const [revision, setRevision] = useState(0)
  const [copied, setCopied] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const outputEl = useRef()
  const inputEl = useRef()
  const hint = useMemo(() => inputHint(source), [source])
  const visits = useMemo(() => timeline(trace?.frames ?? []), [trace])
  const follow = useMemo(() => {
    const order = []
    trace?.frames?.forEach((f, i) => order.push(pick(f, null, trace.frames[i - 1], order[i - 1]?.name)))
    return order
  }, [trace])
  const frames = trace?.frames ?? []
  const count = frames.length,
    last = count - 1
  const frame = frames[index],
    prior = frames[index - 1]
  const variable = frame?.vars.find((v) => v.name === selected) || follow[index]
  const mode = variable ? diagramKind(frame, variable) : null
  const type = obj(frame, variable?.value)
  const output = trace?.output ?? ''
  const from = prior?.outputLength ?? 0,
    to = frame?.outputLength ?? 0
  const error = inputError(trace?.error, hint, input)
  const problemLine = Number(error?.match(/\.java:(\d+)/)?.[1])
  const file =
    (source.match(/\bpublic\s+(?:(?:final|abstract)\s+)?class\s+(\w+)/)?.[1] || 'Main') + '.java'
  const note = explain(source, frame, prior, trace?.output)
  function update(values) {
    const next = { ...draft, ...values }
    setDraft(next)
    setPlaying(false)
    setTrace(null)
    setIndex(0)
    setConfirming(false)
    save('program', next)
  }
  function restore() {
    update({ source: starter.source, input: starter.input })
    setRevision((x) => x + 1)
    setTrace(baseline)
    setIndex(0)
    setSelected('')
    setPanel('vars')
  }
  function jump(i) {
    if (!count || busy) return
    setPlaying(false)
    setIndex(Math.max(0, Math.min(i, last)))
  }
  function goToLine(n) {
    const matches = frames.map((f, i) => (f.line === n ? i : -1)).filter((i) => i !== -1)
    if (matches.length) jump(matches.find((i) => i > index) ?? matches[0])
  }
  async function execute(mode) {
    if (busy) return
    setPlaying(false)
    setConfirming(false)
    setExpanded('')
    setSelected('')
    if (mode === 'debug' && count && !error) {
      setIndex(0)
      return
    }
    setBusy('Starting')
    setTrace(null)
    setIndex(0)
    try {
      const result = await run(source, input, setBusy, mode)
      setIndex(0)
      setTrace(result)
      if (mode === 'run' && result.frames.length > 1 && !result.error) setPlaying(true)
      if (inputError(result.error, hint, input) !== result.error) inputEl.current?.focus()
    } catch (e) {
      setTrace({ frames: [], output: '', error: e.message || 'Could not run Java in this browser.' })
    } finally {
      setBusy('')
    }
  }

  useEffect(() => {
    if (!playing) return
    if (index >= last) {
      setPlaying(false)
      return
    }
    const timer = setTimeout(() => setIndex((i) => i + 1), 1000 / rate)
    return () => clearTimeout(timer)
  }, [playing, index, last, rate])
  useEffect(() => {
    setSelected('')
    const box = outputEl.current
    if (!box) return
    const mark = box.querySelector('mark')
    box.scrollTop = error
      ? box.scrollHeight
      : mark
        ? Math.max(0, mark.offsetTop - box.clientHeight / 2)
        : 0
  }, [index, output, error])
  useEffect(() => {
    function key(e) {
      if (document.querySelector('dialog[open]')) return
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        e.stopPropagation()
        execute(e.shiftKey ? 'debug' : 'run')
        return
      }
      if (e.key === 'Escape') {
        setExpanded('')
        setPlaying(false)
        setConfirming(false)
      }
      if (e.target.isContentEditable || e.target.closest('input,select,textarea')) return
      if (e.key === 'ArrowLeft') jump(index - 1)
      if (e.key === 'ArrowRight') jump(index + 1)
    }
    document.addEventListener('keydown', key, true)
    return () => document.removeEventListener('keydown', key, true)
  })
  const download = () => {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([source], { type: 'text/plain' }))
    link.download = file
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(output + (error || ''))
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } catch {
      const range = document.createRange()
      range.selectNodeContents(outputEl.current)
      window.getSelection().removeAllRanges()
      window.getSelection().addRange(range)
    }
  }
  function focus(name) {
    setSelected(name)
  }
  const reset = expanded === 'visual'
  const active = trace?.frames?.length > 0 && !busy
  snapshotRef.current = {
    source,
    input,
    output,
    error,
    step: count ? index + 1 : 0,
    count,
  }
  return (
    <main>
      <header className="topbar">
        <div className="brand">
          <img src="/symbol.svg" alt="" />
          Stepwise
        </div>
        <span className="divide" />
        <span className="language">Java</span>
        <div className="spacer" />
        <button
          type="button"
          className="reportBtn"
          title={'Report a bug to ' + REPORT_EMAIL}
          onClick={() => {
            setPlaying(false)
            report()
          }}
        >
          <Flag size={14} />
          <span>Report</span>
        </button>
        <Tool
          title="Help & shortcuts"
          onClick={() => {
            setPlaying(false)
            help()
          }}
        >
          <CircleHelp />
        </Tool>
        <span className="divide hideSmall" />
        {busy ? (
          <button className="stop" onClick={stop}>
            <Square fill="currentColor" size={13} /> Stop
          </button>
        ) : (
          <>
            <button
              className="debug primary"
              title="Start at Step 1 (Ctrl+Shift+Enter)"
              onClick={() => execute('debug')}
            >
              <Bug />
              Debug
            </button>
            <button className="run" title="Play from Step 1 (Ctrl+Enter)" onClick={() => execute('run')}>
              <Play fill="currentColor" size={14} />
              Run
            </button>
          </>
        )}
      </header>
      <div className={'layout ' + (reset ? 'onlyVisual' : '')}>
        <section className="leftPanel">
          <div className="bar file">
            <Coffee className="coffee" size={17} />
            <strong>{file}</strong>
            <div className="spacer" />
            {confirming ? (
              <>
                <span className="caption">Discard changes?</span>
                <button className="mini" onClick={restore}>
                  Reset
                </button>
                <Tool title="Keep changes" onClick={() => setConfirming(false)}>
                  <X />
                </Tool>
              </>
            ) : (
              <>
                <Tool title="Decrease font size" onClick={() => resize(-1)} disabled={fontSize <= 11}>
                  <Minus />
                </Tool>
                <span className="caption">{fontSize}px</span>
                <Tool title="Increase font size" onClick={() => resize(1)} disabled={fontSize >= 24}>
                  <Plus />
                </Tool>
                <span className="divide" />
                <Tool
                  title="Restore starter program"
                  disabled={original || !!busy}
                  onClick={() => setConfirming(true)}
                >
                  <RotateCcw />
                </Tool>
                <Tool title="Download Java file" onClick={download}>
                  <Download />
                </Tool>
              </>
            )}
          </div>
          <Editor
            key={revision}
            source={source}
            line={frame?.line || problemLine}
            busy={!!busy}
            onChange={(source) => update({ source })}
            onJump={goToLine}
            fontSize={fontSize}
          />
          <div className={'consoleGrid' + (hint ? ' withInput' : '')}>
            <div className="bar consoleBar">
              <Terminal />
              <strong>Output</strong>
              <div className="spacer" />
              {trace && !error && (
                <span className="status">
                  <i className="dot" />
                  Complete
                </span>
              )}
              <Tool title="Copy output" onClick={copy} disabled={!output && !error}>
                {copied ? <Check /> : <Copy />}
              </Tool>
            </div>
            {hint && (
              <>
                <label htmlFor="stdin" className="bar inputLabel">
                  <strong>Input</strong>
                  <small>{hint.label}</small>
                </label>
                <textarea
                  id="stdin"
                  ref={inputEl}
                  value={input}
                  aria-label="Standard input"
                  placeholder={
                    hint.count && hint.count <= 12
                      ? 'e.g. ' + Array.from({ length: hint.count }, (_, i) => i + 1).join(' ')
                      : 'Enter values here'
                  }
                  readOnly={!!busy}
                  onChange={(e) => update({ input: e.target.value })}
                />
              </>
            )}
            <div ref={outputEl} className="output">
              {busy ? (
                <div className="pending">
                  <LoaderCircle className="spin" />
                  {busy}…
                </div>
              ) : (
                <>
                  {output ? (
                    <pre>
                      {to > from && from < output.length ? (
                        <>
                          {output.slice(0, from)}
                          <mark>{output.slice(from, to)}</mark>
                          {output.slice(to)}
                        </>
                      ) : (
                        output
                      )}
                    </pre>
                  ) : (
                    !error && (
                      <span className="muted">
                        {trace
                          ? 'Program finished without printing anything.'
                          : hint && !input.trim()
                            ? 'Enter input and press Run.'
                            : 'Run the program to see its output.'}
                      </span>
                    )
                  )}
                  {error && (
                    <pre className="error" role="alert">
                      {error}
                    </pre>
                  )}
                  {trace?.warning && <div className="warning">{trace.warning}</div>}
                </>
              )}
            </div>
          </div>
        </section>
        <section className="rightPanel">
          <div className="bar vizBar">
            <Box />
            <strong>Visualizer</strong>
            <div className="spacer" />
            {variable && (
              <span className="detected">
                {variable.name} <small>· {names[mode]}</small>
              </span>
            )}
            <Tool
              title={reset ? 'Restore editor' : 'Expand visualizer'}
              onClick={() => setExpanded(reset ? '' : 'visual')}
            >
              {reset ? <Minimize2 /> : <Maximize2 />}
            </Tool>
          </div>
          <div className="stage">
            {variable && (
              <div className="meta">
                <span>{variable.type === 'var' && type ? type.type : variable.type}</span>
                {type && type.kind !== 'object' && (
                  <span>
                    size <b>{type.size}</b>
                  </span>
                )}
              </div>
            )}
            <Diagram
              frame={frame}
              prior={prior}
              v={variable}
              mode={mode}
              onSelect={focus}
              note={note}
              printed={to > from && from < output.length ? output.slice(from, to).trim() : ''}
            />
            <Loops timeline={visits} index={index} jump={jump} limited={trace?.limited} />
            <div className="explain" aria-live="polite">
              {frame ? (
                <>
                  <span className="line">Ln {frame.line}</span>
                  <span className="message" title={note}>
                    {note}
                  </span>
                </>
              ) : (
                <span className="muted">
                  {busy ? 'Waiting for Java…' : error ? 'Check the output panel.' : note}
                </span>
              )}
            </div>
          </div>
          <div className="bar tabs">
            <button aria-pressed={panel === 'vars'} onClick={() => setPanel('vars')}>
              <ListTree />
              Variables
            </button>
            <button aria-pressed={panel === 'calls'} onClick={() => setPanel('calls')}>
              <Layers />
              Call stack
              {frame && <span className="count">{frame.calls.length}</span>}
            </button>
          </div>
          <div className="inspector">
            {panel === 'vars' ? (
              frame?.vars.length ? (
                <table>
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Type</th>
                      <th>Value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {frame.vars.map((v) => {
                      const display = summary(frame, v.value)
                      return (
                        <tr
                          key={v.name}
                          onClick={() => focus(v.name)}
                          className={v === variable ? 'selected' : ''}
                        >
                          <td>
                            <button className="varName" aria-pressed={v === variable} title={v.name}>
                              {v.name}
                            </button>
                          </td>
                          <td title={v.type}>{v.type}</td>
                          <td className={changed(frame, prior, v) ? 'changed' : ''} title={display}>
                            {display}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              ) : (
                <p className="muted">No variables in scope.</p>
              )
            ) : frame?.calls.length ? (
              [...frame.calls].reverse().map((name, i) => (
                <div key={i} className="call">
                  <span>{frame.calls.length - i - 1}</span>
                  <Code2 />
                  {name}(){i === 0 && <small>Line {frame.line}</small>}
                </div>
              ))
            ) : (
              <p className="muted">No active calls.</p>
            )}
          </div>
        </section>
      </div>
      <footer>
        <div className="transport">
          <Tool title="First step" disabled={!active || !index} onClick={() => jump(0)}>
            <ChevronsLeft />
          </Tool>
          <Tool title="Previous step" disabled={!active || !index} onClick={() => jump(index - 1)}>
            <ChevronLeft />
          </Tool>
          <Tool
            className="play"
            title={playing ? 'Pause' : 'Play steps'}
            disabled={!active || count < 2}
            onClick={() => {
              if (index === last) setIndex(0)
              setPlaying(!playing)
            }}
          >
            {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
          </Tool>
          <Tool title="Next step" disabled={!active || index === last} onClick={() => jump(index + 1)}>
            <ChevronRight />
          </Tool>
          <Tool title="Last step" disabled={!active || index === last} onClick={() => jump(last)}>
            <ChevronsRight />
          </Tool>
        </div>
        <span className="step">
          Step <b>{count ? index + 1 : 0}</b> / {count}
        </span>
        <input
          type="range"
          min={1}
          max={Math.max(count, 1)}
          value={count ? index + 1 : 1}
          disabled={!active || count < 2}
          aria-label="Execution step"
          style={{ '--pct': (last > 0 ? (index / last) * 100 : count ? 100 : 0) + '%' }}
          onChange={(e) => jump(+e.target.value - 1)}
        />
        <Select label="Playback speed" value={rate} onChange={(v) => setRate(+v)}>
          {[0.25, 0.5, 1, 1.5, 2, 4].map((r) => (
            <option key={r} value={r}>
              {r + '×'}
            </option>
          ))}
        </Select>
      </footer>
    </main>
  )
}
function App() {
  const [help, setHelp] = useState(false)
  const [reporting, setReporting] = useState(false)
  const [font, setFont] = useState(() => read('size', 15))
  const snapshotRef = useRef(null)
  return (
    <>
      <Workspace
        fontSize={font}
        resize={(d) => {
          save('size', font + d)
          setFont(font + d)
        }}
        help={() => setHelp(true)}
        report={() => setReporting(true)}
        snapshotRef={snapshotRef}
      />
      {help && <Help close={() => setHelp(false)} />}
      {reporting && <ReportDialog close={() => setReporting(false)} snapshot={snapshotRef.current} />}
    </>
  )
}
createRoot(document.getElementById('root')).render(<App />)
