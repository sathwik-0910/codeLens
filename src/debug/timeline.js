// Derive counts from visits that really happened. A loop's final false check
// belongs to the line trace but is not another iteration.
export function timeline(frames) {
  const groups = [],
    byStep = [],
    calls = []
  for (const [step, frame] of frames.entries()) {
    const depth = frame.calls.length
    calls.length = depth + 1
    if (!calls[depth] || frame.action === 'call') calls[depth] = new Map()
    const active = calls[depth]
    const { scope = [], phase, action } = frame
    for (const id of active.keys()) if (!scope.includes(id)) active.delete(id)
    const id = scope.at(-1)
    if (phase === 'test' || phase === 'begin') {
      if (!active.has(id)) {
        const group = { line: frame.line, starts: [], end: null }
        active.set(id, group)
        groups.push(group)
      }
      if (phase === 'begin' || action === 'true') {
        active.get(id).starts.push(step)
        // Nested loops restart on each new visit of the outer body.
        for (const key of active.keys()) if (scope.indexOf(key) > scope.indexOf(id)) active.delete(key)
      }
    }
    const group = active.get(id)
    if (group) {
      const exit = (phase === 'test' || phase === 'after') && action === 'false'
      byStep[step] = { group, iteration: group.starts.length, exit }
      if (exit) {
        group.end = step
        active.delete(id)
      }
    }
  }
  return { groups, byStep }
}

// Input hints are advisory. The Java program still determines how many
// tokens are consumed, including paths where no input is needed.
export function inputHint(source) {
  const cleaned = source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, ' ')
  if (!/\bSystem\s*\.\s*in\b/.test(cleaned)) return null
  const code = cleaned.replace(/\s+/g, '')
  const reads = [...code.matchAll(/\.next(Int|Long|Line|Short|Double|Float|Byte|Boolean)?\(/g)]
  const count = reads.length
  const integer = reads.every((m) => /^(Int|Long|Short|Byte)$/.test(m[1]))
  // Two consecutive next() reads consume two whitespace-separated tokens.
  // Keep the hint advisory, so optional input never prevents execution.
  if (count === 2 && /String[\w$]+=([\w$]+)\.next\(\);String[\w$]+=\1\.next\(\);/.test(code))
    return { label: '2 strings', count, example: 'abcde abfce' }
  if (count === 1 && integer) {
    const before = code.slice(0, reads[0].index)
    const header = before.match(
      /for\((?:int|long|var)?([$\w]+)=0;\1<(\d+|[$\w]+\.length);(?:\1\+\+|\+\+\1)\)\{?[^;{}]*$/,
    )
    if (header) {
      let amount = Number(header[2])
      if (!Number.isFinite(amount)) {
        const name = header[2].split('.')[0]
        const decl = [...before.matchAll(/([\w$]+)=new\w+\[(\d+)\]/g)].find((m) => m[1].endsWith(name))
        amount = Number(decl?.[2])
      }
      if (amount > 0 && amount < 100000)
        return { label: amount + ' integer' + (amount === 1 ? '' : 's'), count: amount }
    }
  }
  return { label: count && integer ? 'Integers separated by spaces or lines' : 'Text for System.in' }
}

export function inputError(error, hint, input) {
  if (!hint || !error) return error
  if (
    /no token available|NoSuchElementException|no line found|no more tokens|input exhausted/i.test(error)
  ) {
    const supplied = input.trim() ? input.trim().split(/\s+/).length : 0
    if (hint.count && supplied < hint.count)
      return (
        'Waiting for input. Enter ' +
        hint.label +
        ' in Input (' +
        supplied +
          ' provided).' +
          (hint.example ? ' Try "' + hint.example + '".' : '') +
          ' Then run again.'
      )
    return 'The program needs more input. Add the next value in Input and run again.'
  }
  if (/inputmismatch|invalid (number|integer)|not a valid (number|integer)/i.test(error))
    return 'The next input has the wrong type. Check the values in Input and run again.'
  return error
}
