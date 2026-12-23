// Lay out the spanning tree, leaving other edges (aliases and cycles) for the renderer.
// Coordinates are relative to the parent until the final breadth-first pass.
export function treeLayout({ nodes, edges }) {
  const branches = nodes.map(() => [])
  const parent = new Map()
  for (const edge of edges) {
    if (parent.has(edge.b) || nodes[edge.b].depth !== nodes[edge.a].depth + 1) continue
    parent.set(edge.b, edge.a)
    branches[edge.a].push(edge)
  }
  const offsets = nodes.map(() => 0)
  const contours = []
  for (let i = nodes.length - 1; i >= 0; i--) {
    const children = branches[i]
    const left = [], right = []
    // Fit each subtree against the rightmost occupied point at every shared depth.
    for (const { b } of children) {
      const child = contours[b]
      let shift = 0
      for (let d = 0; d < Math.min(right.length, child.length); d++)
        shift = Math.max(shift, right[d] + 78 - child[d][0])
      offsets[b] = shift
      child.forEach(([min, max], d) => {
        left[d] ??= shift + min
        right[d] = shift + max
      })
    }
    let center = children.length ? offsets[children.at(-1).b] / 2 : 0
    if (children.length === 1) {
      const side = children[0].tag
      center = side === 'L' ? 40 : side === 'R' ? -40 : 0
    }
    for (const { b } of children) offsets[b] -= center
    contours[i] = [[0, 0], ...left.map((x, d) => [x - center, right[d] - center])]
  }
  for (const [child, from] of parent) offsets[child] += offsets[from]
  const min = Math.min(...offsets)
  const width = Math.max(...offsets) - min + 84
  const height = Math.max(...nodes.map(n => n.depth)) * 84 + 68
  return {
    width, height,
    nodes: nodes.map((node, i) => ({ ...node, x: offsets[i] - min + 42, y: node.depth * 84 + 34 })),
  }
}
