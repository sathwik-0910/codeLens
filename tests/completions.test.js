import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorState } from '@codemirror/state'
import { CompletionContext } from '@codemirror/autocomplete'
import { java } from '@codemirror/lang-java'
import { python } from '@codemirror/lang-python'
import { cpp } from '@codemirror/lang-cpp'
import { suggestions } from '../src/completions.js'

function options(language, source, explicit = false) {
  const pos = source.indexOf('|')
  const state = EditorState.create({
    doc: source.replace('|', ''),
    extensions: [language === 'python' ? python() : language === 'java' ? java() : cpp()],
  })
  return suggestions(language)(new CompletionContext(state, pos, explicit))
    ?.options.map(item => item.label) || []
}
test('C and Python offer language-specific snippets and local identifiers', () => {
  assert.ok(options('c', 'pri|').includes('printf'))
  assert.ok(!options('c', 'co|').includes('cout'))
  assert.ok(options('python', 'pri|').includes('print'))
  assert.ok(options('python', 'results = []\nres|').includes('results'))
  assert.ok(options('python', 'results.|').includes('append'))
  assert.deepEqual(options('python', '# comment|'), [])
})
test('Java suggestions use receivers and identifiers from the editor', () => {
  assert.ok(options('java', 'System.out.|').includes('println'))
  assert.ok(options('java', 'String word = "a"; word.|').includes('charAt'))
  assert.deepEqual(options('java', 'int[] nums = {1}; nums.|'), ['length'])
  assert.ok(options('java', 'Scanner scan = new Scanner(System.in); scan.|').includes('nextInt'))
  assert.ok(options('java', 'class Main { void f(){ int total = 3; tot| } }').includes('total'))
  assert.ok(!options('java', 'v|').includes('vector'))
})
test('C++ suggestions include the standard namespace and containers', () => {
  assert.ok(options('cpp', 'std::|').includes('vector'))
  assert.ok(options('cpp', 'std::vector<int> a; a.|').includes('push_back'))
  assert.ok(options('cpp', 'std::queue<int> q; q.|').includes('front'))
  assert.ok(!options('cpp', 'i|').includes('import'))
})
test('no automatic popup on whitespace, in comments or in quoted strings', () => {
  for (const language of ['java', 'cpp']) {
    assert.deepEqual(options(language, '  |'), [])
    assert.deepEqual(options(language, '// trace |'), [])
    assert.deepEqual(options(language, '/* x| */'), [])
    assert.deepEqual(options(language, 'int n = 0; f("test|");'), [])
    assert.ok(options(language, '  |', true).includes('for'))
  }
})
