import { parser } from '@lezer/cpp'

function children(node) {
  const result = []
  for (let c = node.firstChild; c; c = c.nextSibling)
    if (!/Comment$/.test(c.name)) result.push(c)
  return result
}

// Use syntax nodes for probe placement. Every expression in the original
// program still runs once, including a loop's final false check.
export function instrumentCpp(source, recorder, token) {
  const edits = new Map(), sites = []
  const text = n => source.slice(n.from, n.to)
  function insert(pos, code) { edits.set(pos, (edits.get(pos) || '') + code) }
  function declare(node, env) {
    const parts = children(node)
    const type = parts.find(p => /Type$|TypeIdentifier$|^auto$/.test(p.name))
    if (!type) return
    for (const part of parts) {
      if (!/^(?:InitDeclarator|Identifier|ReferenceDeclarator|ArrayDeclarator)$/.test(part.name)) continue
      const name = text(part).match(/^[&\s]*([a-zA-Z_]\w*)/)?.[1]
      if (!name) continue
      // Avoid inspecting uninitialized primitive storage.
      const ready = part.name === 'InitDeclarator' || node.name === 'ParameterDeclaration' ||
        (/^(?:TemplateType|QualifiedIdentifier)$/.test(type.name) || /^(?:std::)?string$/.test(text(type)))
      const dimensions = text(part).slice(name.length).match(/^(?:\s*\[[^\]]*\])+/)?.[0] || ''
      env.set(name, { type: text(type) + dimensions, ready })
    }
  }
  function visit(node, env, scope, prefix = '') {
    const parts = children(node)
    function argumentsAt(loc, phase) {
      const vars = [...env].filter(([,v]) => v.ready).slice(-40)
      const id = sites.push({ line: source.slice(0,loc.from).split('\n').length,
        code: text(loc), scope, phase, names: vars }) - 1
      return [id, vars.map(([key]) => ','+key).join('')]
    }
    function probe(action, phase) {
      const [id, args] = argumentsAt(node, phase)
      return '::cl_trace::step('+id+',"'+action+'"'+args+');'
    }
    function condition(expr, phase) {
      if (!expr || expr.name === 'Declaration') return
      const [id, args] = argumentsAt(expr, phase)
      insert(expr.from, '::cl_trace::test(static_cast<bool>((')
      insert(expr.to, ')),'+id+args+')')
    }
    function body(n, before = '') {
      if (!n) return
      if (n.name === 'CompoundStatement') visit(n, new Map(env), scope, before)
      else {
        insert(n.from, '{'+before)
        visit(n, new Map(env), scope)
        insert(n.to, '}')
      }
    }
    switch (node.name) {
      case 'CompoundStatement':
        insert(node.from + 1, prefix)
        for (const child of parts) visit(child, env, scope)
        break
      case 'Declaration':
        declare(node, env)
        insert(node.to, probe('declare'))
        break
      case 'ExpressionStatement':
        for (const [key, v] of env) {
          if (!v.ready && new RegExp('(?:^\\s*'+key+'\\s*=(?!=)|>>\\s*'+key+'\\b)').test(text(node)))
            env.set(key, { ...v, ready: true })
        }
        insert(node.to, probe('step'))
        break
      case 'ReturnStatement':
      case 'ContinueStatement':
      case 'BreakStatement':
        insert(node.from, probe(parts[0].name))
        break
      case 'ForStatement':
      case 'ForRangeLoop': {
        scope = [...scope, node.from]
        env = new Map(env)
        const close = parts.findIndex(p => p.name === ')')
        const header = parts.slice(2, close)
        if (node.name === 'ForRangeLoop') {
          const name = text(header.at(-2)).match(/\w+$/)?.[0]
          if (name) env.set(name, {type:'auto', ready:true})
          body(parts.at(-1), probe('loop', 'begin'))
        } else {
          const init = header.find(p => p.name === 'Declaration')
          if (init) declare(init, env)
          const between = header.find(p => p !== init &&
            source.slice(parts[1].to, p.from).split(';').length === 2)
          condition(between, 'test')
          body(parts.at(-1), between ? '' : probe('loop', 'begin'))
        }
        break
      }
      case 'DoStatement': {
        scope = [...scope, node.from]
        body(parts[1], probe('loop', 'begin'))
        const check = parts.find(p => p.name === 'ParenthesizedExpression')
        if (check) condition(children(check)[1], 'after')
        break
      }
      case 'IfStatement':
      case 'WhileStatement': {
        const loop = node.name === 'WhileStatement'
        if (loop) scope = [...scope, node.from]
        const clause = parts.findIndex(p => p.name === 'ConditionClause')
        if (clause < 0) return
        condition(children(parts[clause])[1], loop ? 'test' : undefined)
        body(parts[clause+1])
        if (!loop && parts[clause+2]?.name === 'else') body(parts[clause+3])
        break
      }
    }
  }
  parser.parse(source).iterate({enter(n) {
    if (n.name !== 'FunctionDefinition') return
    const fn = n.node.getChild('FunctionDeclarator')
    const block = n.node.getChild('CompoundStatement')
    if (!block || !fn || /\bconst(eval|expr)\b/.test(source.slice(n.from,fn.from))) return false
    const name = text(fn.firstChild)
    const vars = new Map()
    for (const param of fn.getChild('ParameterList')?.getChildren('ParameterDeclaration') || [])
      declare(param, vars)
    let prefix = '::cl_trace::Frame cl_frame_guard('+JSON.stringify(name)+');'
    if (name !== 'main') {
      const id = sites.push({line:source.slice(0,fn.from).split('\n').length, code:text(fn), names:[...vars]})-1
      prefix += '::cl_trace::step('+id+',"call"'+[...vars.keys()].map(k=>','+k).join('')+');'
    }
    visit(block,vars,[],prefix)
    return false
  }})
  let code = '', cursor = 0
  for (const [at,edit] of [...edits].sort(([a],[b]) => a-b)) {
    code += source.slice(cursor,at) + edit
    cursor = at
  }
  return { sites, code: recorder.replaceAll('__SW_TOKEN__',token)+'\n#line 1 "main.cpp"\n'+code+source.slice(cursor) }
}

export function decodeCpp(stream, token, sites) {
  const [start,...pieces] = stream.split(token)
  const frames = []
  let output = start, limited = false
  for (const piece of pieces) {
    const end = piece.indexOf('\n')
    if (end < 0) { limited = true; break }
    const record = piece.slice(0,end)
    if (record === 'limit') limited = true
    else {
      const [id,action,calls,values] = JSON.parse(record)
      const { names,...location } = sites[id]
      const heap = []
      function value(v, type) {
        if (!Array.isArray(v)) return String(v)
        const [size,...elements] = v
        const container = type.match(/^(?:std::)?(?:unordered_)?(stack|queue|set|map|list)\s*</)?.[1]
        const kind = container === 'list' ? 'linked' : container || 'array'
        if (kind === 'stack') elements.reverse()
        return heap.push([kind,type,elements.map(x=>value(x,'array')),size])-1
      }
      const vars = names.map(([name,{type}],i) => ({name,type,value:value(values[i],type)}))
      frames.push({...location,action,calls,vars,heap,outputLength:output.length})
    }
    output += piece.slice(end+1)
  }
  if (frames.length && !limited) frames.at(-1).outputLength = output.length
  return {output, frames, limited}
}
