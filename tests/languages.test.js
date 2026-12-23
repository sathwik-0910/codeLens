import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createCompiler } from '@live-codes/clang-wasm'
import { instrumentCpp, decodeCpp } from '../src/debug/cpp.js'
import { runPython } from '../src/debug/python.js'
import { timeline } from '../src/debug/timeline.js'
import { diagramKind, chain, summary, network } from '../src/debug/model.js'
import { planMemory } from '../src/debug/layout.js'

const token = '@@trace@@'
const header = readFileSync('src/debug/Recorder.h', 'utf8')
const recorder = readFileSync('src/debug/Recorder.py', 'utf8')
const wasm = await WebAssembly.compile(readFileSync('node_modules/@antonz/python-wasi/dist/python.wasm'))
const python = (source, input = '', debug = true) =>
  runPython(wasm, { source, input, token, recorder: debug ? recorder : null })
const variable = (frame, name) => frame.vars.find(v => v.name === name)
const compiler = await createCompiler('c')
async function cTrace(code, input = '') {
  const source = '#include <stdio.h>\n' + code
  const trace = instrumentCpp(source, header, token, true)
  const result = await compiler.run(trace.code, input, { compileArgs: ['-ftrivial-auto-var-init=zero'] })
  assert.deepEqual(result.errors, [])
  const decoded = decodeCpp(result.output, token, trace.sites)
  const plain = await compiler.run(source, input)
  assert.equal(decoded.output, plain.output)
  assert.ok(decoded.frames.length)
  planMemory(decoded.frames)
  return decoded
}

test('C traces input, nested loops, array writes and final output without repeating side effects', async () => {
  const { frames, output } = await cTrace([
    'int main(void) {',
    ' int n; if (scanf("%d",&n)!=1) return 1;',
    ' int a[n][2]; int total=0;',
    ' for (int i=0; i<n; i++) {',
    '   for (int j=0; j<2; j++){ scanf("%d",&a[i][j]); total+=a[i][j]; }',
    ' }',
    ' int k=0; while (k++<2) printf("%d",k);',
    ' printf(" %d",total); return 0;',
    '}',
  ].join('\n'), '2 1 2 3 4')
  assert.equal(output, '12 10')
  assert.deepEqual(timeline(frames).groups.map(g => g.starts.length), [2,2,2,2])
  const end = frames.at(-1)
  assert.equal(variable(end,'n').value, '2')
  assert.equal(variable(end,'k').value, '3')
  assert.equal(diagramKind(end, variable(end, 'a')), 'matrix')
  assert.equal(variable(end,'total').value, '10')
})

test('C captures recursion, strings, pointers to local structs, cycles and call unwinding', async () => {
  const { frames, output } = await cTrace([
    'typedef struct Node { int data; struct Node *next; } Node;',
    'int fact(int n) { if (n<2) return 1; return n*fact(n-1); }',
    'int main(void){',
    ' Node a={1,NULL}, b={2,&a}; a.next=&b; Node *head=&a;',
    ' char s[10]; scanf("%9s",s); int result=fact(5);',
    ' printf("%s %d",s,result); return 0;',
    '}',
  ].join('\n'), 'test')
  assert.equal(output, 'test 120')
  assert.equal(frames.filter(f => f.action === 'call').length, 5)
  const end = frames.at(-1)
  assert.deepEqual(end.calls, ['main'])
  assert.deepEqual(chain(end, variable(end,'head').value), {values:['1','2'],cycle:0})
})

test('C traces heap nodes, recursive visits, aliased links, and removal', async () => {
  const {frames,output} = await cTrace(`#include <stdlib.h>
typedef struct Node { int data; struct Node *right, *left; } Node;
Node *make(int v) {
  Node *n = (Node*)malloc(sizeof(Node));
  n->data = v;
  n->left = n->right = NULL;
  return n;
}
int count(Node *n) { if (!n) return 0; return 1+count(n->left)+count(n->right); }
int main() {
  Node *root = make(8);
  root->right = make(10);
  root->left = make(3);
  root->left->right = make(6);
  int total = count(root);
  printf("%d",total);
  free(root->left->right);
  free(root->left);
  free(root->right);
  free(root);
  return 0;
}`)
  assert.equal(output,'4')
  const f = frames.find(f => f.code.startsWith('printf'))
  const tree = network(f,variable(f,'root').value,'tree')
  assert.deepEqual(tree.nodes.map(n=>n.value), ['8','3','10','6'])
  assert.deepEqual(tree.edges.map(e=>e.tag), ['L','R','R'])
  assert.equal(frames.at(-1).heap.length, 0)
  assert.ok(frames.some(f=>f.calls.includes('make')))
})

test('Python captures deep binary trees with snake_case fields and duplicate values', async () => {
  const {frames, output} = await python(`class Node:
    __slots__ = ('val', 'right_child', 'left_child')
    def __init__(self, n):
        self.val = n
        self.right_child = self.left_child = None
def count(node):
    if node is None: return 0
    return 1 + count(node.left_child) + count(node.right_child)
root = Node(0)
p = root
for i in range(9):
    p.left_child = Node(i)
    p = p.left_child
print(count(root))`)
  assert.equal(output.trim(),'10')
  const f = frames.at(-1)
  const root = variable(f,'root')
  assert.equal(diagramKind(f,root),'tree')
  assert.equal(network(f,root.value,'tree').nodes.length,10)
})

test('Python input, loop counts, recursion, exceptions and output agree with plain CPython', async () => {
  const source = [
    'def fact(n):', '    if n < 2: return 1', '    return n * fact(n - 1)',
    'nums = list(map(int, input().split()))', 'total = 0',
    'for n in nums:', '    if n == 0: continue', '    total += fact(n)', '    print(total)',
    'try:', '    print(1/0)', 'except ZeroDivisionError:', '    print("caught")',
  ].join('\n')
  const { frames, output, error } = await python(source, '3 0 4')
  assert.equal(error, '')
  assert.equal(output, '6\n30\ncaught\n')
  assert.equal((await python(source, '3 0 4', false)).output, output)
  assert.equal(frames[0].line, 4)
  assert.equal(frames.filter(f => f.action === 'call').length, 7)
  assert.deepEqual(timeline(frames).groups.map(g => g.starts.length), [3])
  assert.equal(frames.find(f => f.line === 9).outputLength, 2)
  assert.equal(variable(frames.at(-1), 'total').value, '30')
  planMemory(frames)
})

test('Python snapshots matrices, graphs, queues, sets, aliases, stacks, objects and cycles', async () => {
  const source = [
    'from collections import deque', 'class Node:', '    def __init__(self,x): self.data=x',
    'head = Node(1)', 'head.next = head', 'root = Node(3)', 'root.left = Node(4)',
    'graph = {1:[2],2:[1]}', 'queue = deque([1,2])', 'stack = []', 'stack.append(4)',
    'seen = {1,2}', 'matrix = [[0]*2 for _ in range(2)]', 'other = matrix',
    'for i in range(2):', '    for j in range(2): matrix[i][j] = i+j',
    'print(matrix[1][1])',
  ].join('\n')
  const {frames, error, output} = await python(source)
  assert.equal(error, '')
  assert.equal(output, '2\n')
  assert.deepEqual(timeline(frames).groups.map(g => g.starts.length), [2,2,2])
  const last = frames.at(-1)
  for (const name of ['matrix','graph','queue','stack','seen','head','root'])
    assert.equal(diagramKind(last,variable(last,name)), {seen:'set',head:'chain',root:'tree'}[name] || name)
  assert.equal(variable(last,'matrix').value, variable(last,'other').value)
  assert.equal(summary(last, variable(last,'stack').value), '[4]')
  planMemory(frames)
})

test('Python reports source lines, isolates runs and stops tracing without stopping output', async () => {
  assert.match((await python('x = 2\nprint(x/0)')).error, /main.py:2[\s\S]*ZeroDivisionError/)
  assert.match((await python('print(x)')).error, /NameError/)
  assert.match((await python('if :')).error, /main.py:1[\s\S]*SyntaxError/)
  assert.match((await python('input()')).error, /EOFError/)
  assert.equal((await python('print("తెలుగు", input())', '🌟')).output, 'తెలుగు 🌟\n')
  const result = await python('for i in range(1000): pass\nprint(i, "₹")')
  assert.equal(result.frames.length, 800)
  assert.equal(result.limited, true)
  assert.equal(result.output, '999 ₹\n')
})
