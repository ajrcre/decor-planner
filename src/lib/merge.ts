import type { Item, Post, Scene, Shelf } from './types'

/** What is synced: the scene plus each object's details. Images travel separately, by file name. */
export interface PlanDoc extends Scene {
  objects: Record<string, { name: string; cm: number | null; v: string }>
  /** Every image file uploaded for this plan. */
  files: string[]
}

const canonical = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(canonical)
    : v && typeof v === 'object'
      ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonical((v as Record<string, unknown>)[k])]))
      : v
export const same = (a: unknown, b: unknown) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b))
export const sameDoc = (a: PlanDoc, b: PlanDoc) => same({ ...a, files: [] }, { ...b, files: [] })

export const photoFile = (id: string) => `photo-${id}`
export const objectFile = (id: string, v: string) => `object-${id}-${v}`
export function filesOf(d: PlanDoc) {
  const ids = new Set([...d.library, ...d.items.map((i) => i.objId)])
  const objects = [...ids].filter((id) => d.objects[id]).map((id) => objectFile(id, d.objects[id].v))
  return d.photo ? [photoFile(d.photo.id), ...objects] : objects
}

/** Merges two edited copies of a list. Where both changed the same entry, mine wins. */
function mergeList<T>(base: T[], mine: T[], theirs: T[], key: (t: T) => string): T[] {
  const [b, m, t] = [base, mine, theirs].map((l) => new Map(l.map((x) => [key(x), x])))
  const pick = (id: string) => (same(m.get(id), b.get(id)) ? t.get(id) : m.get(id))
  const reordered = !same(
    mine.map(key).filter((id) => b.has(id)),
    base.map(key).filter((id) => m.has(id)),
  )
  const [first, second] = reordered ? [mine, theirs] : [theirs, mine]
  const ids = new Set([...first, ...second].map(key))
  return [...ids].map(pick).filter((x): x is T => x !== undefined)
}

const byId = (x: { id: string }) => x.id

/** Three-way merge: `base` is the last version this device and the server agreed on. */
export function merge(base: PlanDoc, mine: PlanDoc, theirs: PlanDoc): PlanDoc {
  const list = <T>(f: (d: PlanDoc) => T[], key: (t: T) => string) => mergeList(f(base), f(mine), f(theirs), key)
  const mineNewPhoto = mine.photo?.id !== base.photo?.id
  const theirNewPhoto = theirs.photo?.id !== base.photo?.id
  // Everything placed is in photo coordinates, so a new photo brings its own layout along.
  const layout = mineNewPhoto
    ? mine
    : theirNewPhoto
      ? theirs
      : {
          photo: theirs.photo,
          shelves: list<Shelf>((d) => d.shelves, byId),
          posts: list<Post>((d) => d.posts, byId),
          items: list<Item>((d) => d.items, byId),
        }
  const library = list((d) => d.library, (id) => id)
  const entries = mergeList(Object.entries(base.objects), Object.entries(mine.objects), Object.entries(theirs.objects), (e) => e[0])
  const all = { ...theirs.objects, ...mine.objects, ...Object.fromEntries(entries) }
  const items = layout.items.filter((i) => library.includes(i.objId))
  return {
    photo: layout.photo,
    shelves: layout.shelves,
    posts: layout.posts,
    items,
    library,
    objects: Object.fromEntries(library.filter((id) => all[id]).map((id) => [id, all[id]])),
    files: [...new Set([...theirs.files, ...mine.files])],
  }
}
