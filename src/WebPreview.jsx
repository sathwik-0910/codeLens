import { useEffect, useRef, useState } from 'react'
import { Monitor, Tablet, Smartphone, Maximize2, Minimize2, RefreshCw } from 'lucide-react'
import { instrument } from './instrument'

// Parse in an inert template. Nothing from the project is inserted into the
// editor document. Compile inline handlers too, so their loops get a budget.
function compile(project, recorder) {
  const tpl = document.createElement('template')
  tpl.innerHTML = project.html
  const inline = [], handlers = []
  for (const script of tpl.content.querySelectorAll('script')) {
    if (!script.src && (!script.type || /javascript|^module$/.test(script.type))) inline.push(script.textContent)
    script.remove()
  }
  let id = 0
  for (const node of tpl.content.querySelectorAll('*')) {
    for (const attr of Array.from(node.attributes)) {
      if (!/^on[a-z]+$/i.test(attr.name)) continue
      const marker = 'data-lens-' + id++
      node.setAttribute(marker, '')
      node.removeAttribute(attr.name)
      handlers.push('document.querySelector("[' + marker + ']").' + attr.name + '=function(event){\n' + attr.value + '\n};')
    }
  }
  const payload = { html: tpl.innerHTML, css: project.css, recorder }
  if (!project.javascript.trim() && !inline.length && !handlers.length) return payload
  let inlineScript = false
  try {
    const script = instrument(project.javascript, !!recorder)
    if (inline.length || handlers.length) {
      inlineScript = true
      const extra = instrument([...handlers, ...inline].join('\n;\n'))
      script.before = extra.code
      script.extraHook = extra.hook
    }
    payload.script = script
  } catch (err) {
    const file = inlineScript ? 'index.html (inline script)' : 'script.js' + (err.loc ? ':' + err.loc.line : '')
    payload.error = file + ' · ' + err.message
  }
  return payload
}

const shell = '<!doctype html><html><head><meta charset="utf-8">' +
  '<meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'self\' \'unsafe-eval\'; ' +
  'style-src \'unsafe-inline\'; img-src data: blob:; media-src data: blob:; font-src data:; form-action \'none\'; base-uri \'none\'">' +
  '<script src="/lens-frame.js?v=2"></script></head><body></body></html>'

const devices = [[0, 'Responsive', Monitor], [768, 'Tablet', Tablet], [390, 'Phone', Smartphone]]

export default function WebPreview({ project, recorder, revision, onResult, frameIndex, expanded, expand, rerun, debugging, showPage, modes }) {
  const [width, setWidth] = useState(0)
  const [scale, setScale] = useState(1)
  const host = useRef(null), active = useRef(null), latest = useRef(null)
  const lastRender = useRef(0)
  latest.current = { project, onResult }

  useEffect(() => {
    const element = host.current
    const measure = () => setScale(width ? Math.min(1, element.clientWidth / width) || 1 : 1)
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    measure()
    return () => observer.disconnect()
  }, [width])

  useEffect(() => {
    const element = host.current
    let channel, alive = true, pending
    const start = () => {
      lastRender.current = performance.now()
      const frame = document.createElement('iframe')
      pending = frame
      frame.className = 'staging'
      frame.title = 'Website output'
      frame.setAttribute('sandbox', 'allow-scripts')
      frame.referrerPolicy = 'no-referrer'
      const payload = compile(latest.current.project, recorder)
      frame.addEventListener('load', () => {
        if (!alive) return
        const { port1, port2 } = new MessageChannel()
        channel = port1
        active.current = port1
        let all = []
        port1.onmessage = ({ data }) => {
          if (!alive) return
          if (pending) {
            // Show the new page only after it has run, without a white flash.
            for (const old of Array.from(element.children)) if (old !== frame) old.remove()
            frame.className = ''
            pending = null
          }
          if (data.frames.length) all = all.concat(data.frames)
          latest.current.onResult({ ...data, frames: all })
        }
        frame.contentWindow.postMessage({ ...payload, css: latest.current.project.css }, '*', [port2])
      }, { once: true })
      frame.srcdoc = shell
      element.append(frame)
    }
    // Coalesce keystrokes without waiting for typing to stop entirely.
    const delay = Math.min(80, Math.max(0, lastRender.current + 135 - performance.now()))
    const timer = setTimeout(start, delay)
    return () => {
      alive = false
      clearTimeout(timer)
      channel?.close()
      pending?.remove()
      active.current = null
    }
  }, [project.html, project.javascript, recorder, revision])

  useEffect(() => { active.current?.postMessage({ css: project.css }) }, [project.css])
  useEffect(() => { active.current?.postMessage({ focus: frameIndex }) }, [frameIndex, debugging])
  return (
    <div className="webOutput" hidden={debugging && !showPage}>
      <div className="bar previewBar">
        {debugging ? <><i className="dot" /><strong>Interactive page</strong></> : modes}
        <div className="spacer" />
        {devices.map(([px, label, Icon]) => (
          <button key={label} className="tool" title={label} aria-label={label} aria-pressed={width === px}
            onClick={() => setWidth(px)}><Icon size={16} /></button>
        ))}
        <button className="tool" title="Refresh preview" aria-label="Refresh preview" onClick={rerun}><RefreshCw size={15} /></button>
        {!debugging && <button className="tool" title={expanded ? 'Restore editor' : 'Expand preview'}
          aria-label={expanded ? 'Restore editor' : 'Expand preview'} onClick={expand}>
          {expanded ? <Minimize2 /> : <Maximize2 />}
        </button>}
      </div>
      <div className="webViewport" ref={host} style={{ '--device-width': width ? width + 'px' : '100%', '--zoom': scale }} />
    </div>
  )
}
