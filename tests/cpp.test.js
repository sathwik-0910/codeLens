import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createCompiler } from '@live-codes/clang-wasm'
import { instrumentCpp, decodeCpp } from '../src/debug/cpp.js'
import { timeline } from '../src/debug/timeline.js'
import { diagramKind, summary } from '../src/debug/model.js'

test('C++ keeps output, loop passes, function calls and nested data in sync', async () => {
  const source = [
    '#include <iostream>', '#include <vector>', '#include <stack>', '#include <map>',
    '#include <list>', '#include <unordered_map>',
    'using namespace std;',
    'int twice(int x) {return x * 2;}',
    'int main() {',
    '  int a[2][2]={{1,2},{3,4}};',
    '  vector<int> nums={1,2,3};',
    '  stack<int> st; map<int,int> squares;',
    '  std::list<int> path={10,20}; path.push_back(30);',
    '  unordered_map<int,int> lookup; lookup[5]=9;',
    '  stack<string> words; words.push("hello");',
    '  int total=0;',
    '  for(auto n:nums) { st.push(n); squares[n]=n*n; total+=twice(n); }',
    '  int j=0; do {j++;} while(j<2);',
    '  int x; cin >> x;',
    '  if(x>1) cout << total+x; else cout << 0;',
    '  return 0;',
    '}',
  ].join('\n')
  const token = '@@test@@'
  const trace = instrumentCpp(source, readFileSync('src/debug/Recorder.hpp','utf8'), token)
  const compiler = await createCompiler('cpp')
  const result = await compiler.run(trace.code, '7')
  assert.deepEqual(result.errors, [])
  const {output, frames} = decodeCpp(result.output, token, trace.sites)
  assert.equal(output, '19')
  assert.equal(frames[0].line, 10)
  assert.equal(diagramKind(frames[0],frames[0].vars[0]), 'matrix')
  assert.deepEqual(timeline(frames).groups.map(g=>g.starts.length), [3,2])
  assert.equal(frames.filter(f=>f.action==='call' && f.calls.at(-1)==='twice').length,3)
  const last = frames.at(-1)
  const read = name => summary(last, last.vars.find(v=>v.name===name).value)
  assert.equal(read('st'), '[1, 2, 3]')
  assert.equal(read('squares'), '{1 → 1, 2 → 4, 3 → 9}')
  assert.equal(read('x'), '7')
  assert.equal(read('path'), '[10, 20, 30]')
  assert.equal(diagramKind(last,last.vars.find(v=>v.name==='path')), 'linked')
  assert.equal(read('lookup'), '{5 → 9}')
  assert.equal(read('words'), '[hello]')
})
