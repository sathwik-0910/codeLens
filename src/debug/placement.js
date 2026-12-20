// Place the most recently adjusted card first. If a card would be covered,
// try the closest free spot alongside it before making the board taller.
export function placeBoxes(boxes, width, height) {
  const gap = 6
  const placed = []
  const separate = (a, b) =>
    a.x + a.w + gap <= b.x || b.x + b.w + gap <= a.x ||
    a.y + a.h + gap <= b.y || b.y + b.h + gap <= a.y
  for (const box of [...boxes].sort((a, b) => b.order - a.order)) {
    const x = Math.max(0, Math.min(box.x, width - box.w))
    const y = Math.max(0, Math.min(box.y, height - box.h))
    let best = { ...box, x, y }
    if (placed.some(other => !separate(best, other))) {
      let distance = Infinity
      function tryAt(left, top) {
        if (left < 0 || left + box.w > width || top < 0) return
        const score = Math.hypot(left - x, top - y) + Math.max(0, top + box.h - height)
        if (score >= distance) return
        const candidate = { ...box, x: left, y: top }
        if (placed.every(other => separate(candidate, other))) {
          best = candidate
          distance = score
        }
      }
      for (const p of placed) {
        tryAt(p.x + p.w + gap, y)
        tryAt(p.x - box.w - gap, y)
        tryAt(x, p.y + p.h + gap)
        tryAt(x, p.y - box.h - gap)
      }
    }
    placed.push(best)
  }
  return placed
}
