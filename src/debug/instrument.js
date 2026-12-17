import { parser } from '@lezer/java'

const children = (n) => {
  const result = []
  for (let c = n?.firstChild; c; c = c.nextSibling) result.push(c)
  return result
}
const bodyOf = (n) => n.getChild('ClassBody')
const def = (n) => n?.getChild('Definition')
const methods = (n) => bodyOf(n)?.getChildren('MethodDeclaration') ?? []

// All insertions preserve source line numbers, including wrapped single-line bodies.
export function instrument(source, recorder, token) {
  // Lezer tokenizes adjacent generic closers as shift operators in declarations.
  // Separate them for parsing only. Compile the original text, including real shifts.
  const offsets = []
  let parsed = ''
  for (let i = 0; i < source.length; i++) {
    if (source[i] === '>' && source[i - 1] === '>') {
      offsets.push(i)
      parsed += ' '
    }
    offsets.push(i)
    parsed += source[i]
  }
  offsets.push(source.length)
  const root = parser.parse(parsed).topNode
  const text = (n) => (n ? source.slice(offsets[n.from], offsets[n.to]) : '')
  const line = (n) => parsed.slice(0, n.from).split('\n').length
  const edits = []
  const naked = []
  const insert = (pos, s, end = pos) => edits.push({ pos, end, s })
  const top = root.getChildren('ClassDeclaration')
  const primary = top.find((c) => methods(c).some((m) => text(def(m)) === 'main')) || top[0]
  const pkg = text(root.getChild('PackageDeclaration')).replace(/^package\s+|;$/g, '')
  const name = text(def(primary)) || 'Main'
  const mainClass = (pkg ? pkg + '.' : '') + name
  for (const c of top) {
    if (text(def(c)) === 'Main') continue
    const keyword = c.getChild('Modifiers')?.getChild('public')
    if (keyword) naked.push({ pos: keyword.from, end: keyword.to, s: '' })
  }
  function apply(changes) {
    let out = source
    for (const edit of [...changes].reverse().sort((a, b) => b.pos - a.pos))
      out = out.slice(0, offsets[edit.pos]) + edit.s + out.slice(offsets[edit.end])
    return out
  }

  const vars = (env) =>
    'new Object[]{' +
    [...env]
      .filter(([, v]) => v.ready)
      .map(([k, v]) => JSON.stringify(k) + ',' + JSON.stringify(v.type) + ',' + v.expr)
      .join(',') +
    '}'
  const hit = (n, event, env) => '__SW.hit(' + line(n) + ',"' + event + '",' + vars(env) + ');'
  function bind(env, decl, all = false) {
    const ds = decl.getChildren('VariableDeclarator')
    const typeNode = children(decl).find((c) =>
      /^(ArrayType|PrimitiveType|GenericType|TypeName|ScopedTypeName|var)$/.test(c.name),
    )
    const type = text(typeNode).replace(/\s+/g, ' ') || 'var'
    for (const d of ds.length ? ds : [decl]) {
      const key = text(def(d))
      if (key && key !== '_') env.set(key, { type, expr: key, ready: all || !!d.getChild('AssignOp') })
    }
  }
  function block(node, env, prefix = '') {
    if (!node) return
    if (node.name === 'Block') {
      insert(node.from + 1, prefix)
      const scope = new Map(env)
      children(node).forEach((s) => statement(s, scope))
    } else {
      insert(node.from, '{' + prefix)
      statement(node, new Map(env))
      insert(node.to, '}')
    }
  }
  function condition(n, part, env) {
    if (!part || /\binstanceof\b/.test(text(part))) return
    insert(part.from, '(__SW.test(')
    insert(part.to, ',' + line(n) + ',' + vars(env) + '))')
  }

  function statement(n, env) {
    const kids = children(n).filter((c) => !c.name.endsWith('Comment'))
    switch (n.name) {
      case 'LocalVariableDeclaration':
        bind(env, n)
        insert(n.to, hit(n, 'declare', env))
        break
      case 'ExpressionStatement': {
        const lhs = n.getChild('AssignmentExpression')?.firstChild
        if (lhs?.name === 'Identifier' && env.has(text(lhs))) {
          const key = text(lhs)
          env.set(key, { ...env.get(key), ready: true })
        }
        insert(n.to, hit(n, 'execute', env))
        break
      }
      case 'ThrowStatement':
      case 'ContinueStatement':
      case 'BreakStatement':
      case 'ReturnStatement':
        insert(n.from, hit(n, n.name.replace('Statement', '').toLowerCase(), env))
        break
      case 'IfStatement':
      case 'WhileStatement':
      case 'DoStatement':
        condition(n, n.getChild('ParenthesizedExpression'), env)
        for (const s of kids.filter((c) => c.name === 'Block' || c.name.endsWith('Statement')))
          block(s, env)
        break
      case 'ForStatement':
      case 'EnhancedForStatement': {
        const spec = n.getChild('ForSpec')
        if (!spec) break
        const local = new Map(env)
        const decl = spec.getChild('LocalVariableDeclaration')
        if (decl) bind(local, decl)
        if (def(spec)) bind(local, spec, true)
        const parts = children(spec).filter((c) => !c.name.endsWith('Comment'))
        const init = parts.findIndex((c) => c.name === ';' || c.name === 'LocalVariableDeclaration')
        const test = init !== -1 ? parts[init + 1] : null
        if (test && test.name !== ';') condition(n, test, local)
        block(kids.at(-1), local, !test || test.name === ';' ? hit(n, 'loop', local) : '')
        break
      }
      case 'Block':
        block(n, env)
        break
      case 'TryStatement':
      case 'TryWithResourcesStatement':
      case 'SynchronizedStatement':
        for (const part of kids) {
          if (part.name === 'Block') block(part, env)
          else if (part.name === 'CatchClause' || part.name === 'FinallyClause') {
            const scope = new Map(env)
            const param = part.getChild('CatchFormalParameter')
            if (param) bind(scope, param, true)
            block(part.getChild('Block'), scope)
          }
        }
        break
      case 'SwitchStatement':
      case 'SwitchExpression': {
        insert(n.from, hit(n, 'switch', env))
        const walk = (s) => {
          if (s.name === 'Block') block(s, env)
          else if (s.name === 'SwitchBlock' || s.name === 'SwitchBlockStatementGroup')
            children(s).forEach(walk)
          else if (s.name === 'SwitchRule') {
            const b = s.getChild('Block')
            if (b) block(b, env)
          } else statement(s, new Map(env))
        }
        const b = n.getChild('SwitchBlock')
        if (b) walk(b)
        break
      }
    }
  }
  function visitClass(cls) {
    const body = bodyOf(cls)
    if (!body) return
    const fields = new Map(),
      statics = new Map()
    for (const f of body.getChildren('FieldDeclaration')) {
      bind(/\bstatic\b/.test(text(f.getChild('Modifiers'))) ? statics : fields, f, true)
    }
    // Read user-defined object fields from inside their own class, including private fields.
    if (fields.size) {
      const head = parsed.slice(cls.from, body.from)
      const at = head.match(/\bpermits\b/)?.index ?? head.length
      insert(cls.from + at, (/\bimplements\b/.test(head) ? ',' : ' implements ') + ' __SWView ')
      const values = [...fields.keys()].map((k) => JSON.stringify(k) + ',this.' + k)
      insert(body.to - 1, ' public Object[] __swRead(){return new Object[]{' + values.join(',') + '};}')
    }
    for (const method of methods(cls)) {
      const b = method.getChild('Block')
      if (!b) continue
      const fn = text(def(method))
      const env = new Map(statics)
      if (!/\bstatic\b/.test(text(method.getChild('Modifiers')))) {
        env.set('this', { type: text(def(cls)), expr: 'this', ready: true })
      }
      const params = method.getChild('FormalParameters')
      for (const arg of children(params).filter((c) => c.name.endsWith('Parameter'))) {
        if (fn !== 'main' || text(def(arg)) !== 'args') bind(env, arg, true)
      }
      insert(
        b.from + 1,
        '__SW.enter("' + fn + '");try{' + (fn === 'main' ? '' : hit(method, 'call', env)),
      )
      children(b).forEach((s) => statement(s, env))
      insert(b.to - 1, '}finally{__SW.exit();}')
    }
    body.getChildren('ClassDeclaration').forEach(visitClass)
  }
  top.forEach(visitClass)
  const arrayReaders = ['int', 'long', 'byte', 'short', 'float', 'double', 'boolean', 'char']
    .map(
      (type) =>
        'else if(obj instanceof ' +
        type +
        '[] a){begin("array",name);size=a.length;' +
        "for(int i=0;i<size && i<100 && budget>0;i++){if(i>0)b.append(',');value(a[i]);}}",
    )
    .join('\n')
  const runtime = recorder
    .replace('/* PRIMITIVE_ARRAYS */', arrayReaders)
    .replaceAll('__SW_TOKEN__', token)
  return { mainClass, plain: apply(naked), debug: apply([...naked, ...edits]) + '\n' + runtime }
}

export function decode(stdout, token) {
  const [start, ...chunks] = stdout.split(token)
  let output = start,
    limited = false
  const frames = []
  for (const chunk of chunks) {
    const end = chunk.indexOf('\n')
    if (end < 0) {
      limited = true
      break
    } // Worker stopped in the middle of a snapshot.
    const data = chunk.slice(0, end).trim()
    if (data === 'limit') limited = true
    else {
      const [line, action, calls, variables, heap] = JSON.parse(data)
      const vars = variables.map(([name, type, value]) => ({ name, type, value }))
      frames.push({ line, action, calls, vars, heap, outputLength: output.length })
    }
    output += chunk.slice(end + 1)
  }
  if (frames.length && !limited) frames.at(-1).outputLength = output.length
  return { output, frames, limited }
}
