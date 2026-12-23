import { applyMask, hasTransparency, makeCanvas, ctx2d, toBlob, toCanvas } from './image'
import type { ObjectRecord } from './types'

/** Uploads pass through a server function that accepts at most 4.5 MB. */
const MAX = 4_200_000

function shrink(c: HTMLCanvasElement, k: number) {
  const o = makeCanvas(c.width * k, c.height * k)
  const ctx = ctx2d(o)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(c, 0, 0, o.width, o.height)
  return o
}

/** One file per object: a 4-byte length, the photo, then the mask. The cutout is rebuilt on arrival. */
export async function packObject(rec: ObjectRecord) {
  let [src, mask] = await Promise.all([toCanvas(rec.src), toCanvas(rec.mask)])
  const clear = hasTransparency(src)
  for (;;) {
    const s = await toBlob(src, clear ? 'image/png' : 'image/jpeg', 0.92)
    const m = await toBlob(mask)
    if (s.size + m.size < MAX) {
      const head = new DataView(new ArrayBuffer(4))
      head.setUint32(0, s.size)
      return new Blob([head.buffer, s, m])
    }
    src = shrink(src, 0.8)
    mask = shrink(mask, 0.8)
  }
}

export async function unpackObject(file: Blob, meta: Pick<ObjectRecord, 'id' | 'name' | 'cm' | 'v'>): Promise<ObjectRecord> {
  const n = new DataView(await file.slice(0, 4).arrayBuffer()).getUint32(0)
  const src = file.slice(4, 4 + n, 'image/*')
  const mask = file.slice(4 + n, file.size, 'image/png')
  const cut = applyMask(await toCanvas(src), await toCanvas(mask))
  if (!cut) throw new Error('empty cutout')
  return { ...meta, src, mask, cut: await toBlob(cut) }
}

export async function packPhoto(canvas: HTMLCanvasElement) {
  for (let q = 0.92, c = canvas; ; q > 0.7 ? (q -= 0.1) : (c = shrink(c, 0.85))) {
    const b = await toBlob(c, 'image/jpeg', q)
    if (b.size < MAX) return b
  }
}
