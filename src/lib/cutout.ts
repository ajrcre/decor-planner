import type { CutoutReply } from './cutout.worker'
import { ctx2d, makeCanvas } from './image'

// Phones get a smaller input: the memory a run needs grows with its area.
const SIZE = matchMedia('(pointer: coarse)').matches ? 640 : 768

let worker: Worker | null = null
let nextId = 1
let onProgress: (v: number | null) => void = () => {}
const pending = new Map<number, { resolve: (a: Uint8ClampedArray<ArrayBuffer>) => void; reject: (e: Error) => void }>()

export const onModelProgress = (fn: typeof onProgress) => {
  onProgress = fn
}

function getWorker() {
  if (worker) return worker
  worker = new Worker(new URL('./cutout.worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = (e: MessageEvent<CutoutReply>) => {
    const m = e.data
    if (m.type === 'progress') return onProgress(m.value < 1 ? m.value : null)
    const p = pending.get(m.id)
    pending.delete(m.id)
    if (m.type === 'done') p?.resolve(m.alpha)
    else p?.reject(new Error(m.message))
  }
  worker.onerror = (e) => {
    for (const p of pending.values()) p.reject(new Error(e.message || 'worker failed'))
    pending.clear()
    worker?.terminate()
    worker = null
  }
  return worker
}

/** Returns a canvas the size of `src` whose alpha marks the main object. */
export async function autoMask(src: HTMLCanvasElement) {
  const small = makeCanvas(SIZE, SIZE)
  const ctx = ctx2d(small, true)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(src, 0, 0, SIZE, SIZE)
  const rgba = ctx.getImageData(0, 0, SIZE, SIZE)
  const alpha = await new Promise<Uint8ClampedArray<ArrayBuffer>>((resolve, reject) => {
    const id = nextId++
    pending.set(id, { resolve, reject })
    getWorker().postMessage({ id, n: SIZE, rgba: rgba.data })
  })
  for (let i = 0; i < alpha.length; i++) rgba.data[i * 4 + 3] = alpha[i]
  ctx.putImageData(rgba, 0, 0)
  const mask = makeCanvas(src.width, src.height)
  const mctx = ctx2d(mask)
  mctx.imageSmoothingQuality = 'high'
  mctx.drawImage(small, 0, 0, mask.width, mask.height)
  return mask
}
