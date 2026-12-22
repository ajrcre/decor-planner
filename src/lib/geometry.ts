import type { Item, Scene, Shelf } from './types'

export const shelfLength = (s: Shelf) => Math.hypot(s.x2 - s.x1, s.y2 - s.y1)

export function shelfY(s: Shelf, x: number) {
  if (Math.abs(s.x2 - s.x1) < 1) return (s.y1 + s.y2) / 2
  return s.y1 + ((x - s.x1) / (s.x2 - s.x1)) * (s.y2 - s.y1)
}

export function nearestShelf(shelves: Shelf[], x: number, y: number) {
  let best: Shelf | null = null
  let dist = Infinity
  for (const s of shelves) {
    const d = Math.abs(shelfY(s, x) - y)
    if (d < dist) {
      dist = d
      best = s
    }
  }
  return best && { shelf: best, dist }
}

/** Photo pixels per centimetre at a point, taken from the closest shelf. Null until a width is set. */
export function pxPerCm(scene: Scene, x: number, y: number) {
  const near = scene.unitCm ? nearestShelf(scene.shelves, x, y) : null
  return near ? shelfLength(near.shelf) / scene.unitCm! : null
}

/** Maps a photo point into the item's own frame: origin at its bottom centre, y up, unrotated. */
export function toItemSpace(it: Item, x: number, y: number) {
  const a = (-it.rot * Math.PI) / 180
  const dx = x - it.x
  const dy = y - it.y
  return { x: dx * Math.cos(a) - dy * Math.sin(a), y: -(dx * Math.sin(a) + dy * Math.cos(a)) }
}

export function fromItemSpace(it: Item, x: number, y: number) {
  const a = (it.rot * Math.PI) / 180
  return { x: it.x + x * Math.cos(a) + y * Math.sin(a), y: it.y + x * Math.sin(a) - y * Math.cos(a) }
}

/** Finds where a new object fits: the first free gap, going shelf by shelf from the top. */
export function findSpot(scene: Scene, aspect: (objId: string) => number, objId: string, cm: number | null) {
  const { w, h } = scene.photo!
  const rows = [...scene.shelves].sort((a, b) => a.y1 - b.y1)
  const heightOn = (s: Shelf, i: number) => {
    if (cm && scene.unitCm) return (cm * shelfLength(s)) / scene.unitCm
    const above = i > 0 ? s.y1 - rows[i - 1].y1 : s.y1
    return Math.min(h * 0.22, Math.max(above, h * 0.08) * 0.68)
  }
  for (const [i, s] of rows.entries()) {
    const ih = heightOn(s, i)
    const iw = ih * aspect(objId)
    const left = Math.min(s.x1, s.x2)
    const right = Math.max(s.x1, s.x2)
    const taken = scene.items
      .filter((it) => nearestShelf(rows, it.x, it.y)?.shelf === s)
      .map((it) => ({ a: it.x - (it.h * aspect(it.objId)) / 2, b: it.x + (it.h * aspect(it.objId)) / 2 }))
      .sort((p, q) => p.a - q.a)
    let cursor = left
    for (const t of [...taken, { a: right, b: right }]) {
      const pad = iw * 0.12
      if (t.a - cursor >= iw + pad * 2) {
        const x = cursor + pad + iw / 2
        return { x, y: shelfY(s, x), h: ih }
      }
      cursor = Math.max(cursor, t.b)
    }
  }
  const s = rows[0]
  return s ? { x: (s.x1 + s.x2) / 2, y: shelfY(s, (s.x1 + s.x2) / 2), h: heightOn(s, 0) } : { x: w / 2, y: h * 0.6, h: h * 0.22 }
}
