import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { examples } from '../src/examples.js'
import { substring } from './coverage.js'
import { instrument, decode } from '../src/debug/instrument.js'
import { timeline, inputHint, inputError } from '../src/debug/timeline.js'
import { pick, diagramKind, network, chain, label, summary } from '../src/debug/model.js'
const samples = JSON.parse(readFileSync('src/samples.json', 'utf8'))

test('matrix dimensions stay intact in the debugger, including computed and nested sizes', () => {
  const { debug, sites } = instrument(substring.source, '', '')
  assert.ok(debug.includes('new int[n + 1][m + 1];__SW.hit('))
  assert.deepEqual(sites.filter(s => s.line === 13).map(s => s.code),
    ['int[][] dp = new int[n + 1][m + 1];'])
  assert.equal(sites.at(-1).line, 35)
  const declaration = 'int[][][] a = new int[n][widths[i] + 1] /* ] */\n [Math.max(1, n)];'
  const nested = instrument(declaration + '\na[0][0][0] = 1;', '', '')
  assert.ok(nested.debug.includes(declaration + '__SW.hit('))
  assert.equal(nested.sites[1].line, 3)
  assert.equal(nested.sites[1].code, 'a[0][0][0] = 1;')
})
test('consecutive scanner reads explain missing text tokens', () => {
  const hint = inputHint(substring.source)
  assert.equal(hint.count, 2)
  assert.match(inputError('No token available', hint, ''), /2 strings.*0 provided.*abcde abfce/)
  assert.match(inputError('No token available', hint, 'abcde'), /1 provided/)
})

test('scanner hint recognizes a fixed count and ignores strings or comments', () => {
  assert.equal(inputHint('// System.in\nSystem.out.print("System.in");'), null)
  const code =
    'int []a=new int[5]; Scanner in=new Scanner(System.in); for(int pos=0;pos<a.length;pos++){a[pos]=in.nextInt();}'
  const hint = inputHint(code)
  assert.equal(hint.count, 5)
  assert.match(inputError('No token available', hint, '1 2'), /5 integers.*2 provided/)
  assert.equal(inputError('syntax error', hint, ''), 'syntax error')
})
test('separate loop entries from the last failed condition', () => {
  const { groups, byStep } = timeline(samples.array.frames)
  assert.equal(groups.length, 1)
  assert.deepEqual(groups[0].starts, [2, 5, 8, 11, 14])
  assert.equal(byStep[7].iteration, 2)
  assert.equal(byStep[17].exit, true)
  assert.equal(byStep[17].iteration, 5)
})
test('two loops on one line get independent counts', () => {
  const step = (id, action) => ({ scope: [id], phase: 'test', line: 6, action, calls: ['main'] })
  const data = timeline([
    step(2, 'true'),
    step(2, 'false'),
    step(9, 'true'),
    step(9, 'true'),
    step(9, 'false'),
  ])
  assert.deepEqual(
    data.groups.map((g) => g.starts.length),
    [1, 2],
  )
})

test('each saved lesson matches its current source and input', () => {
  for (const { source, input, id, preview } of examples) {
    const data = samples[id]
    assert.equal(data.source, source)
    assert.equal(data.input, input)
    assert.ok(data.frames.length >= (preview ?? 1))
    let end = 0
    for (const frame of data.frames) {
      assert.ok(frame.line >= 1 && frame.line <= source.split('\n').length)
      assert.ok(frame.outputLength >= end && frame.outputLength <= data.output.length)
      end = frame.outputLength
    }
  }
})
test('stack push, peek, pop and output stay synchronized', () => {
  const { frames, output } = samples.stack
  const value = (f) => summary(f, pick(f).value)
  assert.equal(value(frames[0]), '[]')
  assert.equal(value(frames[3]), '[10, 20, 30]')
  assert.equal(frames[4].vars[1].value, '30')
  assert.equal(output.slice(0, frames[5].outputLength), 'Top: 30\n')
  assert.equal(value(frames[6]), '[10, 20]')
  assert.equal(frames[6].vars[2].value, '30')
})
test('arrays, collections, linked lists and reading variables', () => {
  for (const [key, mode] of Object.entries({
    array: 'array',
    linked: 'linked',
    queue: 'queue',
    map: 'map',
    matrix: 'matrix',
    variables: 'value',
  })) {
    const f = samples[key].frames.at(-1)
    assert.equal(diagramKind(f, pick(f)), mode)
  }
  assert.equal(samples.array.frames.at(-1).vars.find((v) => v.name === 'sum').value, '27')
  assert.equal(samples.variables.output, 'Alex is 21\nAdult\n')
  assert.deepEqual(samples.matrix.frames.at(-1).heap[3][2], ['7', '8', '90'])
})
test('custom node references, graph adjacency lists and cycles', () => {
  const f = samples.tree.frames.at(-1)
  const tree = network(f, pick(f).value, 'tree')
  assert.deepEqual(
    tree.nodes.map((n) => n.value),
    ['8', '3', '10', '1', '7', '14'],
  )
  assert.equal(tree.edges.length, 5)
  const g = samples.graph.frames.at(-1)
  const graph = network(g, pick(g).value, 'graph')
  assert.equal(graph.nodes.length, 5)
  assert.equal(graph.edges.length, 7)
  assert.ok(graph.edges.some(({ a, b }) => a === 4 && b === 0))
  const cyclic = { heap: [['object', 'Node', ['data', '42', 'next', 0], 2]] }
  assert.deepEqual(chain(cyclic, 0), { values: ['42'], cycle: 0 })
  assert.equal(network(cyclic, 0, 'nodes').nodes.length, 1)
  assert.equal(label(cyclic, null), 'null')
})
test('recursion records depth and restores main', () => {
  const { frames, output } = samples.recursion
  assert.equal(Math.max(...frames.map((f) => f.calls.length)), 6)
  assert.deepEqual(frames.at(-1).calls, ['main'])
  assert.equal(output, '120\n')
})
test('nested type closers do not change shift operations or strings', () => {
  const src =
    'class A {public static void main(String[] args){Map<String,List<Integer>> g=new HashMap<>();int x=8>>1;System.out.println(">>"+x);}}'
  const { plain, debug, mainClass } = instrument(src, '', 'token')
  assert.equal(plain, src)
  assert.equal(mainClass, 'A')
  assert.ok(debug.includes('"g","Map<String,List<Integer>>",g'))
  assert.ok(debug.includes('8>>1'))
  assert.ok(debug.includes('">>"'))
})
test('unbuffered program output can share a line with a probe', () => {
  const { frames, output, limited } = decode(
    'hi#probe[3,"execute",["main"],[],[]]\nThere\n#probelimit\nmore\n',
    '#probe',
  )
  assert.equal(output, 'hiThere\nmore\n')
  assert.equal(frames[0].outputLength, 2)
  assert.equal(limited, true)
})
test('custom objects summarize their fields clearly while preserving node labels', () => {
  const frame = { heap: [['object', 'Box', ['w', '42', 'label', '"hi"'], 2]] }
  assert.equal(label(frame, 0), '"hi"')
  assert.equal(summary(frame, 0), 'Box { w: 42, label: "hi" }')
})
