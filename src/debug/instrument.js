import { parser } from '@lezer/java'

const children = (n) => {
  const result = []
  for (let c = n?.firstChild; c; c = c.nextSibling) result.push(c)
  return result
}
const bodyOf = (n) =>
  n.getChild('ClassBody') ||
  n.getChild('InterfaceBody') ||
  n.getChild('RecordBody') ||
  n.getChild('EnumBody')?.getChild('EnumBodyDeclarations')
const classLike = (n) => /^(Class|Interface|Enum|Record)Declaration$/.test(n.name)
const def = (n) => n?.getChild('Definition')
const methods = (n) => bodyOf(n)?.getChildren('MethodDeclaration') ?? []

// Lezer can end a declaration inside the second dimension of new int[n][m + 1].
// Hide only the later sizes from the parser. Keep every offset and line break
// so probes and the Java compiler still see the original expressions.
function parseJava(code) {
  const tree = parser.parse(code)
  const later = new Set()
  tree.iterate({
    enter(node) {
      if (node.name !== 'ArrayCreationExpression') return
      const dimensions = node.node.getChildren('Dimension')
      if (dimensions.length > 1) later.add(dimensions[1].from)
    },
  })
  if (!later.size) return tree.topNode
  const tokens = /\/\*[\s\S]*?\*\/|\/\/[^\n]*|"""[\s\S]*?"""|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^\s]/g
  let start = 0, depth = 0, nextSize = false, end = 0, masked = ''
  for (const { 0: token, index } of code.matchAll(tokens)) {
    if (token.startsWith('//') || token.startsWith('/*')) continue
    if (!depth && token === '[' && (later.has(index) || nextSize)) {
      start = index + 1
      depth = 1
    } else if (depth && token === '[') depth++
    else if (depth && token === ']' && --depth === 0) {
      masked += code.slice(end, start) + code.slice(start, index).replace(/[^\r\n]/g, ' ')
      end = index
      nextSize = true
      continue
    }
    nextSize = false
  }
  return end ? parser.parse(masked + code.slice(end)).topNode : tree.topNode
}

// All insertions preserve source line numbers, including wrapped single-line bodies.
export function instrument(source, recorder, token, wrapped = false) {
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
  const root = parseJava(parsed)
  const text = (n) => (n ? source.slice(offsets[n.from], offsets[n.to]) : '')
  const line = (n) => parsed.slice(0, n.from).split('\n').length
  const edits = []
  const naked = []
  const insert = (pos, s, end = pos) => edits.push({ pos, end, s })
  const top = children(root).filter(classLike)
  if (!wrapped && !top.length) {
    const prefix = children(root)
      .filter((n) => n.name === 'ImportDeclaration' || n.name === 'PackageDeclaration')
      .at(-1)
    const at = prefix ? offsets[prefix.to] : 0
    const code = source.slice(at)
    const main = /\bstatic\s+void\s+main\s*\(/.test(code)
    const wrapper = ' class Main { ' + (main ? '' : 'public static void main(String[] args){ ')
    return instrument(
      source.slice(0, at) + wrapper + code + '\n' + (main ? '}' : '}}'),
      recorder,
      token,
      true,
    )
  }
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

  if (recorder == null) return { mainClass, plain: apply(naked), sites: [] }

  const vars = (env) =>
    'new Object[]{' +
    [...env]
      .filter(([, v]) => v.ready)
      .map(([k, v]) => JSON.stringify(k) + ',' + JSON.stringify(v.type) + ',' + v.expr)
      .join(',') +
    '}'
  // Probe ids distinguish different statements and loops on the same line.
  // Only the id crosses the Java/JS boundary, so source text is never evaluated as JS.
  const sites = []
  const loops = []
  function site(n, phase = '', expression = n) {
    const code = text(expression).trim()
    return sites.push({ line: line(n), code: code.slice(0, 400), scope: [...loops], phase }) - 1
  }
  const hit = (n, event, env, phase = '') =>
    '__SW.hit(' + site(n, phase) + ',"' + event + '",' + vars(env) + ');'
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
  function condition(n, part, env, phase = '') {
    if (!part || /\binstanceof\b/.test(text(part)) || (phase && /^\(?\s*true\s*\)?$/.test(text(part))))
      return false
    insert(part.from, '(__SW.test(')
    insert(part.to, ',' + site(n, phase, part) + ',' + vars(env) + '))')
    return true
  }

  function lambdaBodies(n) {
    // Only capture the lambda's own scope. Capturing extra outer locals
    // would make Java reject otherwise valid non-final variables.
    if (n.name === 'LambdaExpression') {
      const body = n.getChild('Block')
      if (!body) return
      const args = new Map()
      if (def(n)) bind(args, n, true)
      for (const p of children(n.getChild('FormalParameters')).filter((p) =>
        p.name.endsWith('Parameter'),
      ))
        bind(args, p, true)
      insert(body.from + 1, '__SW.enter("lambda");try{' + hit(n, 'call', args))
      children(body).forEach((s) => statement(s, args))
      insert(body.to - 1, '}finally{__SW.exit();}')
      return
    }
    if (n.name !== 'ClassBody') children(n).forEach(lambdaBodies)
  }
  function statement(n, env) {
    const kids = children(n).filter((c) => !c.name.endsWith('Comment'))
    switch (n.name) {
      case 'LocalVariableDeclaration':
        lambdaBodies(n)
        bind(env, n)
        insert(n.to, hit(n, 'declare', env))
        break
      case 'ExpressionStatement': {
        lambdaBodies(n)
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
        condition(n, n.getChild('ParenthesizedExpression'), env)
        for (const s of kids.filter((c) => c.name === 'Block' || c.name.endsWith('Statement')))
          block(s, env)
        break
      case 'WhileStatement':
      case 'DoStatement': {
        loops.push(n.from)
        const part = n.getChild('ParenthesizedExpression')
        const after = n.name === 'DoStatement'
        const checked = condition(after ? part : n, part, env, after ? 'after' : 'test')
        const body = kids.find((c) => c.name === 'Block' || c.name.endsWith('Statement'))
        block(body, env, after || !checked ? hit(n, 'loop', env, 'begin') : '')
        loops.pop()
        break
      }
      case 'ForStatement':
      case 'EnhancedForStatement': {
        const spec = n.getChild('ForSpec')
        if (!spec) break
        loops.push(n.from)
        const local = new Map(env)
        const decl = spec.getChild('LocalVariableDeclaration')
        if (decl) bind(local, decl)
        if (def(spec)) bind(local, spec, true)
        const parts = children(spec).filter((c) => !c.name.endsWith('Comment'))
        const init = parts.findIndex((c) => c.name === ';' || c.name === 'LocalVariableDeclaration')
        const test = init !== -1 ? parts[init + 1] : null
        const checked = test && test.name !== ';' && condition(n, test, local, 'test')
        block(kids.at(-1), local, checked ? '' : hit(n, 'loop', local, 'begin'))
        loops.pop()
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
    if (cls.name === 'RecordDeclaration') {
      for (const arg of cls.getChild('RecordHeader')?.getChildren('RecordComponent') || [])
        bind(fields, arg, true)
    }
    if (fields.size && (cls.name === 'ClassDeclaration' || cls.name === 'RecordDeclaration')) {
      const head = parsed.slice(cls.from, body.from)
      const at = head.match(/\bpermits\b/)?.index ?? head.length
      insert(cls.from + at, (/\bimplements\b/.test(head) ? ',' : ' implements ') + ' __SWView ')
      const values = [...fields.keys()].map((k) => JSON.stringify(k) + ',this.' + k)
      insert(body.to - 1, ' public Object[] __swRead(){return new Object[]{' + values.join(',') + '};}')
    }
    for (const method of [...methods(cls), ...body.getChildren('ConstructorDeclaration')]) {
      const b = method.getChild('Block') || method.getChild('ConstructorBody')
      if (!b) continue
      const fn = text(def(method))
      const env = new Map(statics)
      if (!/\bstatic\b/.test(text(method.getChild('Modifiers')))) {
        env.set('this', { type: text(def(cls)), expr: 'this', ready: true })
        // Expose instance arrays and collections even when there is no local alias.
        if (method.name !== 'ConstructorDeclaration')
          for (const [key, field] of fields) {
            env.set(key, { ...field, expr: 'this.' + key })
          }
      }
      const params = method.getChild('FormalParameters')
      for (const arg of children(params).filter((c) => c.name.endsWith('Parameter'))) {
        if (fn !== 'main' || text(def(arg)) !== 'args') bind(env, arg, true)
      }
      insert(
        b.getChild('ExplicitConstructorInvocation')?.to ?? b.from + 1,
        '__SW.enter("' + fn + '");try{' + (fn === 'main' ? '' : hit(method, 'call', env)),
      )
      children(b).forEach((s) => statement(s, env))
      insert(b.to - 1, '}finally{__SW.exit();}')
    }
    children(body).filter(classLike).forEach(visitClass)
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
  return { mainClass, sites, plain: apply(naked), debug: apply([...naked, ...edits]) + '\n' + runtime }
}

export function decode(stdout, token, sites = []) {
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
      const [id, action, calls, variables, heap] = JSON.parse(data)
      const location = sites[id] || { line: id }
      const vars = variables.map(([name, type, value]) => ({ name, type, value }))
      frames.push({ ...location, action, calls, vars, heap, outputLength: output.length })
    }
    output += chunk.slice(end + 1)
  }
  if (frames.length && !limited) frames.at(-1).outputLength = output.length
  return { output, frames, limited }
}
