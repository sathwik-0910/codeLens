import { chain, diagramKind, obj } from './model.js'

// A slot belongs to a variable for its lifetime in one method invocation.
// Plan once per recording, so jumping backwards gives exactly the same layout.
// A collection can wrap inside its row without reordering neighboring slots.
export function planMemory(frames) {
  const calls = []
  return frames.map((frame) => {
    const depth = frame.calls.length
    calls.length = depth + 1
    if (!calls[depth] || frame.action === 'call') calls[depth] = { slots: [], layout: {} }
    const call = calls[depth]
    const previous = call.frame
    const live = new Map(frame.vars.map((v) => [v.name, v]))
    // A block can end after an outer variable was first assigned inside it.
    // Keep any interior gaps until removing them can no longer move a live box.
    const slots = call.slots.slice()
    while (slots.length && !live.has(slots.at(-1).name)) slots.pop()
    const names = new Set(slots.map((slot) => slot.name))
    for (const { name } of frame.vars)
      if (!names.has(name)) slots.push({ name, shape: 'box', size: 0, chars: 0 })
    for (const [index, slot] of slots.entries()) {
      const item = live.get(slot.name)
      if (!item) continue
      const data = obj(frame, item.value)
      const kind = diagramKind(frame, item)
      if (!data || (kind === 'object' && !data.items.length)) continue
      slot.size = Math.max(slot.size, data.size)
      if (['array', 'queue', 'list', 'linked', 'set', 'chain'].includes(kind)) {
        if (slot.shape === 'box') slot.shape = 'row'
        const values = kind === 'chain' ? chain(frame, item.value).values : data.items
        for (const value of values) {
          if (typeof value === 'string') slot.chars = Math.min(20, Math.max(slot.chars, value.length))
        }
      } else if (kind === 'matrix') {
        // Share the layout across this invocation, including the steps
        // before the matrix appears, so the scalar boxes never jump.
        call.layout.compact = true
        slot.shape = 'large'
        for (const ref of data.items)
          for (const value of obj(frame, ref)?.items || [])
            if (typeof value === 'string') slot.chars = Math.min(20, Math.max(slot.chars, value.length))
      } else if (kind === 'stack' && slot.shape !== 'large') {
        slot.shape = 'stack'
        // Leave room for growth only while another box follows this stack.
        if (index < slots.length - 1)
          slot.stackRows = Math.max(slot.stackRows || 0, Math.min(4, data.size))
      }
      else slot.shape = 'large'
    }
    call.slots = slots
    call.frame = frame
    return { previous, layout: call.layout, slots: slots.map((slot) => ({ item: live.get(slot.name), slot })) }
  })
}
