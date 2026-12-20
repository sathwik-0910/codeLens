import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { planMemory } from '../src/debug/layout.js'
import { placeBoxes } from '../src/debug/placement.js'
import { explain } from '../src/debug/model.js'
import { reportLinks } from '../src/report.js'

const samples = JSON.parse(readFileSync('src/samples.json', 'utf8'))
const scalar = (name, value) => ({ name, type: 'int', value })
const frame = (vars, heap = []) => ({ calls: ['main'], vars, heap })

test('the last box moved takes the requested position without moving clear neighbors', () => {
  const first = { x: 0, y: 0, w: 120, h: 88, order: 0 }
  const neighbor = { ...first, x: 300 }
  const moved = { ...first, x: 5, y: 10, order: 2 }
  const [top, displaced, untouched] = placeBoxes([first, neighbor, moved], 480, 400)
  assert.deepEqual(top, moved)
  assert.deepEqual(untouched, neighbor)
  assert.deepEqual(displaced, { ...first, y: 104 })
  assert.equal(first.y, 0)
})

test('boxes stay reachable on a narrower board and stack below when space runs out', () => {
  const boxes = Array.from({ length: 8 }, (_, order) => ({ x: 500, y: -3, w: 166, h: 100, order }))
  const placed = placeBoxes(boxes, 180, 200)
  assert.equal(placed[0].order, 7)
  for (const [i, box] of placed.entries()) {
    assert.equal(box.x, 14)
    assert.equal(box.y, i * 106)
  }
})

test('each recording keeps live variables in independent slots in order of appearance', () => {
  for (const sample of Object.values(samples)) {
    const plan = planMemory(sample.frames)
    for (const [i, view] of plan.entries()) {
      const names = view.slots.filter((s) => s.item).map((s) => s.item.name)
      assert.deepEqual(names.sort(), sample.frames[i].vars.map((v) => v.name).sort())
      const prior = plan[i - 1]
      if (!prior || view.previous !== sample.frames[i - 1]) continue
      for (const [index, { slot }] of view.slots.entries()) {
        const old = prior.slots.find((s) => s.slot.name === slot.name)
        if (old) assert.equal(slot, prior.slots[index].slot)
      }
    }
  }
})

test('growth, scope changes and nested calls preserve the outer layout and correct previous values', () => {
  const a = scalar('a', '5'),
    b = scalar('b', '6')
  const nums = { name: 'nums', type: 'int[]', value: 0 }
  const before = ['array', 'int[]', ['1', '2'], 2],
    after = ['array', 'int[]', ['123456789', '2'], 2]
  const frames = [
    frame([a]),
    frame([a, nums], [before]),
    frame([a, nums, b], [before]),
    { ...frame([scalar('a', '20')]), action: 'call', calls: ['main', 'foo'] },
    frame([b, nums, a], [after]),
    frame([a, b]),
    frame([a]),
  ]
  const views = planMemory(frames)
  assert.notEqual(views[0].slots[0].slot, views[3].slots[0].slot)
  assert.equal(views[4].previous, frames[2])
  assert.equal(views[1].slots[1].slot.chars, 9)
  assert.equal(views[4].slots[1].slot, views[1].slots[1].slot)
  assert.equal(views[5].slots[1].item, undefined)
  assert.equal(views[5].slots[2].slot, views[2].slots[2].slot)
  assert.equal(views[6].slots.length, 1)
  const stack = planMemory(samples.stack.frames)
  assert.equal(stack[0].slots[0].slot.size, 3)
})

test('a loop check and arithmetic step show the recorded numeric values', () => {
  const { source, frames, output } = samples.array
  assert.match(explain(source, frames[2], frames[1], output), /0 < 5 .*true/)
  assert.match(explain(source, frames[6], frames[5], output), /4 \+ 7 = 11/)
  assert.match(explain(source, frames.at(-1), frames.at(-2), output), /loop ends/)
})

test('long email links stop at a whole character, with the full report available to copy', () => {
  const details = 'Test ? % & + 📦\n' + '📦'.repeat(3000)
  const report = reportLinks(
    details,
    { source: 'int x=1;', input: 'private', step: 1, count: 2 },
    'https://example.org',
  )
  assert.ok(report.shortened)
  assert.ok(report.body.includes('📦'.repeat(3000)))
  assert.ok(report.body.endsWith('private'))
  for (const href of [report.mailto, report.gmail, report.outlook]) {
    assert.ok(href.length <= 1800)
    const body = new URL(href).searchParams.get('body')
    assert.ok(body.startsWith('Bug description\r\nTest ? % & + 📦\r\n'))
    assert.ok(body.endsWith('[Shortened in email]'))
    assert.ok(!body.includes('\uFFFD'))
  }
})
