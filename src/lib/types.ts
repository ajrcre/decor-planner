/** A line marked on the photo, in photo pixels. */
export interface Line {
  id: string
  x1: number
  y1: number
  x2: number
  y2: number
}

/** A line where objects stand on a shelf. `cm` is the real length it covers, when known. */
export interface Shelf extends Line {
  cm: number | null
}

/** A post in front of the shelves, `w` photo pixels thick. Objects pass behind it. */
export interface Post extends Line {
  w: number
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
  posts: Post[]
  items: Item[]
  library: string[]
}

/** A library object. `cut` is the trimmed cutout; `src` and `mask` are kept so it can be re-edited. */
export interface ObjectRecord {
  id: string
  name: string
  cm: number | null
  /** Changes whenever the images do. */
  v: string
  src: Blob
  mask: Blob
  cut: Blob
}

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36)
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
