import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { instrument } from '../src/instrument.js'
import { blankWeb, editWebProject, loadWebProject, webStarter } from '../src/webStarter.js'
import { planMemory } from '../src/debug/layout.js'
import { timeline } from '../src/debug/timeline.js'
import { diagramKind, explain, network } from '../src/debug/model.js'

test('an untouched example appears only until the user clears or replaces it', () => {
  assert.equal(loadWebProject(null, {}), webStarter)
  for (const key of Object.keys(webStarter)) {
    assert.deepEqual(editWebProject(webStarter, key, ''), blankWeb)
    assert.deepEqual(editWebProject(webStarter, key, 'new code', true), { ...blankWeb, [key]: 'new code' })
    assert.deepEqual(loadWebProject(null, { [key]: { source: '' } }), blankWeb)
    assert.deepEqual(loadWebProject(null, { [key]: { source: 'edited' } }), { ...blankWeb, [key]: 'edited' })
  }
  const custom = editWebProject(webStarter, 'html', '<h1>My page</h1>', false)
  assert.equal(custom.css, webStarter.css)
  const cleared = editWebProject(custom, 'javascript', '')
  assert.deepEqual(cleared, { ...blankWeb, html: custom.html })
  assert.deepEqual(loadWebProject(cleared, { javascript: { source: webStarter.javascript } }), cleared)
})

const source = readFileSync(new URL('../src/debug/Recorder.js', import.meta.url), 'utf8')
class Observer {
  observe() {}
  takeRecords() { return [] }
}
const recorder = new Function('Element', 'MutationObserver', 'document', 'return (' + source + ')')(
  class Element {}, Observer, {body: {}},
)
function run(code, debug = true) {
  const frames = [], values = []
  let budget = 20000
  const tick = () => { if (--budget <= 0) throw Error('Loop limit') }
  const api = debug ? recorder(tick, frame => { if (frame) frames.push(frame) }) : {tick}
  const js = instrument(code, debug)
  new Function(js.hook, 'print', js.code)(api, value => values.push(value))
  return {frames, values}
}

test('JS traces a skewed binary tree and recursive traversal past six levels', () => {
  const {frames, values} = run([
    'class Node { constructor(val) { this.val=val; this.left=this.right=null } }',
    'const root = new Node(0); let p = root;',
    'for(let i=1; i<10; i++) { p.right=new Node(i); p=p.right }',
    'function count(n) { return n ? 1 + count(n.right) : 0 }',
    'print(count(root))',
  ].join('\n'))
  assert.deepEqual(values, [10])
  const f = frames.at(-1)
  const tree = network(f, f.vars.find(v=>v.name==='root').value, 'tree')
  assert.equal(tree.nodes.length, 10)
  assert.ok(tree.edges.every(e=>e.tag==='R'))
})

test('JS keeps separate boxes, describes real values and follows each loop pass', () => {
  const code = 'let a = 5;\nlet b = 6;\nlet sum = a + b;\nfor (let i=0;i<4;i++) sum += i;\nprint(sum)'
  const {frames, values} = run(code)
  assert.deepEqual(values, [17])
  assert.equal(frames[0].line, 1)
  assert.deepEqual(frames[0].vars.map(v => v.name), ['a'])
  assert.deepEqual(frames[1].vars.map(v => v.name), ['a','b'])
  const memory = planMemory(frames)
  assert.equal(memory[0].slots[0].slot, memory[2].slots[0].slot)
  assert.match(explain(code,frames[2],frames[1],''), /5 \+ 6 = 11/)
  assert.equal(timeline(frames).groups[0].starts.length, 4)
})

test('JS preserves aliases, matrices, collections and recursive call stacks without reading getters', () => {
  const {frames, values} = run([
    'let a = [[1,2],[3,4]], b = a;',
    'let obj = {get x(){throw Error("getter")}}; obj.self = obj;',
    'let numbers = new Set([1,2]); let map = new Map([["k",3]]);',
    'a[0][1] = 8;',
    'function fact(n){ if(n < 2) return 1; return n * fact(n-1) }',
    'print(fact(5))',
  ].join('\n'))
  assert.deepEqual(values, [120])
  assert.equal(frames[0].vars[0].value, frames[0].vars[1].value)
  const last = frames.at(-1)
  assert.deepEqual(last.vars.map(v=>diagramKind(last,v)), ['matrix','matrix','object','set','map'])
  assert.equal(Math.max(...frames.map(f => f.calls.length)),6)
  assert.equal(frames[0].heap[1][2][1], '2')
  assert.equal(last.heap[1][2][1], '8')
})

test('JS timing, exception handling and promise queue match native execution', async () => {
  const {values, frames} = run([
    'async function work() {',
    '  print(1); await 0; print(2);',
    '  try { await Promise.reject(4) } catch (e) { print(e) }',
    '}',
    'work(); queueMicrotask(() => print(3));',
    'Promise.resolve().then(() => print(5))',
  ].join('\n'))
  await new Promise(resolve=>setTimeout(resolve, 10))
  assert.deepEqual(values,[1,2,3,5,4])
  assert.ok(frames.some(f=>f.queue.length))
  assert.deepEqual(frames.at(-1).calls, ['script','work'])
  assert.deepEqual(frames.at(-1).queue, [])
})

test('loop guards, branching, arrow callbacks and destructuring work in live and debug mode', () => {
  for (const debug of [true,false]) {
    const {values} = run('const vals = [1,2,3].map(n=>({n}));for(const {n} of vals) if(n!==2)print(n);else continue;',debug)
    assert.deepEqual(values,[1,3])
    assert.throws(()=>run('while(true);',debug), /Loop limit/)
    assert.throws(()=>run('for (;;) {}',debug), /Loop limit/)
    assert.throws(()=>run('const a = ;',debug), /Unexpected token/)
  }
})
