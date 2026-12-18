import test from 'node:test'
import assert from 'node:assert/strict'
import {
  historyKey,
  historyLimit,
  remember,
  searchHistory,
  storeHistory,
  loadHistory,
} from '../src/history.js'
const run = (i, input = '') => ({
  source: 'public class Demo' + i + ' { int count = ' + i + '; }',
  input,
  time: i,
  mode: 'run',
})

test('history keeps latest distinct code and input, including failed runs', () => {
  let rows = []
  for (let i = 0; i < 40; i++) rows = remember(rows, run(i))
  rows = remember(rows, { ...run(20), failed: true, mode: 'debug', time: 50 })
  assert.equal(rows.length, historyLimit)
  assert.equal(rows[0].time, 50)
  assert.equal(rows[0].failed, true)
  assert.equal(rows[1].time, 39)
  assert.equal(rows.at(-1).time, 10)
  rows = remember(rows, run(20, '5'))
  assert.equal(rows[1].input, '')
  assert.equal(rows[0].input, '5')
  assert.equal(remember(rows, { ...run(5), source: ' ' }), rows)
})
test('history searches class names and code literally without matching private input', () => {
  const runs = [run(5, 'private input'), run(8)]
  assert.deepEqual(searchHistory(runs, ' dEMo5.JAVA '), runs.slice(0, 1))
  assert.deepEqual(searchHistory(runs, 'count = 8;'), runs.slice(1))
  assert.deepEqual(searchHistory(runs, 'private'), [])
  assert.deepEqual(searchHistory(runs, '[.*'), [])
})
test('storage-disabled tabs keep accounts and guests separate and support clearing history', () => {
  const key = historyKey('example')
  const saved = storeHistory(key, [run(7)])
  assert.deepEqual(loadHistory(key).entries, saved.entries)
  assert.deepEqual(loadHistory(historyKey()).entries, [])
  assert.deepEqual(loadHistory(historyKey('other')).entries, [])
  storeHistory(key, [])
  assert.deepEqual(loadHistory(key).entries, [])
})
