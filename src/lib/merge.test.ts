import assert from 'node:assert/strict'
import { test } from 'node:test'
import { merge, type PlanDoc } from './merge.ts'

const item = (id: string, x = 0, objId = 'a') => ({ id, objId, x, y: 0, h: 10, rot: 0, flip: false, bright: 0, warm: 0, shadow: 0 })
const doc = (p: Partial<PlanDoc> = {}): PlanDoc => ({
  photo: { id: 'p', w: 10, h: 10 },
  shelves: [],
  posts: [],
  items: [item('1'), item('2')],
  library: ['a'],
  objects: { a: { name: '', cm: null, v: '1' } },
  files: [],
  ...p,
})

test('edits to different items are both kept', () => {
  const m = merge(doc(), doc({ items: [item('1', 5), item('2')] }), doc({ items: [item('1'), item('2', 7), item('3')] }))
  assert.deepEqual(m.items.map((i) => [i.id, i.x]), [['1', 5], ['2', 7], ['3', 0]])
})
test('a deletion on either side sticks', () => {
  assert.deepEqual(merge(doc(), doc({ items: [item('2')] }), doc()).items.map((i) => i.id), ['2'])
  assert.deepEqual(merge(doc(), doc(), doc({ items: [item('2')] })).items.map((i) => i.id), ['2'])
})
test('my order wins when I reordered', () => {
  const m = merge(doc(), doc({ items: [item('2'), item('1')] }), doc({ items: [item('1'), item('2'), item('3')] }))
  assert.deepEqual(m.items.map((i) => i.id), ['2', '1', '3'])
})
test('deleting an object removes copies the other device placed', () => {
  const m = merge(doc(), doc({ library: [], items: [], objects: {} }), doc({ items: [item('1'), item('2'), item('9')] }))
  assert.deepEqual([m.items, m.library, m.objects], [[], [], {}])
})
test('a new photo brings its own layout, and new objects from both sides stay', () => {
  const theirs = doc({ photo: { id: 'q', w: 5, h: 5 }, items: [item('1', 99)] })
  const mine = doc({ library: ['b', 'a'], objects: { ...doc().objects, b: { name: 'b', cm: 3, v: '1' } } })
  const m = merge(doc(), mine, theirs)
  assert.equal(m.photo?.id, 'q')
  assert.deepEqual(m.items.map((i) => i.x), [99])
  assert.deepEqual(m.library, ['a', 'b'])
  assert.equal(m.objects.b.cm, 3)
})
test('a renamed object merges with a re-cut one from an unrelated edit', () => {
  const m = merge(doc(), doc({ objects: { a: { name: 'fern', cm: null, v: '1' } } }), doc({ items: [] }))
  assert.equal(m.objects.a.name, 'fern')
  assert.equal(m.items.length, 0)
})
