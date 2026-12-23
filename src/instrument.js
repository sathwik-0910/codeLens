import { parse } from 'acorn'

// Insert observation points at syntax boundaries. The browser still evaluates
// expressions once, including short circuits, destructuring and loop tests.
function bindings(node, names) {
  if (!node) return
  switch (node.type) {
    case 'Identifier': names.add(node.name); break
    case 'VariableDeclaration': for (const d of node.declarations) bindings(d.id, names); break
    case 'ObjectPattern': for (const p of node.properties) bindings(p.value || p.argument, names); break
    case 'ArrayPattern': for (const p of node.elements) bindings(p, names); break
    case 'AssignmentPattern': bindings(node.left, names); break
    case 'RestElement': bindings(node.argument, names); break
  }
}

export function instrument(source, debug = false) {
  if (source.length > 200000) throw Error('Script exceeds the 200,000 character preview limit.')
  const ast = parse(source, {
    ecmaVersion: 'latest', locations: true, preserveParens: true,
  })
  let hook = '__lens'
  while (source.includes(hook)) hook += '_'
  const edits = new Map()
  const context = hook + 'Call'
  let size = source.length
  function insert(at, code) {
    size += code.length
    if (size > 5000000) throw Error('This script is too large to trace. Try a smaller example.')
    edits.set(at, (edits.get(at) || '') + code)
  }
  function meta(node, ctx, phase = '') {
    const names = [...ctx.names].slice(-48)
    const getters = names.map(name => '[' + JSON.stringify(name) + ',()=>'+name+']')
    return [node.loc.start.line, JSON.stringify(source.slice(node.start, node.end).slice(0, 150)),
      '[' + getters.join(',') + ']', JSON.stringify(ctx.loops), JSON.stringify(phase)].join(',')
  }
  const tick = hook + '.tick();'
  function record(node, ctx, action, phase) {
    return debug ? ';' + hook + '.step("' + action + '",' + meta(node, ctx, phase) + ');' : ''
  }
  function walk(node, ctx, parent, key) {
    if (!node?.type) return
    const type = node.type
    const add = (text) => insert(node.start, text)
    const after = (text) => insert(node.end, text)
    if (type === 'Program' || type === 'BlockStatement' || type === 'StaticBlock') {
      const names = new Set(ctx.names)
      for (const stmt of node.body) {
        if (stmt.type === 'VariableDeclaration') bindings(stmt, names)
      }
      for (const stmt of node.body) walk(stmt, { ...ctx, names }, node, 'body')
      return
    }
    if (['ArrowFunctionExpression', 'FunctionExpression', 'FunctionDeclaration'].includes(type)) {
      const names = new Set(ctx.names)
      node.params.forEach(param => bindings(param, names))
      const inner = { names, loops: [] }
      const name = node.id?.name || parent?.id?.name || parent?.key?.name ||
        parent?.left?.property?.name || parent?.left?.name ||
        (parent?.callee?.property?.name === 'addEventListener' ? parent.arguments[0]?.value : '') ||
        (parent?.callee?.name || parent?.callee?.property?.name ? (parent.callee.name || parent.callee.property.name) + ' callback' : 'callback')
      const body = node.body
      const expr = body.type !== 'BlockStatement'
      const start = expr ? body.start : body.body.find(stmt => !stmt.directive)?.start ?? body.end - 1
      let prefix = tick, suffix = ''
      if (debug) {
        prefix += 'const ' + context + '=' + hook + '.enter(' + JSON.stringify(String(name)) + ',' + meta(node, inner) + ');try{'
        suffix = '}finally{' + hook + '.leave(' + context + ');}'
      }
      if (expr) {
        insert(start, '{' + prefix + 'return ' + (debug ? hook + '.result((' : '('))
        walk(body, inner, node, 'body')
        insert(body.end, debug ? '),' + meta(body, inner) + ');' + suffix + '}' : ');}')
      } else {
        insert(start, ';' + prefix)
        walk(body, inner, node, 'body')
        insert(body.end - 1, suffix)
      }
      return
    }
    const loop = /^(For|ForIn|ForOf|While|DoWhile)Statement$/.test(type)
    if (loop || type === 'CatchClause') {
      const names = new Set(ctx.names)
      bindings(node.param || node.init || node.left, names)
      ctx = { names, loops: loop ? [...ctx.loops, node.start] : ctx.loops }
    }
    const single = (parent?.type === 'IfStatement' && key !== 'test') || key === 'body' &&
      /^(While|DoWhile|For|ForOf|ForIn|With)Statement$/.test(parent?.type)
    const block = single && type !== 'BlockStatement'
    if (block) add('{')
    const inHeader = key === 'init' || key === 'left'
    if (debug && /^(Break|Continue|Throw)Statement$/.test(type)) add(record(node, ctx, type.replace('Statement', '').toLowerCase()))
    if (debug && type === 'ReturnStatement' && !node.argument) add(record(node, ctx, 'return'))
    if (type === 'ExpressionStatement' && !node.directive) add(tick)
    for (const [field, child] of Object.entries(node)) {
      if (Array.isArray(child)) {
        for (const item of child) walk(item, ctx, node, field)
        continue
      }
      if (!child?.type) continue
      const isBody = loop && field === 'body'
      const test = debug && field === 'test' && (loop || type === 'IfStatement' || type === 'ConditionalExpression')
      const result = debug && field === 'argument' && type === 'ReturnStatement'
      const update = debug && field === 'update' && loop
      const pause = debug && type === 'AwaitExpression' && field === 'argument'
      if (isBody) {
        const enter = tick + (!node.test || type === 'DoWhileStatement' ? record(node, ctx, 'loop', 'begin') : '')
        insert(child.type === 'BlockStatement' ? child.start + 1 : child.start, (child.type === 'BlockStatement' ? '' : '{') + enter)
      }
      if (test || result || update) insert(child.start, hook + '.' + (test ? 'test' : result ? 'result' : 'update') + '((')
      if (pause) {
        insert(node.start, hook + '.resume(')
        insert(child.start, hook + '.pause((')
      }
      if (debug && (type === 'CatchClause' && field === 'body' || field === 'finalizer')) {
        insert(child.start + 1, hook + '.recover(typeof ' + context + '==="undefined"?null:' + context + ');')
      }
      walk(child, ctx, node, field)
      if (test || result || update) insert(child.end, '),' + meta(result ? node : child, ctx, test && loop && type !== 'DoWhileStatement' ? 'test' : '') + ')')
      if (pause) insert(child.end, '),' + context + ',' + meta(node, ctx) + '),' + context + ',' + meta(node, ctx) + ')')
      if (isBody && child.type !== 'BlockStatement') insert(child.end, '}')
    }
    if (type === 'VariableDeclaration' && !inHeader) after(record(node, ctx, 'declare'))
    if (type === 'ExpressionStatement' && !node.directive) after(record(node, ctx, 'execute'))
    if (block) after('}')
  }
  walk(ast, { names: new Set(), loops: [] })
  let code = '', last = 0
  for (const [i, insertions] of [...edits].sort((a, b) => a[0] - b[0])) {
    code += source.slice(last, i) + insertions
    last = i
  }
  return { code: code + source.slice(last), hook }
}
