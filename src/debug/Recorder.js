// Loaded as text through the same paid debugger endpoint as Java. Runs only
// in the isolated preview, passing value snapshots (never live DOM nodes).
function javascriptRecorder(tick, record) {
  const calls = ['script']
  const pending = new Map()
  const jobs = new Map()
  // Observe the browser's actual timers. Never run callbacks a second time
  // to reconstruct a step or schedule an extra promise to observe an await.
  if (typeof window !== 'undefined') {
    for (const key of ['setTimeout', 'setInterval', 'queueMicrotask']) {
      const schedule = window[key].bind(window)
      window[key] = (callback, ...args) => {
        if (typeof callback !== 'function') return schedule(callback, ...args)
        const micro = key === 'queueMicrotask'
        const token = {}
        const handle = schedule(function (...values) {
          if (key !== 'setInterval') jobs.delete(micro ? token : handle)
          return callback.apply(this, values)
        }, ...args)
        if (jobs.size < 32) jobs.set(micro ? token : handle,
          micro ? 'Microtask' : key + ' · ' + (typeof args[0] === 'number' ? args[0] : 0) + ' ms')
        return handle
      }
    }
    for (const key of ['clearTimeout', 'clearInterval']) {
      const clear = window[key].bind(window)
      window[key] = id => { jobs.delete(id); clear(id) }
    }
  }
  const changes = new MutationObserver(() => {})
  changes.observe(document.body, { subtree: true, attributes: true, childList: true, characterData: true })
  const describe = el => el.id ? '#' + el.id : '<' + el.localName + '>'
  const limited = text => String(text).slice(0, 160)
  let counter = 0
  function recover(token) {
    if (!pending.has(token)) return
    calls.push(pending.get(token))
    pending.delete(token)
  }
  function step(action, line, code, getters, scope, phase, note) {
    tick()
    if (++counter > 1500) {
      if (counter === 1501) record(null)
      return
    }
    const heap = [], seen = new Map(), vars = []
    let cells = 0
    function encode(value, depth = 0) {
      if (++cells > 256) return '…'
      if (typeof value === 'function') return 'ƒ ' + limited(value.name || 'anonymous')
      if (value === null || typeof value !== 'object') return limited(value)
      if (seen.has(value)) return seen.get(value)
      if (depth >= 80 || heap.length >= 80) return '…'
      if (value instanceof Element) return describe(value)
      if (value instanceof Date) return limited(value)
      if (value instanceof Promise) return 'Promise'
      const id = heap.length
      seen.set(value, id)
      const items = [], entry = ['object', 'Object', items, 0]
      heap.push(entry)
      const item = v => encode(v, depth + 1)
      if (Array.isArray(value) || ArrayBuffer.isView(value)) {
        entry[0] = 'array'
        entry[1] = 'Array'
        entry[3] = value.length
        for (let i = 0; i < Math.min(value.length, 100) && cells < 256; i++) {
          const prop = Object.getOwnPropertyDescriptor(value, i)
          items.push(prop?.get ? 'getter' : item(prop?.value))
        }
      } else if (value instanceof Set || value instanceof Map) {
        const map = value instanceof Map
        entry[0] = map ? 'map' : 'set'
        entry[1] = map ? 'Map' : 'Set'
        entry[3] = value.size
        for (const v of value) {
          if (items.length >= 100 || cells >= 256) break
          if (map) items.push(item(v[0]), item(v[1]))
          else items.push(item(v))
        }
      } else {
        for (const key of Object.keys(value).slice(0, 32)) {
          if (cells >= 256) break
          const prop = Object.getOwnPropertyDescriptor(value, key)
          items.push(limited(key), prop?.get ? 'getter' : item(prop?.value))
        }
        entry[3] = items.length / 2
      }
      return id
    }
    for (const [name, read] of getters) {
      try {
        const value = read()
        const ref = encode(value)
        const type = typeof ref === 'number' ? heap[ref][1] : value === null ? 'null' :
          value instanceof Element ? 'Element' : typeof value
        vars.push({ name, value: ref, type })
      } catch { /* A lexical binding can still be uninitialized. */ }
    }
    const change = changes.takeRecords().at(-1)
    const el = change?.target instanceof Element ? change.target : change?.target?.parentElement
    if (el) {
      const field = change.attributeName
      const text = field ? el.getAttribute(field) : el.textContent
      note = describe(el) + (field ? ' · ' + field : ' · text') + ' → ' + limited(text)
    }
    record({ action, line, code, scope, phase, note, vars, heap, calls: calls.slice(),
      queue: [...Array.from(pending.values(), name => name + '() · await'), ...jobs.values()].slice(0, 12) }, el)
  }
  return {
    tick, step,
    enter(name, ...meta) { calls.push(name); step('call', ...meta); return {} },
    leave(token) { if (!pending.delete(token)) calls.pop() },
    test(value, ...meta) { step(value ? 'true' : 'false', ...meta); return value },
    result(value, ...meta) {
      const text = typeof value === 'object' && value !== null ? 'an object' : limited(value)
      step('return', ...meta, 'Return ' + text + ' from ' + calls.at(-1) + '().')
      return value
    },
    update(value, ...meta) { step('update', ...meta); return value },
    recover,
    pause(value, token, ...meta) {
      const name = calls.at(-1)
      pending.set(token, name)
      step('await', ...meta, name + '() waits for a promise.')
      calls.pop()
      // Let native await unwrap it. Adding a .then here changes microtask order.
      return value
    },
    resume(value, token, ...meta) {
      recover(token)
      step('resume', ...meta, 'The promise settled. Continue ' + calls.at(-1) + '().')
      return value
    },
  }
}
