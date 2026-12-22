/** A line drawn along a shelf's front edge, in photo pixels. Its length is the unit's real width. */
export interface Shelf {
  id: string
  x1: number
  y1: number
  x2: number
  y2: number
}

/** An object placed in the photo. (x, y) is its bottom centre, in photo pixels. */
export interface Item {
  id: string
  objId: string
  x: number
  y: number
  h: number
  rot: number
  flip: boolean
  bright: number
  warm: number
  shadow: number
}

export interface Scene {
  photo: { id: string; w: number; h: number } | null
  shelves: Shelf[]
  unitCm: number | null
  items: Item[]
  library: string[]
}

/** A library object. `cut` is the trimmed cutout; `src` and `mask` are kept so it can be re-edited. */
export interface ObjectRecord {
  id: string
  name: string
  cm: number | null
  src: Blob
  mask: Blob
  cut: Blob
}

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36)
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
