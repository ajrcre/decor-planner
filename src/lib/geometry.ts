import { clamp, type Item, type Line, type Scene, type Shelf } from './types'

export const lineLength = (s: Line) => Math.hypot(s.x2 - s.x1, s.y2 - s.y1)

export function shelfY(s: Shelf, x: number) {
  if (Math.abs(s.x2 - s.x1) < 1) return (s.y1 + s.y2) / 2
  return s.y1 + ((x - s.x1) / (s.x2 - s.x1)) * (s.y2 - s.y1)
}

export function distToLine(s: Line, x: number, y: number) {
  const dx = s.x2 - s.x1
  const dy = s.y2 - s.y1
  const t = clamp(((x - s.x1) * dx + (y - s.y1) * dy) / (dx * dx + dy * dy || 1), 0, 1)
  return Math.hypot(s.x1 + dx * t - x, s.y1 + dy * t - y)
}

/** The closest shelf, counting its ends: shelves side by side at different heights stay separate. */
export function nearestShelf(shelves: Shelf[], x: number, y: number) {
  let best: Shelf | null = null
  let dist = Infinity
  for (const s of shelves) {
    const d = distToLine(s, x, y)
    if (d < dist) {
      dist = d
      best = s
    }
  }
  return best && { shelf: best, dist }
}

/** Photo pixels per centimetre near a point. A shelf without a width borrows the closest measured one's. */
export function pxPerCm(scene: Scene, x: number, y: number) {
  const near = nearestShelf(scene.shelves, x, y)?.shelf
  const ref = near?.cm ? near : nearestShelf(scene.shelves.filter((s) => s.cm), x, y)?.shelf
  return ref ? lineLength(ref) / ref.cm! : null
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

/** Finds where a new object fits: the first free gap that is tall enough, going down from the top shelf. */
export function findSpot(scene: Scene, aspect: (objId: string) => number, objId: string, cm: number | null) {
  const { w, h } = scene.photo!
  const rows = [...scene.shelves].sort((a, b) => a.y1 - b.y1)
  const midX = (s: Shelf) => (s.x1 + s.x2) / 2
  /** Free height over a shelf, up to the next shelf that covers its middle. */
  const room = (s: Shelf) => {
    const x = midX(s)
    const y = shelfY(s, x)
    const above = rows
      .filter((t) => t !== s && x >= Math.min(t.x1, t.x2) && x <= Math.max(t.x1, t.x2))
      .map((t) => y - shelfY(t, x))
      .filter((d) => d > 0)
    return Math.min(y, ...above)
  }
  const heightOn = (s: Shelf) => {
    const ppc = pxPerCm(scene, midX(s), shelfY(s, midX(s)))
    if (cm && ppc) return cm * ppc
    return Math.min(h * 0.22, Math.max(room(s), h * 0.08) * 0.68)
  }
  for (const checkHeight of [true, false])
    for (const s of rows) {
      const ih = heightOn(s)
      if (checkHeight && ih > room(s)) continue
      const iw = ih * aspect(objId)
      const right = Math.max(s.x1, s.x2)
      const taken = scene.items
        .filter((it) => nearestShelf(rows, it.x, it.y)?.shelf === s)
        .map((it) => ({ a: it.x - (it.h * aspect(it.objId)) / 2, b: it.x + (it.h * aspect(it.objId)) / 2 }))
        .sort((p, q) => p.a - q.a)
      let cursor = Math.min(s.x1, s.x2)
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
  return s ? { x: midX(s), y: shelfY(s, midX(s)), h: heightOn(s) } : { x: w / 2, y: h * 0.6, h: h * 0.22 }
}
