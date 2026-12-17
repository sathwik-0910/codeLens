import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  BookOpen,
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
  Layers,
  ListTree,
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
  Braces,
} from 'lucide-react'
import '@fontsource-variable/inter'
import '@fontsource-variable/jetbrains-mono'
import './style.css'
import Editor from './Editor'
import Diagram from './Diagram'
import { changed, explain, modes, names, obj, pick, summary } from './debug/model'
import { run, stop } from './debug/runner'
import { examples } from './examples'
import samples from './samples.json'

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
          Write a single Java class with a <code>public static void main(String[] args)</code> method.
          Add any input in <b>Stdin</b> before running.
        </p>
        <p>
          <b>Run</b> shows the final output and state. <b>Debug</b> opens the first recorded step. Move
          the slider or click a line number to revisit a statement. The step shows what changed after the
          highlighted line. Conditions show their result, and return statements pause before returning.
        </p>
        <p>
          Select a variable to inspect it. Choose the diagram type above the canvas for custom graph
          representations. Tree nodes use <code>left</code> and <code>right</code> or{' '}
          <code>children</code>. List nodes use <code>next</code>. Use a map of lists for an adjacency
          list.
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

function Workspace({ example, choose, fontSize, resize, help }) {
  const [draft, setDraft] = useState(() =>
    read(example.id, { source: example.source, input: example.input }),
  )
  const { source, input } = draft
  const baseline = samples[example.id]
  const original = baseline?.source === source && baseline?.input === input
  const [trace, setTrace] = useState(original ? baseline : null)
  const [index, setIndex] = useState(original ? (example.preview ?? 1) - 1 : 0)
  const [busy, setBusy] = useState('')
  const [playing, setPlaying] = useState(false)
  const [rate, setRate] = useState(1)
  const [selected, setSelected] = useState('')
  const [view, setView] = useState('')
  const [panel, setPanel] = useState('vars')
  const [tab, setTab] = useState('output')
  const [expanded, setExpanded] = useState('')
  const [revision, setRevision] = useState(0)
  const [copied, setCopied] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const outputEl = useRef()
  const frames = trace?.frames ?? []
  const count = frames.length,
    last = count - 1
  const frame = frames[index],
    prior = frames[index - 1]
  const variable = pick(frame, selected)
  const options = variable ? modes(frame, variable) : []
  const mode = options.includes(view) ? view : options[0]
  const type = obj(frame, variable?.value)
  const output = trace?.output?.slice(0, index === last ? undefined : frame?.outputLength) ?? ''
  const error = trace?.error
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
    save(example.id, next)
  }
  function restore() {
    update({ source: example.source, input: example.input })
    setRevision((x) => x + 1)
    setTrace(baseline)
    setIndex((example.preview ?? 1) - 1)
    setSelected('')
    setView('')
    setTab('output')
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
    setTab('output')
    setConfirming(false)
    setBusy('Starting')
    setTrace(null)
    setIndex(0)
    setSelected('')
    setView('')
    setExpanded('')
    try {
      const result = await run(source, input, setBusy, mode)
      setIndex(mode === 'debug' ? 0 : Math.max(0, result.frames.length - 1))
      setTrace(result)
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
    if (outputEl.current) outputEl.current.scrollTop = outputEl.current.scrollHeight
  }, [output, tab, error])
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
    setView('')
  }
  const reset = expanded === 'visual'
  const active = trace?.frames?.length > 0 && !busy
  return (
    <main>
      <header className="topbar">
        <div className="brand">
          <img src="/symbol.svg" alt="" />
          Stepwise
        </div>
        <span className="divide" />
        <Select
          label="Examples"
          icon={<BookOpen />}
          value={example.id}
          disabled={!!busy}
          onChange={choose}
          className="examples"
        >
          {examples.map((e) => (
            <option key={e.id} value={e.id}>
              {e.title}
            </option>
          ))}
        </Select>
        <div className="spacer" />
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
              className="debug"
              title="Start at the first step (Ctrl+Shift+Enter)"
              onClick={() => execute('debug')}
            >
              <Bug />
              Debug
            </button>
            <button className="run" title="Run to the end (Ctrl+Enter)" onClick={() => execute('run')}>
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
                  title="Restore example"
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
          <div className="bar tabs consoleBar">
            <button aria-pressed={tab === 'output'} onClick={() => setTab('output')}>
              <Terminal />
              Output
            </button>
            <button
              aria-pressed={tab === 'input'}
              title="Standard input for System.in"
              onClick={() => setTab('input')}
            >
              Stdin{input && <i className="dot" />}
            </button>
            <div className="spacer" />
            {trace && !error && tab === 'output' && (
              <span className="status">
                <i className="dot" />
                {count && index !== last ? (playing ? 'Playing' : 'Paused') : 'Finished'}
              </span>
            )}
            {tab === 'output' && (
              <Tool title="Copy output" onClick={copy} disabled={!output && !error}>
                {copied ? <Check /> : <Copy />}
              </Tool>
            )}
          </div>
          {tab === 'input' ? (
            <textarea
              value={input}
              aria-label="Standard input"
              placeholder="Input for System.in, one line at a time…"
              readOnly={!!busy}
              onChange={(e) => update({ input: e.target.value })}
            />
          ) : (
            <div ref={outputEl} className="output">
              {busy ? (
                <div className="pending">
                  <LoaderCircle className="spin" />
                  {busy}…
                </div>
              ) : (
                <>
                  {output ? (
                    <pre>{output}</pre>
                  ) : (
                    !error && (
                      <span className="muted">
                        {trace ? 'No output yet.' : 'Run the program to see its output.'}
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
          )}
        </section>
        <section className="rightPanel">
          <div className="bar vizBar">
            <Box />
            <strong>Visualizer</strong>
            <div className="spacer" />
            {variable && (
              <Select label="Inspect variable" icon={<Braces />} value={variable.name} onChange={focus}>
                {frame.vars.map((v) => (
                  <option key={v.name} value={v.name}>
                    {v.name}
                  </option>
                ))}
              </Select>
            )}
            {variable && options.length > 1 && (
              <Select label="Diagram type" value={mode} onChange={setView}>
                {options.map((m) => (
                  <option key={m} value={m}>
                    {names[m]}
                  </option>
                ))}
              </Select>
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
            <Diagram frame={frame} prior={prior} v={variable} mode={mode} />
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
  const [id, setId] = useState(() => read('example', 'stack'))
  const [help, setHelp] = useState(false)
  const [font, setFont] = useState(() => read('size', 15))
  const example = examples.find((e) => e.id === id) || examples[0]
  return (
    <>
      <Workspace
        key={example.id}
        example={example}
        choose={(v) => {
          save('example', v)
          setId(v)
        }}
        fontSize={font}
        resize={(d) => {
          save('size', font + d)
          setFont(font + d)
        }}
        help={() => setHelp(true)}
      />
      {help && <Help close={() => setHelp(false)} />}
    </>
  )
}
createRoot(document.getElementById('root')).render(<App />)
