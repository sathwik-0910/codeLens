import { languageId, languages } from '../shared/languages.js'
import React, { useEffect, useRef, useState, useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Bug,
  History,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  CircleHelp,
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
import Splitter from './Splitter'
import HistoryDialog from './HistoryDialog'
import { historyKey, programName, saveExecution } from './history'
import { useAccount } from './account.js'
import { isSignInLink } from './googleLogin.js'
import { AccountButtons, AccountDialog, PlanPreview, Welcome } from './Account.jsx'
import Diagram, { StepCue } from './Diagram'
import { changed, diagramKind, explain, names, pick, summary } from './debug/model'
import { planMemory } from './debug/layout'
import { REPORT_EMAIL, reportLinks } from './report'
import { timeline, inputHint, inputError } from './debug/timeline'
import Loops from './Loops'
import { prepare, prepareCpp, run, stop } from './debug/runner'
import { array as javaStarter } from './samples.json'
import { blankWeb, editWebProject, loadWebProject, webStarter } from './webStarter'
import './web.css'
const WebPreview = React.lazy(() => import('./WebPreview'))

// Fetch the editor alongside sign-in. Mount it as soon as the module resolves,
// without adding a Suspense transition delay to fast guest visits.
const editorModule = import('./Editor').catch(() => null)

function read(key, defaultValue) {
  try {
    return JSON.parse(localStorage.getItem('cl1.' + key)) ?? defaultValue
  } catch {
    return defaultValue
  }
}
function save(key, value) {
  try {
    localStorage.setItem('cl1.' + key, JSON.stringify(value))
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
          <h2>Using CodeLens</h2>
          <Tool title="Close" onClick={() => el.current.close()}>
            <X />
          </Tool>
        </header>
        <p>
          <b>HTML, CSS and JavaScript</b> share one page. Edit any file for a live preview.
          Choose <b>Debug JS</b> to step through script.js. In the debugger, open <b>Page</b> and
          interact with your page to record more steps. Use local code and inline assets, as the preview blocks network requests.
        </p>
        <p>
          <b>History</b> saves your last 30 distinct runs and their input in this browser. Search by
          file name or code, preview a version, and choose <b>Restore code</b> to edit it again. Avoid
          entering secrets on shared devices.
        </p>
        <p>
          Drag a divider to resize the panels. Double-click it to reset, or focus it and use
          the arrow keys to resize and Enter to reset. Sizes are saved in this browser.
        </p>
        <p>
          Code suggestions appear as you type. Press <b>Ctrl + Space</b> to open suggestions,
          use the arrow keys to choose, then press <b>Tab</b> or <b>Enter</b> to insert.
          Press <b>Esc</b> to dismiss. Suggestions use only the current file and built-in examples.
        </p>
        <p>
          For Python use a single script with input() and print(). For C and C++ use one file with <code>int main()</code> and enter standard input below. For Java, write statements directly, or use one file with a{' '}
          <code>public static void main(String[] args)</code> method. Enter values for{' '}
          <code>System.in</code> below the editor. Use spaces or new lines between numbers.
        </p>
        <p>
          <b>Run</b> shows the full output for free. With Pro or Max, Run and Debug also pause at{' '}
          <b>Step 1</b>. Use <b>Next step</b> to advance one statement, <b>Play steps</b> for automatic
          playback or <b>Last step</b> to jump to the end. Move the slider or click a line number to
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
          Code and input stay in this browser unless you include them in a report. Drafts are saved
          locally when storage is available. Java uses javac and TeaVM with a subset of the JDK.
          C and C++ use Clang (about 29 MB). Python uses CPython 3.12 (about 12 MB) with a subset
          of the standard library. Each runtime downloads on first use. Use a recent browser with WasmGC.
          Traces hold up to 800 steps. Java has a 20-second timeout and the other languages have 60 seconds.
        </p>
        <a href="/java/THIRD-PARTY-NOTICES.md" target="_blank" rel="noreferrer">
          Java notices ↗
        </a>{' · '}
        <a href="/python/README.md" target="_blank" rel="noreferrer">Python notices ↗</a>{' · '}
        <a href="/cpp/THIRD-PARTY-NOTICES.md" target="_blank" rel="noreferrer">
          C and C++ notices ↗
        </a>
      </article>
    </dialog>
  )
}

const reportKey = 'cl1.reportText'

function ReportDialog({ open, close, snapshot }) {
  const el = useRef()
  const [details, setDetails] = useState(() => {
    try {
      return sessionStorage.getItem(reportKey) || ''
    } catch {
      return ''
    }
  })
  const [includeContext, setIncludeContext] = useState(false)
  const [copyState, setCopyState] = useState('')
  const [opened, setOpened] = useState(false)
  const pressedOutside = useRef(false)
  useEffect(() => {
    if (open) el.current.showModal()
  }, [open])

  if (!open) return null
  const links = reportLinks(
    details,
    includeContext ? snapshot : null,
    location.origin + location.pathname,
  )

  const isOutside = (e) => {
    const r = el.current.getBoundingClientRect()
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
  }
  const updateDetails = (text) => {
    setDetails(text)
    setCopyState('')
    setOpened(false)
    try {
      if (text) sessionStorage.setItem(reportKey, text)
      else sessionStorage.removeItem(reportKey)
    } catch {
      /* The in-memory draft still survives closing the dialog. */
    }
  }
  const copyReport = async () => {
    try {
      await navigator.clipboard.writeText(links.body)
      setCopyState('copied')
    } catch {
      setCopyState('manual')
    }
  }

  return (
    <dialog
      ref={el}
      className="reportDialog"
      aria-labelledby="report-title"
      onClose={() => {
        setOpened(false)
        setCopyState('')
        setIncludeContext(false)
        close()
      }}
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
          Review and send your report to <b>{REPORT_EMAIL}</b> in your email app.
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
          onChange={(e) => updateDetails(e.target.value)}
          placeholder="Describe what you expected and what happened."
        />
        <label className="reportCheck">
          <input
            type="checkbox"
            checked={includeContext}
            onChange={(e) => {
              setIncludeContext(e.target.checked)
              setOpened(false)
              setCopyState('')
            }}
          />
          <span>Include code, input, step, output and errors</span>
        </label>
        {links.shortened && (
          <p role="status">
            Email links can only include part of this report. Use <b>Copy report</b> and paste the full
            text into your email.
          </p>
        )}
        <div className="reportActions">
          <button type="button" onClick={copyReport}>
            {copyState === 'copied' ? <Check size={15} /> : <Copy size={15} />}
            {copyState === 'copied' ? 'Copied report' : 'Copy report'}
          </button>
          <a className="btnLink" href={links.mailto} onClick={() => setOpened(true)}>
            <Mail size={15} /> Send by email
          </a>
        </div>
        {copyState === 'manual' && (
          <label>
            Copy this report manually
            <textarea
              className="reportInput"
              readOnly
              value={links.body}
              onFocus={(e) => e.target.select()}
            />
          </label>
        )}
        <div className="mailFallback" role="status">
          {opened ? 'If your email app didn’t open, try ' : 'Or open in '}
          <a href={links.gmail} target="_blank" rel="noreferrer">
            Gmail
          </a>{' '}
          or{' '}
          <a href={links.outlook} target="_blank" rel="noreferrer">
            Outlook
          </a>
          .{opened && ' Your draft stays here.'}
        </div>
      </article>
    </dialog>
  )
}

const cppStarter = {
  source: `#include <iostream>
using namespace std;

int main() {
    int values[] = {4, 7, 2, 9, 5};
    int sum = 0;

    for (int i = 0; i < 5; ++i) {
        sum += values[i];
        cout << sum << '\\n';
    }
    return 0;
}`,
  input: '',
}
const starters = {
  ...Object.fromEntries(Object.entries(webStarter).map(([key, source]) => [key, { source, input: '' }])),
  java: javaStarter, cpp: cppStarter,
  c: {
    source: `#include <stdio.h>

int main(void) {
    int values[] = {4, 7, 2, 9, 5};
    int sum = 0;
    for (int i = 0; i < 5; ++i) {
        sum += values[i];
        printf("%d\\n", sum);
    }
    return 0;
}`, input: '',
  },
  python: {
    source: `values = [4, 7, 2, 9, 5]
total = 0
for value in values:
    total += value
    print(total)`, input: '',
  },
}
const suffix = language => language === 'java' ? '' : '.' + language
function loadDraft(language) {
  const fallback = language === 'java' ? read(read('example', 'stack'), javaStarter) : starters[language]
  return read('program' + suffix(language), { source: fallback.source, input: fallback.input })
}

function Workspace({ account, fontSize, resize, help, report, snapshotRef }) {
  const [editor, setEditor] = useState()
  const Editor = editor?.default
  useEffect(() => { editorModule.then(setEditor) }, [])
  const [language, setLanguage] = useState(() => languageId(read('language', 'java')))
  const web = languages[language].web
  const [files, setFiles] = useState(() => loadWebProject(read('webProject', null),
    Object.fromEntries(Object.keys(webStarter).map(key => [key, read('program' + suffix(key), null)]))))
  const [webRun, setWebRun] = useState(0)
  const [webDebug, setWebDebug] = useState(null)
  const recordingWeb = !!(web && webDebug?.recorder && account.active && webDebug.uid === account.user?.uid)
  const [busy, setBusy] = useState('')
  const startingJS = web && busy === 'Starting JavaScript debugger'
  const debugging = startingJS || (recordingWeb && !webDebug.preview)
  useEffect(() => {
    if (web) return
    const network = navigator.connection
    if (network?.saveData || /2g/.test(network?.effectiveType)) return
    const timer = setTimeout(() => {
      if (!document.hidden) prepare(language)
    }, 350)
    return () => clearTimeout(timer)
  }, [language])
  const starter = starters[language]
  const [draft, setDraft] = useState(() => web ? { source: files[language], input: '' } : loadDraft(language))
  const { source, input } = draft
  const [historyOpen, setHistoryOpen] = useState(false)
  const storageKey = historyKey(account.user?.uid) + suffix(language)
  const baseline = starter
  const original = baseline?.source === source && baseline?.input === input
  const [recording, setTrace] = useState(null)
  const trace =
    recording?.uid && (!account.active || account.user?.uid !== recording.uid || (web && !debugging))
      ? { ...recording, frames: [] }
      : recording
  useEffect(() => {
    if (!account.active || account.user?.uid !== recording?.uid) {
      setPlaying(false)
      setIndex(0)
      if (recording?.uid) setTrace({ output: recording.output, frames: [] })
    }
  }, [account.active, account.user?.uid])
  const [index, setIndex] = useState(0)
  const cppRecorder = useRef(null)
  useEffect(() => {
    const network = navigator.connection
    if (!account.active || cppRecorder.current?.uid !== account.user?.uid) cppRecorder.current = null
    if (language !== 'cpp' || network?.saveData || /2g/.test(network?.effectiveType)) return
    if (account.active && !cppRecorder.current) return
    const timer = setTimeout(() => {
      if (!document.hidden) prepareCpp(source, cppRecorder.current?.recorder)
    }, 1200)
    return () => clearTimeout(timer)
  }, [language, source, account.active, account.user?.uid])
  const stopped = useRef(false)
  const [playing, setPlaying] = useState(false)
  const [rate, setRate] = useState(1)
  const [selected, setSelected] = useState('')
  const [panel, setPanel] = useState('vars')
  const [expanded, setExpanded] = useState('')
  const [revision, setRevision] = useState(0)
  const [layoutVersion, setLayoutVersion] = useState(0)
  const [copied, setCopied] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const outputEl = useRef()
  const stageEl = useRef()
  useEffect(() => {
    // On phones the editor and console sit above the diagram. Leave room
    // for the sticky playback controls without scrolling on every edit.
    if (debugging && matchMedia('(max-width: 780px)').matches)
      stageEl.current?.scrollIntoView({ block: 'nearest' })
  }, [debugging])
  const inputEl = useRef()
  const hint = useMemo(() => web ? null : language === 'java' ? inputHint(source) : { label: 'stdin' }, [source, language])
  const visits = useMemo(() => timeline(trace?.frames ?? []), [trace])
  const memory = useMemo(() => planMemory(trace?.frames ?? []), [trace])[index]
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
  const output = trace?.output ?? ''
  const from = prior?.outputLength ?? 0,
    to = frame?.outputLength ?? 0
  const error = language === 'java' ? inputError(trace?.error, hint, input) : trace?.error
  const problemLine = (!web || language === 'javascript') && Number(error?.match(/\.(?:java|cpp|c|py|js):(\d+)/)?.[1])
  const file = programName(source, language)
  const note = explain(source, frame, memory?.previous, output, prior)
  const printed = to > from && from < output.length
  const emptyDebugText = startingJS ? busy
    : debugging && error && !frame ? 'Check the JavaScript console.'
    : debugging && !source.trim() ? 'Add JavaScript to script.js to see its steps.'
    : undefined
  function update(values, replacing = false, project = null) {
    const next = { ...draft, ...values }
    if (web) {
      const changedFiles = project || editWebProject(files, language, next.source, replacing)
      setFiles(changedFiles)
      save('webProject', changedFiles)
      const reruns = changedFiles.javascript !== files.javascript || changedFiles.html !== files.html
      if (reruns && (replacing || !next.source.trim())) setTrace(null)
      // Keep the selected JavaScript view during edits, including incomplete syntax.
      if (!debugging || project) setWebDebug(null)
      else setPanel('vars')
    }
    setDraft(next)
    setPlaying(false)
    if (!web || webDebug) setTrace(null)
    setIndex(0)
    setConfirming(false)
    if (!web) save('program' + suffix(language), next)
  }
  function changeLanguage(next) {
    if (busy || next === language) return
    save('language', next)
    setLanguage(next)
    setDraft(languages[next].web ? { source: files[next], input: '' } : loadDraft(next))
    setRevision(x => x + 1)
    setPlaying(false)
    if (!web || !languages[next].web || webDebug) setTrace(null)
    setWebDebug(null)
    setExpanded('')
    setIndex(0)
    setConfirming(false)
    setSelected('')
    setPanel('vars')
  }
  function restore(program = { source: starter.source, input: starter.input }, project = null) {
    update(program, true, project)
    setRevision((x) => x + 1)
    if (web) setWebRun(n => n + 1)
    setTrace(null)
    setIndex(0)
    setSelected('')
    setPanel('vars')
  }
  function resetWeb(blank) {
    const project = blank ? blankWeb : webStarter
    restore({ source: project[language], input: '' }, project)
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
    if (mode === 'debug' && !account.active) {
      account.show('plans')
      return
    }
    const remember = (failed) =>
      saveExecution(storageKey, { source, input, mode, time: Date.now(), failed })
    if (web) {
      setIndex(0)
      if (mode === 'debug') {
        if (language !== 'javascript') changeLanguage('javascript')
        setPanel('vars')
        setTrace(null)
        setBusy('Starting JavaScript debugger')
        try {
          const recorder = await account.recorder('javascript')
          setWebDebug({ uid: account.user.uid, recorder })
          saveExecution(historyKey(account.user.uid) + '.javascript',
            { source: files.javascript, input: '', mode, time: Date.now(), failed: false })
        } catch (e) {
          setTrace({ output: '', frames: [], error: e.message })
          return
        } finally { setBusy('') }
      } else {
        setWebDebug(null)
        remember(!!error)
      }
      setTrace(null)
      setWebRun(n => n + 1)
      return
    }
    if (mode === 'debug' && count && !error) {
      remember(false)
      setIndex(0)
      return
    }
    stopped.current = false
    setBusy('Starting')
    setTrace(null)
    setIndex(0)
    try {
      if (account.active) prepare(language)
      const recorder = account.active ? await account.recorder(language) : null
      if (stopped.current) throw new Error('Execution stopped.')
      if (language === 'cpp' && recorder) cppRecorder.current = { uid: account.user.uid, recorder }
      const result = await run(source, input, setBusy, recorder ? mode : 'plain', recorder, language)
      remember(!!result.error)
      if (recorder) result.uid = account.user.uid
      setIndex(0)
      setTrace(result)
      if ((language === 'java' && inputError(result.error, hint, input) !== result.error) || (language === 'python' && result.error?.includes('EOFError'))) inputEl.current?.focus()
    } catch (e) {
      setTrace({ frames: [], output: '', error: e.message || 'Could not run the program in this browser.' })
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
      if (e.target.isContentEditable || e.target.closest('input,select,textarea,[role="separator"],.boxGrip,.boxMove')) return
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
  function switchWebView(visualize) {
    if (busy || debugging === visualize) return
    if (!recordingWeb) return execute('debug')
    // Leave the running iframe, event handlers and current step intact.
    setPlaying(false)
    setWebDebug({ ...webDebug, preview: !visualize })
  }
  const webModes = web && (
    <div role="group" className="webModes" aria-label="JavaScript view">
      <button aria-pressed={!debugging} disabled={!!busy} onClick={() => switchWebView(false)}>
        <i className="dot" />Live preview
      </button>
      <button aria-pressed={debugging} disabled={!!busy} onClick={() => switchWebView(true)}
        title="Step through script.js">
        <Box size={15} />Visualizer
      </button>
    </div>
  )
  snapshotRef.current = {
    language,
    source,
    input,
    output,
    error,
    step: count ? index + 1 : 0,
    count,
  }
  return (
    <main className={web ? 'webWorkspace' + (debugging ? ' tracingWeb' : '') : ''}>
      <header className="topbar">
        <div className="brand">
          <span className="loopLogo"><img src="/codenloop.jpg" alt="Codenloop" /></span>
          CodeLens
        </div>

        <div className="spacer" />
        <AccountButtons account={account} />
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
        {busy && !web ? (
          <button className="stop" onClick={() => { stopped.current = true; stop() }}>
            <Square fill="currentColor" size={13} /> Stop
          </button>
        ) : (
          <>
            <button
              className="debug primary"
              disabled={!!busy}
              title={web ? 'Debug script.js from Step 1 (Ctrl+Shift+Enter)' : 'Start at Step 1 (Ctrl+Shift+Enter)'}
              onClick={() => execute('debug')}
            >
              <Bug />
              {web && language !== 'javascript' ? 'Debug JS' : 'Debug'}
            </button>
            <button
              className="run"
              disabled={!!busy}
              title={web ? 'Run web project (Ctrl+Enter)' : account.active ? 'Run and pause at Step 1 (Ctrl+Enter)' : 'Run (Ctrl+Enter)'}
              onClick={() => execute('run')}
            >
              <Play fill="currentColor" size={14} />
              Run
            </button>
          </>
        )}
      </header>
      <div className={'layout ' + (reset ? 'onlyVisual' : '')}>
        <section className="leftPanel">
          <div className="bar file">
            <select className="langSwitch" aria-label="Language" value={language}
              disabled={!!busy} onChange={e => changeLanguage(e.target.value)}>
              {Object.entries(languages).map(([id, lang]) => <option key={id} value={id}>{lang.name}</option>)}
            </select>
            <strong>{file}</strong>
            <div className="spacer" />
            {confirming && web ? (
              <div className="resetWeb">
                <span>All files</span>
                <button className="mini" onClick={() => resetWeb(true)}>Clear all</button>
                <button className="mini" onClick={() => resetWeb(false)}>Example</button>
                <Tool title="Keep changes" onClick={() => setConfirming(false)}><X /></Tool>
              </div>
            ) : confirming ? (
              <>
                <span className="caption">Discard changes?</span>
                <button className="mini" onClick={() => restore()}>
                  Reset
                </button>
                <Tool title="Keep changes" onClick={() => setConfirming(false)}>
                  <X />
                </Tool>
              </>
            ) : (
              <>
                <Tool
                  className="historyTool"
                  title="Code history"
                  disabled={!!busy}
                  onClick={() => {
                    setPlaying(false)
                    setHistoryOpen(true)
                  }}
                >
                  <History />
                  <span>History</span>
                </Tool>
                <Tool title="Decrease font size" onClick={() => resize(-1)} disabled={fontSize <= 11}>
                  <Minus />
                </Tool>
                <span className="caption">{fontSize}px</span>
                <Tool title="Increase font size" onClick={() => resize(1)} disabled={fontSize >= 24}>
                  <Plus />
                </Tool>
                <span className="divide" />
                <Tool
                  title={web ? 'Clear web project or load example' : 'Restore starter program'}
                  disabled={(!web && original) || !!busy}
                  onClick={() => setConfirming(true)}
                >
                  <RotateCcw />
                </Tool>
                <Tool title={'Download ' + languages[language].name + ' file'} onClick={download}>
                  <Download />
                </Tool>
              </>
            )}
          </div>
          {web && <nav className="webTabs" aria-label="Web files">
            {Object.keys(webStarter).map(key => <button key={key} disabled={!!busy}
              aria-pressed={language === key} onClick={() => changeLanguage(key)}>
              <b aria-hidden="true">{key === 'html' ? '</>' : key === 'css' ? '#' : 'JS'}</b>
              {languages[key].file}
            </button>)}
          </nav>}
          {Editor ? (
            <Editor
              key={revision}
              language={language}
              source={source}
              line={frame?.line || problemLine}
              busy={!!busy}
              onChange={(source, replacing) => update({ source }, replacing)}
              onJump={goToLine}
              fontSize={fontSize}
            />
          ) : (
            <div className="code" role="status">
              {editor === null ? 'Editor download failed. Reload the page to retry.' : 'Opening editor…'}
            </div>
          )}
          <Splitter name="editor" />
          <div className={'consoleGrid' + (hint ? ' withInput' : '')}>
            <div className="bar consoleBar">
              <Terminal />
              <strong>{web ? 'Console' : 'Output'}</strong>
              <div className="spacer" />
              {trace && !error && (
                <span className="status">
                  <i className="dot" />
                  {debugging ? 'Debug' : web ? 'Live' : 'Complete'}
                </span>
              )}
              <Tool title="Copy output" onClick={copy} disabled={!output && !error}>
                {copied ? <Check /> : <Copy />}
              </Tool>
            </div>
            {hint && (
              <>
                <Splitter name="input" />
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
                    hint.example ? 'e.g. ' + hint.example : hint.count && hint.count <= 12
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
                        {web ? 'Messages from console.log() appear here.' : trace
                          ? 'Program finished without printing anything.'
                          : hint && !input.trim()
                            ? 'Add input if needed, then press Run.'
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
        <Splitter name="columns" />
        <section className={'rightPanel' + (web ? debugging ? ' webTrace' : ' webLive' : '')}>
          {web && <React.Suspense fallback={<div className="muted">Opening preview…</div>}>
            <WebPreview project={files} recorder={recordingWeb ? webDebug.recorder : null} revision={webRun}
              onResult={result => !startingJS && setTrace(recordingWeb ? { ...result, uid: webDebug.uid } : result)}
              frameIndex={debugging && panel === 'page' ? index : -1} debugging={debugging} showPage={panel === 'page'} modes={webModes}
              expanded={reset} expand={() => setExpanded(reset ? '' : 'visual')}
              rerun={() => execute(debugging ? 'debug' : 'run')} />
          </React.Suspense>}
          {(!web || debugging) && <>
          <div className="bar vizBar">
            {debugging ? webModes : <><Box /><strong>Visualizer</strong></>}
            <div className="spacer" />
            {variable && (
              <span className="detected">
                {variable.name} <small>· {names[mode]}</small>
              </span>
            )}
            {account.active && memory?.slots.length > 0 && (
              <Tool title="Reset box layout" onClick={() => setLayoutVersion(v => v + 1)}>
                <RotateCcw />
              </Tool>
            )}
            <Tool
              title={reset ? 'Restore editor' : 'Expand visualizer'}
              onClick={() => setExpanded(reset ? '' : 'visual')}
            >
              {reset ? <Minimize2 /> : <Maximize2 />}
            </Tool>
          </div>
          <div className="stage" ref={stageEl}>
            {!account.active && (
              <div className="lockedViz">
                <PlanPreview account={account} ran={!!trace && !error} />
                <small>Example · 5 + 6 = 11</small>
                <div className="exampleBoxes" aria-label="Example variable boxes">
                  <span>
                    a<b>5</b>
                  </span>
                  <span>
                    b<b>6</b>
                  </span>
                  <span>
                    sum<b>11</b>
                  </span>
                </div>
                <strong>Watch each line run</strong>
                <p>
                  Run code for free. Step through loops and watch each value change with Pro or Max.
                </p>
                <button className="payBtn" onClick={() => account.show('plans')}>
                  View plans
                </button>
              </div>
            )}
            {account.active && (
              <>
                <Diagram
                  key={layoutVersion}
                  emptyText={emptyDebugText}
                  setPlaying={setPlaying}
                  frame={frame}
                  memory={memory}
                  selected={selected}
                  onSelect={focus}
                  printed={printed}
                />
                <Loops timeline={visits} index={index} jump={jump} limited={trace?.limited} />
                <div className="explain" aria-live="polite">
                  {frame ? (
                    <>
                      <span className="line">Ln {frame.line}</span>
                      <StepCue frame={frame} note={note} printed={printed} />
                    </>
                  ) : (
                    <span className="muted">
                      {busy ? 'Running program…' : error ? 'Check the output panel.' : note}
                    </span>
                  )}
                </div>
              </>
            )}
          </div>
          <Splitter name="visual" />
          <div className="bar tabs">
            {debugging && <button aria-pressed={panel === 'page'} onClick={() => setPanel('page')}>Page</button>}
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
          <div className="inspector" hidden={debugging && panel === 'page'}>
            {frame?.queue?.length > 0 && <div className="waitingCalls">
              <strong>Waiting</strong>{frame.queue.map((task, i) => <span key={i}>{task}</span>)}
            </div>}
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
                          <td
                            className={changed(frame, memory.previous, v) ? 'changed' : ''}
                            title={display}
                          >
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
          </>}
        </section>
      </div>
      {(!web || debugging) && <footer>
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
      </footer>}
      {historyOpen && (
        <HistoryDialog
          key={storageKey}
          storageKey={storageKey}
          language={language}
          signedIn={!!account.user}
          onClose={() => setHistoryOpen(false)}
          onRestore={restore}
        />
      )}
      {account.page && <AccountDialog account={account} />}
    </main>
  )
}
function App() {
  const account = useAccount()
  const [guest, setGuest] = useState(() => {
    if (isSignInLink(location.search)) return false
    try { return sessionStorage.getItem('cl1.guest') === '1' } catch { return false }
  })
  useEffect(() => {
    if (!account.user) return
    setGuest(false)
    try { sessionStorage.removeItem('cl1.guest') } catch {}
  }, [account.user])
  function skipLogin() {
    setGuest(true)
    try { sessionStorage.setItem('cl1.guest', '1') } catch {}
  }
  const [help, setHelp] = useState(false)
  const [reporting, setReporting] = useState(false)
  const [font, setFont] = useState(() => read('size', 15))
  const snapshotRef = useRef(null)
  if (!account.user && !guest) return <Welcome account={account} onGuest={skipLogin} />
  return (
    <>
      <Workspace
        account={account}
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
      <ReportDialog open={reporting} close={() => setReporting(false)} snapshot={snapshotRef.current} />
    </>
  )
}
createRoot(document.getElementById('root')).render(<App />)
