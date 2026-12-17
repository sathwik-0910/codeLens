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
const treeFields = /^(left|right|leftChild|rightChild|children|lchild|rchild)$/i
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
  const any = props.find(([, v]) => typeof v === 'string')
  return String((named || any)?.[1] ?? (o.type || o.kind) + ' #' + (ref + 1))
}
export function summary(frame, ref) {
  const o = obj(frame, ref)
  if (!o || o.kind === 'object') return label(frame, ref)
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
export function modes(frame, v) {
  const o = obj(frame, v.value)
  if (!o) return ['value']
  const { kind, items } = o
  if (kind === 'object') {
    const keys = fields(frame, v.value).map(([name]) => name)
    if (keys.some((f) => treeFields.test(f))) return ['tree', 'object', 'nodes']
    if (keys.some((f) => links.test(f))) return ['chain', 'object', 'nodes']
    if (keys.some((f) => graphFields.test(f))) return ['nodes', 'object']
    return ['object', 'nodes']
  }
  const rows = kind === 'map' ? pairs(items).map((p) => p[1]) : items
  const nested = rows.some((r) => seq.includes(obj(frame, r)?.kind))
  const adjacency = /^(adj|adjList|graph|adjacency(List)?|neighbors|neighbours)$/i.test(v.name)
  if (kind === 'map') return nested || adjacency ? ['graph', 'map'] : ['map', 'graph']
  if (nested || v.type.includes('[][]') || /<\w+</.test(v.type)) {
    const views = ['matrix', 'graph', 'edges', 'adjMatrix']
    const chosen = /^edges?$/i.test(v.name)
      ? 'edges'
      : /^(adjMatrix|adjacencyMatrix)$/i.test(v.name)
        ? 'adjMatrix'
        : adjacency
          ? 'graph'
          : 'matrix'
    return [chosen, ...views.filter((x) => x !== chosen)]
  }
  const normal = /^Queue\b/.test(v.type) ? 'queue' : kind
  return [...new Set([normal, 'array', 'linked', 'stack', 'queue', 'tree'])]
}
export function pick(frame, selected) {
  const vars = frame?.vars || []
  return (
    vars.find((v) => v.name === selected) ||
    vars.find((v) => typeof v.value === 'number' && modes(frame, v)[0] !== 'object') ||
    vars.find((v) => v.type !== 'Scanner') ||
    vars[0]
  )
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
      for (const [key, v] of f) {
        if (mode === 'tree' && !treeFields.test(key)) continue
        if (mode === 'nodes' && f.some(([k]) => graphFields.test(k)) && !graphFields.test(key)) continue
        const dest = obj(frame, v)
        if (!dest) continue
        const tag = mode === 'tree' ? (/^l/i.test(key) ? 'L' : /^r/i.test(key) ? 'R' : '') : ''
        for (const child of seq.includes(dest.kind) ? dest.items : [v]) {
          if (child === null) continue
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
  return (
    summary(frame, v.value) !== summary(prior, old.value) ||
    (typeof v.value === 'number' && JSON.stringify(frame.heap) !== JSON.stringify(prior.heap))
  )
}
export function explain(source, frame, prior, output) {
  if (!frame) return 'Run or debug your code to inspect its values.'
  const { action, line, vars } = frame
  const code = source.split('\n')[line - 1]?.trim() || ''
  if (action === 'true' || action === 'false') return 'The condition evaluated to ' + action + '.'
  if (action === 'call') return 'Entered ' + frame.calls.at(-1) + '().'
  if (action === 'return') return 'Returning from ' + frame.calls.at(-1) + '().'
  if (action === 'loop') return 'Started the next iteration.'
  if (action === 'break') return 'Leaving this loop or switch.'
  if (action === 'continue') return 'Skipping to the next iteration.'
  if (action === 'throw') return 'Throwing an exception.'
  if (frame.outputLength > (prior?.outputLength || 0))
    return (
      'Printed ' +
      output
        .slice(prior?.outputLength || 0, frame.outputLength)
        .trim()
        .slice(0, 100)
    )
  const operation = code.match(
    /([\w$]+)\.(push|pop|offer|poll|add|addFirst|addLast|removeFirst|removeLast|put)\s*\(/,
  )
  if (operation) {
    const [, name, op] = operation
    const current = obj(frame, vars.find((v) => v.name === name)?.value)
    const before = obj(prior, prior?.vars.find((v) => v.name === name)?.value)
    if (current) {
      if (op === 'push' && current.size <= current.items.length)
        return 'Pushed ' + label(frame, current.items.at(-1)) + ' onto ' + name + '.'
      if (op === 'pop' && before)
        return 'Popped ' + label(prior, before.items.at(-1)) + ' from ' + name + '.'
      if (op === 'offer') return 'Added an item to the back of ' + name + '.'
      if (op === 'poll') return 'Removed the front item from ' + name + '.'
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
  if (changes.length) return changes.map((v) => v.name + ' = ' + summary(frame, v.value)).join('   ·   ')
  return code
}
