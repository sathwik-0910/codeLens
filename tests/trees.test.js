import test from 'node:test'
import assert from 'node:assert/strict'
import { network, diagramKind } from '../src/debug/model.js'
import { treeLayout } from '../src/debug/tree.js'

test('tree layout handles right-first declarations, lone children, duplicates and cycles', () => {
  const node = (v, l, r) => ['object','Node',['right_child',r,'key',v,'left_child',l],3]
  const frame = { heap: [node('8',1,2),node('3',null,3),node('3',4,null),
    node('6',null,0),node('1',null,null)] }
  assert.equal(diagramKind(frame,{value:0}), 'tree')
  const tree = network(frame,0,'tree')
  const {nodes} = treeLayout(tree)
  assert.deepEqual(nodes.map(n => n.value), ['8','3','3','6','1'])
  assert.equal(tree.edges.length,5)
  for (const {a,b,tag} of tree.edges) {
    if (b === 0) continue
    assert.ok(nodes[b].y > nodes[a].y)
    assert.ok(tag === 'L' ? nodes[b].x < nodes[a].x : nodes[b].x > nodes[a].x)
  }
  assert.ok(nodes[4].x - nodes[3].x >= 78)
})

test('tree containers start at the root node and do not count wrapper fields', () => {
  const frame = {heap:[
    ['object','BinaryTree',['root',1,'size','1'],2],
    ['object','Node',['data','8','left',null,'right',null],3],
  ]}
  assert.equal(diagramKind(frame,{value:0}), 'tree')
  assert.deepEqual(network(frame,0,'tree').nodes,[{value:'8',depth:0}])
})

test('a long right-only tree stays linear in size', () => {
  const frame = {heap:Array.from({length:30},(_,i)=>['object','Node',['data',String(i),'right',i<29?i+1:null],2])}
  const {nodes,width} = treeLayout(network(frame,0,'tree'))
  assert.ok(width < 1500)
  assert.ok(nodes.slice(1).every((n,i)=>n.x>nodes[i].x))
})
