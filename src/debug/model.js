// Primitive values are stored as text to preserve 64-bit numbers. A number
// is always an index into this frame's identity-preserving object table.
export function obj(frame, ref) {
  const data = frame?.heap[ref]
  if (typeof ref !== 'number' || !data) return null
  const [kind, type, items, size] = data
  return { kind, type, items, size }
}

export function pairs(items) {
  return Array.from({ length: items.length / 2 }, (_, i) => [items[2 * i], items[2 * i + 1]])
}
const links = /^(next|nextNode|link)$/i
const treeFields = /^(?:(?:left|right)(?:_?(?:child|node|ptr))?|[lr]_?child|children)$/i
const graphFields = /^(adj|neighbors|neighbours|edges|connections|adjacent|adjacencyList)$/i
const keyFields = /^(val|value|key|label|data|id|name|item|number|x)$/i
const seq = ['list', 'array', 'queue', 'linked', 'set', 'stack']
export function fields(frame, ref) {
  const item = obj(frame, ref)
  return item?.kind === 'object' ? pairs(item.items) : []
}
export function label(frame, ref) {
  const o = obj(frame, ref)
  if (!o) return String(ref)
  const props = fields(frame, ref)
  const named = props.find(([key, v]) => keyFields.test(key) && typeof v !== 'number')
  const any = props.find(([k, v]) => !treeFields.test(k) && !links.test(k) && typeof v === 'string')
  return String((named || any)?.[1] ?? (o.type || o.kind) + ' #' + (ref + 1))
}
export function summary(frame, ref) {
  const o = obj(frame, ref)
  if (!o) return label(frame, ref)
  if (o.kind === 'object') {
    const props = fields(frame, ref)
    if (!props.length) return label(frame, ref)
    const preview = props
      .slice(0, 4)
      .map(([k, v]) => k + ': ' + label(frame, v))
      .join(', ')
    return (o.type || 'Object') + ' { ' + preview + (props.length > 4 ? ', …' : '') + ' }'
  }
  const map = o.kind === 'map'
  const values = map
    ? pairs(o.items).map(([k, v]) => label(frame, k) + ' → ' + label(frame, v))
    : o.items.map((v) => label(frame, v))
  return (
    (map ? '{' : '[') + values.slice(0, 12).join(', ') + (o.size > 12 ? ', …' : '') + (map ? '}' : ']')
  )
}
export const names = {
  array: 'Array',
  matrix: 'Matrix',
  linked: 'Linked list',
  stack: 'Stack',
  queue: 'Queue',
  graph: 'Graph',
  edges: 'Edge list',
  adjMatrix: 'Adjacency matrix',
  tree: 'Tree',
  object: 'Fields',
  map: 'Map',
  set: 'Set',
  list: 'List',
  nodes: 'Node graph',
  value: 'Value',
  chain: 'Linked list',
}
function wrappedRoot(frame, props) {
  const root = props.find(([key]) => /^root$/i.test(key))?.[1]
  if (fields(frame, root).some(([key]) => treeFields.test(key))) return root
}
export function diagramKind(frame, v) {
  const o = obj(frame, v.value)
  if (!o) return 'value'
  const { kind, items } = o
  if (kind === 'object') {
    const props = fields(frame, v.value)
    const keys = props.map(([name]) => name)
    if (keys.some((f) => treeFields.test(f)) || wrappedRoot(frame, props) != null) return 'tree'
    if (keys.some((f) => links.test(f))) return 'chain'
    if (keys.some((f) => graphFields.test(f))) return 'nodes'
    return 'object'
  }
  const rows = kind === 'map' ? pairs(items).map((p) => p[1]) : items
  const nested = rows.some((r) => seq.includes(obj(frame, r)?.kind))
  const adjacency = /^(adj|adjList|graph|adjacency(List)?|neighbors|neighbours)$/i.test(v.name)
  if (kind === 'map') return nested || adjacency ? 'graph' : 'map'
  if (kind === 'stack' || kind === 'queue' || kind === 'linked')
    return /^(?:java\.util\.)?Queue\b/.test(v.type) ? 'queue' : kind
  if (nested || /\]\s*\[/.test(v.type) || /<\w+</.test(v.type)) {
    if (/^(?:edges?|edgeList)$/i.test(v.name)) return 'edges'
    if (/^(?:adjMatrix|adjacencyMatrix|graphMatrix)$/i.test(v.name)) return 'adjMatrix'
    if (adjacency) {
      const binarySquare =
        kind === 'array' &&
        items.length > 1 &&
        items.every((ref) => {
          const row = obj(frame, ref)?.items
          return (
            row?.length === items.length && row.every((x) => ['0', '1', 'true', 'false'].includes(x))
          )
        })
      return binarySquare ? 'adjMatrix' : 'graph'
    }
    return 'matrix'
  }
  return kind
}
export function pick(frame, selected, prior, previousName) {
  const vars = frame?.vars || []
  const manual = vars.find((v) => v.name === selected)
  if (manual) return manual
  const ids = new Set(frame?.code?.match(/[\w$]+/g) || [])
  // Follow an assignment or method receiver first, then keep a structure
  // visible across counter updates and condition checks.
  const score = (v) => {
    const kind = diagramKind(frame, v)
    const object = obj(frame, v.value)
    if (kind === 'object' && !object.items.length) return -10
    const structured = kind !== 'value'
    const fresh = changed(frame, prior, v)
    return (
      (structured ? 20 : 0) +
      (ids.has(v.name) ? 9 : 0) +
      (fresh ? 6 : 0) +
      (previousName === v.name ? 2 : 0)
    )
  }
  return vars.map((v) => ({ v, s: score(v) })).sort((a, b) => b.s - a.s)[0]?.v
}

// Keep a matrix assignment visible even if it writes the same value (often 0).
export function matrixWrite(frame, variable) {
  const match = frame.code?.match(
    /^\s*([\w$]+)\s*\[\s*([\w$]+)\s*\]\s*\[\s*([\w$]+)\s*\]\s*=(?!=)/,
  )
  if (!match || match[1] !== variable.name) return
  const index = key => Number(frame.vars.find(v => v.name === key)?.value ?? key)
  const row = index(match[2]), col = index(match[3])
  const ref = obj(frame, variable.value)?.items[row]
  const value = obj(frame, ref)?.items[col]
  if (value !== undefined) return { row, col, value: label(frame, value) }
}

export function activeIndex(frame, v, prior) {
  const values = obj(frame, v?.value)?.items
  if (!values) return null
  const escaped = v.name.replaceAll('$', '\\$')
  const expression = frame.code?.match(
    new RegExp('(?:^|[^\\w$])' + escaped + '\\s*\\[\\s*([\\w$]+)\\s*\\]'),
  )?.[1]
  const explicit = frame.vars.find((item) => item.name === expression)
  const loopVar =
    frame.phase === 'test' &&
    (frame.code.includes(v.name + '.length') ||
      frame.vars.filter((item) => obj(frame, item.value)?.kind === 'array').length === 1) &&
    (frame.code.match(/[\w$]+/g) ?? [])
      .map((name) =>
        frame.vars.find((item) => item.name === name && /^(?:int|long|short|var|number)$/.test(item.type)),
      )
      .find(Boolean)
  const before = obj(prior, prior?.vars.find((item) => item.name === v.name)?.value)
  const delta = before ? values.findIndex((x, i) => x !== before.items[i]) : -1
  const pointer = explicit || loopVar
  const index = Number(pointer?.value ?? (expression && /^\d+$/.test(expression) ? expression : delta))
  return index >= 0 && index < values.length ? { index, name: pointer?.name } : null
}
export function chain(frame, root) {
  const seen = new Map(),
    values = []
  let ref = root
  while (obj(frame, ref) && !seen.has(ref)) {
    seen.set(ref, values.length)
    values.push(label(frame, ref))
    ref = fields(frame, ref).find(([key]) => links.test(key))?.[1]
  }
  return { values, cycle: seen.get(ref) }
}

// Graph keys stay distinct even when their display labels coincide.
export function network(frame, root, mode) {
  const nodes = [],
    edges = [],
    ids = new Map(),
    seen = new Set()
  if (mode === 'tree') {
    const props = fields(frame, root)
    if (!props.some(([key]) => treeFields.test(key))) root = wrappedRoot(frame, props) ?? root
  }
  const data = obj(frame, root)
  const add = (id, value, depth = 0) => {
    if (!ids.has(id)) {
      ids.set(id, nodes.length)
      nodes.push({ value, depth })
    }
    return ids.get(id)
  }
  function edge(a, b, tag = '') {
    if (a == null || b == null) return
    const key = JSON.stringify([a, b, tag])
    if (!seen.has(key)) {
      edges.push({ a, b, tag })
      seen.add(key)
    }
  }
  const entry = (ref) => add(ref, label(frame, ref).replace(/^"(.*)"$/, '$1'))
  if (!data) return { nodes, edges }
  if (mode === 'tree' && data.kind !== 'object') {
    data.items.forEach((value, i) => {
      if (value === null) return
      add(i, label(frame, value), Math.floor(Math.log2(i + 1)))
      if (i) edge(ids.get((i - 1) >> 1), ids.get(i), i % 2 ? 'L' : 'R')
    })
  } else if (mode === 'nodes' || mode === 'tree') {
    const todo = [root]
    add(root, label(frame, root))
    for (const ref of todo) {
      const from = ids.get(ref)
      const f = fields(frame, ref)
      // Member declaration order can be right-first, especially in user classes.
      if (mode === 'tree') f.sort(([a], [b]) => Number(/^r/i.test(a)) - Number(/^r/i.test(b)))
      for (const [key, v] of f) {
        if (mode === 'tree' && !treeFields.test(key)) continue
        if (mode === 'nodes' && f.some(([k]) => graphFields.test(k)) && !graphFields.test(key)) continue
        const dest = obj(frame, v)
        if (!dest) continue
        const tag = mode === 'tree' ? (/^l/i.test(key) ? 'L' : /^r/i.test(key) ? 'R' : '') : ''
        for (const child of seq.includes(dest.kind) ? dest.items : [v]) {
          if (child === null || (mode === 'tree' && ['null', 'undefined', 'NULL', 'nullptr'].includes(child))) continue
          if (!ids.has(child)) todo.push(child)
          const to = add(child, label(frame, child), nodes[from].depth + 1)
          edge(from, to, tag)
        }
      }
    }
  } else {
    const rows = data.kind === 'map' ? pairs(data.items) : data.items.map((r, i) => [String(i), r])
    if (mode !== 'edges') for (const [k] of rows) entry(k)
    for (const [k, ref] of rows) {
      const row = obj(frame, ref)?.items || (ref === null ? [] : [ref])
      if (mode === 'edges') {
        if (row.length >= 2) edge(entry(row[0]), entry(row[1]), row[2] ?? '')
      } else if (mode === 'adjMatrix') {
        row.forEach((v, j) => {
          if (v !== null && v !== '0' && v !== 'false') edge(entry(k), entry(String(j)))
        })
      } else for (const dest of row) edge(entry(k), entry(dest))
    }
  }
  return { nodes, edges }
}

export function changed(frame, prior, v) {
  const old = prior?.vars.find((o) => o.name === v.name)
  if (!old) return true
  if (typeof v.value !== 'number' || typeof old.value !== 'number') return v.value !== old.value
  const seen = new Set()
  function equal(a, b) {
    if (typeof a !== 'number' || typeof b !== 'number') return a === b
    const key = a + ':' + b
    if (seen.has(key)) return true
    seen.add(key)
    const x = obj(frame, a),
      y = obj(prior, b)
    return (
      x &&
      y &&
      x.type === y.type &&
      x.size === y.size &&
      x.items.length === y.items.length &&
      x.items.every((r, i) => equal(r, y.items[i]))
    )
  }
  return !equal(v.value, old.value)
}
// Explain simple numeric expressions using the values Java recorded. Never
// evaluate an expression again or recompute Java arithmetic in JavaScript.
function operand(prior, token) {
  if (/^-?\d+(?:\.\d+)?$/.test(token)) return token
  const match = token.match(/^([\w$]+)(?:\[\s*([\w$]+)\s*\])?$/)
  if (!match) return
  const find = (name) => prior?.vars.find((v) => v.name === name)?.value
  const value = find(match[1])
  return match[2] == null ? value : obj(prior, value)?.items[find(match[2]) ?? match[2]]
}

function calculation(code, prior, result) {
  const match = code.match(/([+\-*/%]?)=\s*([^;=]+);?\s*$/)
  if (!match || !prior) return
  const binary = match[1]
    ? [null, code.slice(0, match.index).trim(), match[1], match[2].trim()]
    : match[2].trim().match(/^(.+?)\s*([+\-*/%])\s*(.+)$/)
  if (!binary) return
  const [, a, op, b] = binary
  const left = operand(prior, a),
    right = operand(prior, b)
  if (![left, right, result].every((x) => typeof x === 'string' && /^-?\d+(?:\.\d+)?$/.test(x))) return
  const symbol = { '*': '×', '/': '÷', '-': '−' }[op] || op
  return [left, symbol, right, '=', result].join(' ')
}

export function explain(source, frame, prior, output, priorStep = prior) {
  if (!frame) return 'Run or debug your code to inspect its values.'
  if (frame.note) return frame.note
  const { action, line, vars } = frame
  const code = frame.code || source.split('\n')[line - 1]?.trim() || ''
  if (action === 'true' || action === 'false') {
    const values = new Map(vars.filter((v) => typeof v.value === 'string').map((v) => [v.name, v.value]))
    for (const v of vars) {
      const data = obj(frame, v.value)
      if (data?.kind === 'array') values.set(v.name + '.length', String(data.size))
    }
    const check = code.replace(/[\w$]+(?:\.length)?/g, (name) => values.get(name) ?? name)
    return (
      check.replace(/\s*(===|!==|<=|>=|==|!=|<|>)\s*/g, ' $1 ') +
      ' → ' +
      action +
      (frame.phase ? (action === 'false' ? ' · the loop ends' : ' · run the loop body') : '')
    )
  }
  if (action === 'call') return 'Entered ' + frame.calls.at(-1) + '().'
  if (action === 'return') return 'Returning from ' + frame.calls.at(-1) + '().'
  if (action === 'loop') return 'Started the next iteration.'
  if (action === 'break') return 'Leaving this loop or switch.'
  if (action === 'continue') return 'Skipping to the next iteration.'
  if (action === 'throw') return 'Throwing an exception.'
  if (frame.outputLength > (priorStep?.outputLength || 0))
    return (
      'Printed ' +
      output
        .slice(priorStep?.outputLength || 0, frame.outputLength)
        .trim()
        .slice(0, 100)
    )
  const ids = new Set(code.match(/[\w$]+/g))
  for (const v of vars) {
    if (!ids.has(v.name) || diagramKind(frame, v) !== 'matrix') continue
    const write = matrixWrite(frame, v)
    if (write) return 'Store ' + write.value + ' in ' + v.name + '[' + write.row + '][' + write.col + '].'
    if (action === 'declare' && !prior?.vars.some(p => p.name === v.name)) {
      const rows = obj(frame, v.value)
      const cols = obj(frame, rows.items[0])?.size
      if (cols != null && rows.items.every(r => obj(frame, r)?.size === cols))
        return 'Create ' + v.name + ' with ' + rows.size + ' rows and ' + cols + ' columns.'
    }
  }
  const array = vars.find(
    (v) => obj(frame, v.value)?.kind === 'array' && ids.has(v.name) && changed(frame, prior, v),
  )
  if (array) {
    const now = obj(frame, array.value)
    const old = obj(prior, prior?.vars.find((v) => v.name === array.name)?.value)
    if (!old && action === 'declare')
      return (
        'Created array ' +
        array.name +
        ' with ' +
        now.size +
        (now.size === 1 ? ' box.' : ' boxes.') +
        (now.size ? ' Counting starts at 0.' : '')
      )
    const position = activeIndex(frame, array, prior)
    if (old && position) {
      const i = position.index
      const math = calculation(code, prior, now.items[i])
      if (math) return math + '. Store the result in ' + array.name + '[' + i + '].'
      if (now.items[i] !== old.items[i] || /next\w*\(/.test(code)) {
        return (
          array.name +
          '[' +
          i +
          ']  ' +
          label(prior, old.items[i]) +
          ' → ' +
          label(frame, now.items[i]) +
          (/\.next\w*\(/.test(code) ? '  ·  read from input' : '')
        )
      }
    }
  }
  const operation = code.match(
    /([\w$]+)\.(push|pop|offer|poll|append|popleft|add|addFirst|addLast|removeFirst|removeLast|put)\s*\(/,
  )
  if (operation) {
    const [, name, op] = operation
    const current = obj(frame, vars.find((v) => v.name === name)?.value)
    const before = obj(prior, prior?.vars.find((v) => v.name === name)?.value)
    if (current) {
      if ((op === 'push' || (op === 'append' && current.kind === 'stack')) && current.size <= current.items.length)
        return 'Pushed ' + label(frame, current.items.at(-1)) + ' onto ' + name + '.'
      if (op === 'pop' && before)
        return 'Popped ' + label(prior, before.items.at(-1)) + ' from ' + name + '.'
      if (op === 'offer' || op === 'append') return 'Added an item to the back of ' + name + '.'
      if (op === 'poll' || op === 'popleft') return 'Removed the front item from ' + name + '.'
      return (
        'Updated ' +
        name +
        '. It now holds ' +
        current.size +
        (current.size === 1 ? ' item.' : ' items.')
      )
    }
  }
  const changes = vars.filter((v) => changed(frame, prior, v))
  if (changes.length === 1) {
    const { name, value } = changes[0]
    const before = prior?.vars.find((v) => v.name === name)
    const data = obj(frame, value)
    if (!data) {
      const math = changes[0].type === 'string' ? null : calculation(code, prior, value)
      if (math) return math + '. Store ' + value + ' in ' + name + '.'
      if (!before) return 'Create a box named ' + name + ' and put ' + value + ' in it.'
      return 'Change ' + name + ' from ' + summary(prior, before.value) + ' to ' + value + '.'
    }
    if (data.type === 'Scanner') return 'Create ' + name + ' to read values from Input.'
    if (!before) return 'Create ' + name + ' (' + data.type + ').'
  }
  if (changes.length) return changes.map((v) => v.name + ' = ' + summary(frame, v.value)).join('   ·   ')
  return code
}
