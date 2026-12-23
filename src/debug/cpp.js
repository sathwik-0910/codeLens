import { parser } from '@lezer/cpp'

function children(node) {
  const result = []
  for (let c = node.firstChild; c; c = c.nextSibling)
    if (!/Comment$/.test(c.name)) result.push(c)
  return result
}

// Use syntax nodes for probe placement. Every expression in the original
// program still runs once, including a loop's final false check.
export function instrumentCpp(source, recorder, token, c = false) {
  const edits = new Map(), sites = []
  const structs = new Map(), globals = new Map()
  const text = n => source.slice(n.from, n.to)
  const readers = new Map()
  const branch = /^(?:(?:left|right)(?:_?(?:child|node|ptr))?|[lr]_?child)$/i
  // Emit a typed C reader after the complete declaration. Only same-type
  // links to live allocations can be expanded. Other pointers stay opaque.
  function rememberStruct(node) {
    const spec = node.getChild('StructSpecifier') || node
    const fields = spec.getChild('FieldDeclarationList')
    if (!fields) return
    const keys = [], links = new Set()
    for (const field of fields.getChildren('FieldDeclaration')) {
      if (/\bvolatile\b|:/.test(text(field))) continue
      for (const part of children(field)) {
        const key = part.name === 'FieldIdentifier' ? part : part.name === 'PointerDeclarator' && part.getChild('FieldIdentifier')
        if (key && /^[a-zA-Z_]\w*$/.test(text(key))) {
          keys.push(text(key))
          if (part.name === 'PointerDeclarator' && branch.test(text(key))) links.add(text(key))
        }
      }
    }
    const tag = spec.getChild('TypeIdentifier')
    if (tag) structs.set('struct ' + text(tag), keys)
    const alias = node.name === 'TypeDefinition' && node.getChild('TypeIdentifier')
    if (alias) structs.set(text(alias), keys)
    if (!links.size || !(tag || alias)) return
    const type = tag ? 'struct ' + text(tag) : text(alias)
    const reader = '__cl_tree_' + readers.size
    readers.set(type, reader)
    if (alias) readers.set(text(alias), reader)
    const emit = keys.map((key, i) => {
      const read = links.has(key)
        ? 'if(__builtin_types_compatible_p(__typeof__(p->'+key+'),'+type+' *))'+
          reader+'((const '+type+' *)p->'+key+');else __cl_pointer(&p->'+key+');'
        : cValue('p->'+key, 0)
      return '__cl_write("'+(i ? ',' : '')+'\\"'+key+'\\":");'+read
    }).join('')
    insert(node.to, ';static void '+reader+'(const '+type+' *p){'+
      'if(__cl_budget<=0||!__cl_visit(p,sizeof(*p))){__cl_pointer(&p);return;}'+
      '__cl_write("{\\"addr\\":\\"0x%lx\\",\\"fields\\":{",(unsigned long)p);'+emit+'__cl_write("}}");}')
  }
  function insert(pos, code) { edits.set(pos, (edits.get(pos) || '') + code) }
  function declare(node, env) {
    const parts = children(node)
    const type = parts.find(p => /Type$|TypeIdentifier$|^auto$|^StructSpecifier$/.test(p.name))
    if (!type) return
    for (const part of parts) {
      if (!/^(?:InitDeclarator|Identifier|ReferenceDeclarator|ArrayDeclarator)$/.test(part.name) &&
          part.name !== 'PointerDeclarator') continue
      const name = text(part).match(/^[*&\s]*([a-zA-Z_]\w*)/)?.[1]
      if (!name) continue
      // Avoid inspecting uninitialized primitive storage.
      const ready = part.name === 'InitDeclarator' || node.name === 'ParameterDeclaration' ||
        (/^(?:TemplateType|QualifiedIdentifier)$/.test(type.name) || /^(?:std::)?string$/.test(text(type)))
      const dimensions = text(part).slice(text(part).indexOf(name) + name.length).match(/^(?:\s*\[[^\]]*\])+/)?.[0] || ''
      const pointer = text(part).startsWith('*') || (dimensions && node.name === 'ParameterDeclaration')
      const rank = c && !pointer ? (dimensions.match(/\[/g) || []).length : 0
      if (c && /\b(?:volatile|register)\b/.test(text(node))) continue
      const fields = c && !pointer && !rank && structs.get(text(type))
      const reader = c && pointer && !dimensions && !/^\*\s*\*/.test(text(part)) && readers.get(text(type))
      env.set(name, { type: text(type) + (pointer ? '*' : dimensions), rank, fields, reader,
        ready: ready || rank > 0 || !!fields || env === globals })
    }
  }
  function cValue(expr, rank) {
    if (!rank) return '__cl_scalar(' + expr + ');'
    const i = '__cl_i' + rank, n = '__cl_n' + rank
    return '{size_t '+n+'=sizeof('+expr+')/sizeof(('+expr+')[0]);__cl_write("[%zu",'+n+');'+
      'for(size_t '+i+'=0;'+i+'<'+n+' && '+i+'<100 && __cl_budget>0;'+i+'++){'+
      '__cl_budget--;__cl_write(",");'+cValue(expr+'['+i+']', rank-1)+'}__cl_write("]");}'
  }
  function cProbe(id, action) {
    const values = sites[id].names.map(([key, v]) => {
      if (v.reader) return v.reader+'('+key+');'
      if (!v.fields) return cValue(key, v.rank)
      return '__cl_write("[\\"0x%lx\\"", (unsigned long)&'+key+');' +
        v.fields.map(field => '__cl_write(",");'+cValue(key+'.'+field, 0)).join('') + '__cl_write("]");'
    }).join('__cl_write(",");')
    return 'if(__cl_begin('+id+','+action+')){'+values+'__cl_end();}'
  }
  function visit(node, env, scope, prefix = '') {
    const parts = children(node)
    function argumentsAt(loc, phase) {
      if (c && /\b(?:s|f)?scanf\s*\(/.test(text(loc))) {
        for (const [, key] of text(loc).matchAll(/&\s*(\w+)/g)) {
          if (env.has(key)) env.set(key, { ...env.get(key), ready: true })
        }
      }
      const vars = [...env].filter(([,v]) => v.ready).slice(-40)
      const id = sites.push({ line: source.slice(0,loc.from).split('\n').length,
        code: text(loc), scope, phase, names: vars }) - 1
      return [id, vars.map(([key]) => ','+key).join('')]
    }
    function probe(action, phase) {
      const [id, args] = argumentsAt(node, phase)
      if (c) return cProbe(id, JSON.stringify(action))
      return '::cl_trace::step('+id+',"'+action+'"'+args+');'
    }
    function condition(expr, phase) {
      if (!expr || expr.name === 'Declaration') return
      const [id, args] = argumentsAt(expr, phase)
      if (c) {
        insert(expr.from, '({ int __cl_result=!!(')
        insert(expr.to, ');'+cProbe(id, '__cl_result?"true":"false"')+'__cl_result; })')
        return
      }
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
      case 'SwitchStatement':
        if (c) body(parts.at(-1))
        break
      case 'CaseStatement':
        if (c) for (const child of parts) visit(child, env, scope)
        break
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
  const syntax = parser.parse(source)
  syntax.iterate({enter(n) {
    if (c && n.node.parent?.name === 'Program') {
      if (n.name === 'StructSpecifier' || n.name === 'TypeDefinition') rememberStruct(n.node)
      if (n.name === 'Declaration') declare(n.node, globals)
    }
    if (n.name !== 'FunctionDefinition') return
    const fn = n.node.getChild('FunctionDeclarator') || n.node.getChild('PointerDeclarator')?.getChild('FunctionDeclarator')
    const block = n.node.getChild('CompoundStatement')
    if (!block || !fn || /\bconst(eval|expr)\b/.test(source.slice(n.from,fn.from))) return false
    const name = text(fn.firstChild)
    const vars = new Map(globals)
    for (const param of fn.getChild('ParameterList')?.getChildren('ParameterDeclaration') || [])
      declare(param, vars)
    let prefix = c ? 'int __cl_guard __attribute__((cleanup(__cl_leave)))=__cl_enter('+JSON.stringify(name)+');'
      : '::cl_trace::Frame cl_frame_guard('+JSON.stringify(name)+');'
    if (name !== 'main') {
      const id = sites.push({line:source.slice(0,fn.from).split('\n').length, code:text(fn), names:[...vars]})-1
      prefix += c ? cProbe(id, '"call"') : '::cl_trace::step('+id+',"call"'+[...vars.keys()].map(k=>','+k).join('')+');'
    }
    visit(block,vars,[],prefix)
    return false
  }})
  // Instrument allocations at the expression itself (including inside a
  // factory function), without evaluating constructor arguments twice.
  if (readers.size || (!c && /\b(?:left|leftChild|left_child|lchild|leftNode|leftPtr)\b/.test(source))) {
    syntax.iterate({enter(n) {
      if (c && n.name === 'CallExpression') {
        const fn = n.node.firstChild
        if (fn?.name === 'Identifier' && /^(malloc|calloc|realloc|free)$/.test(text(fn)))
          insert(fn.from, '__cl_')
      }
      if (!c && n.name === 'NewExpression' && n.node.getChild('TypeIdentifier') &&
          !/[\[\]]/.test(text(n.node))) {
        insert(n.from, '::cl_trace::track(')
        insert(n.to, ')')
      }
      if (!c && n.name === 'DeleteExpression' && !text(n.node).includes('[')) {
        const expr = n.node.lastChild
        insert(expr.from, ' ::cl_trace::forget(')
        insert(expr.to, ')')
      }
    }})
  }
  let code = '', cursor = 0
  for (const [at,edit] of [...edits].sort(([a],[b]) => a-b)) {
    code += source.slice(cursor,at) + edit
    cursor = at
  }
  return { sites, code: recorder.replaceAll('__SW_TOKEN__',token)+'\n#line 1 "main.'+(c?'c':'cpp')+'"\n'+code+source.slice(cursor) }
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
      const heap = [], addresses = new Map()
      // Reserve all identities before resolving links, including back edges,
      // references to later variables, and nodes shared by two parents.
      function reserve(raw, type) {
        if (!raw || typeof raw !== 'object') return
        if (Array.isArray(raw)) {
          for (const child of raw) reserve(child, type)
        } else if (raw.fields && !addresses.has(raw.addr)) {
          const entries = Object.entries(raw.fields)
          addresses.set(raw.addr, heap.push(['object',type,[],entries.length])-1)
          for (const [, child] of entries) reserve(child, type)
        }
      }
      function value(v, type) {
        if (v?.fields) {
          const index = addresses.get(v.addr)
          for (const [key, child] of Object.entries(v.fields))
            heap[index][2].push(key, value(child,type))
          return index
        }
        if (!Array.isArray(v)) return addresses.get(v) ?? String(v)
        const [size,...elements] = v
        const container = type.match(/^(?:std::)?(?:unordered_)?(stack|queue|set|map|list)\s*</)?.[1]
        const kind = container === 'list' ? 'linked' : container || 'array'
        if (kind === 'stack') elements.reverse()
        return heap.push([kind,type,elements.map(x=>value(x,'array')),size])-1
      }
      names.forEach(([,v],i) => {
        reserve(values[i],v.type)
        if (v.fields) addresses.set(values[i][0], heap.push(['object',v.type,[],v.fields.length])-1)
      })
      const vars = names.map(([name,{type,fields}],i) => {
        const raw = values[i]
        if (fields) {
          const index = addresses.get(raw[0])
          fields.forEach((key,j) => heap[index][2].push(key, addresses.get(raw[j+1]) ?? raw[j+1]))
          return {name,type,value:index}
        }
        return {name,type,value:value(raw,type)}
      })
      frames.push({...location,action,calls,vars,heap,outputLength:output.length})
    }
    output += piece.slice(end+1)
  }
  if (frames.length && !limited) frames.at(-1).outputLength = output.length
  return {output, frames, limited}
}
