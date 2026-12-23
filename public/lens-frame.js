// This file does nothing if opened outside an opaque, sandboxed frame.
;(() => {
  if (window.origin !== 'null' || parent === window) return
  function start(event) {
    if (event.source !== parent || !event.ports[0]) return
    window.removeEventListener('message', start)
    const port = event.ports[0]
    const { html, css, script, recorder, error: syntax } = event.data
    const send = port.postMessage.bind(port)
    const schedule = window.setTimeout.bind(window)
    const now = performance.now.bind(performance)
    const targets = []
    let output = '', error = syntax, frames = [], limited = false, size = 0
    let timer = 0, ticks = 0, deadline = 0, stopped = false
    function tick() {
      if (stopped) throw Error('Execution stopped.')
      if (!ticks) {
        deadline = now() + 700
        schedule(() => { ticks = 0 }, 0)
      }
      if (++ticks > 1000000 || (ticks % 128 === 0 && now() > deadline)) {
        stopped = true
        throw Error('Execution stopped. Check for an infinite loop or long-running code.')
      }
    }
    function flush() {
      timer = 0
      send({ output, error, frames, limited })
      frames = []
    }
    function update() {
      if (!timer) timer = schedule(flush, 12)
    }
    function fail(err) {
      const line = err?.stack?.match(/script\.js:(\d+):/)
      let message = String(err?.message || err).slice(0, 1200)
      if (err?.name === 'ReferenceError' && /require is not defined|Can't find variable: require/.test(message)) {
        message = 'This preview runs browser JavaScript. Node.js require() needs a Node.js runtime. Use browser APIs or remove the import.'
      }
      const offset = 2 + (script?.before ? script.before.split('\n').length : 0)
      const row = line ? Number(line[1]) - offset : null
      const inline = script?.before && (!script.code.trim() || (row !== null && row <= 0))
      const file = inline ? 'index.html (inline script)' : 'script.js' + (row > 0 ? ':' + row : '')
      error = file + ' · ' + message
      update()
    }
    window.addEventListener('error', e => fail(e.error || e.message))
    window.addEventListener('unhandledrejection', e => fail(e.reason))
    function format(value) {
      if (value instanceof Element) return value.outerHTML.slice(0, 700)
      if (value instanceof Error) return value.message
      if (value && typeof value === 'object') {
        try {
          return JSON.stringify(value, (_, v) => v instanceof Map || v instanceof Set ? Array.from(v) : v).slice(0, 4000)
        } catch { return '[Object]' }
      }
      return String(value).slice(0, 4000)
    }
    for (const key of ['log', 'info', 'warn', 'error', 'debug', 'table', 'dir']) {
      console[key] = (...args) => {
        if (output.length >= 64000) return
        const prefix = key === 'warn' || key === 'error' ? key + ': ' : ''
        output += prefix + args.slice(0, 30).map(format).join(' ').slice(0, 4000) + '\n'
        update()
      }
    }
    console.clear = () => { output = ''; update() }
    window.alert = console.log
    function record(frame, target) {
      if (limited) return
      if (!frame || (size += JSON.stringify(frame).length) > 4000000) {
        limited = true
      } else {
        frame.outputLength = output.length
        targets.push(target)
        frames.push(frame)
      }
      update()
    }
    const style = document.createElement('style')
    document.head.append(style)
    style.textContent = css
    let animation
    port.onmessage = ({data}) => {
      if (typeof data.css === 'string') style.textContent = data.css
      if (Number.isInteger(data.focus)) {
        animation?.cancel()
        const target = targets[data.focus]
        if (!target?.isConnected) return
        target.scrollIntoView({block:'nearest'})
        animation = target.animate([{outline:'3px solid #e89426'}, {outline:'3px solid #9360de'}],
          {duration:800, iterations:2, direction:'alternate'})
      }
    }
    try {
      document.body.innerHTML = html
      if (script && !syntax) {
        const api = recorder ? new Function('return (' + recorder + ')')()(tick, record) : { tick }
        const params = [...new Set([script.hook, script.extraHook].filter(Boolean))]
        const prefix = script.before ? script.before + '\n' : ''
        const run = new Function(...params, prefix + script.code + '\n//# sourceURL=script.js')
        run.call(window, ...params.map(() => api))
        document.dispatchEvent(new Event('DOMContentLoaded'))
        window.dispatchEvent(new Event('load'))
      }
    } catch (err) { fail(err) }
    update()
  }
  window.addEventListener('message', start)
})()
