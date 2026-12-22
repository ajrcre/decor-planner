export function makeCanvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w))
  c.height = Math.max(1, Math.round(h))
  return c
}

export const ctx2d = (c: HTMLCanvasElement, read = false) =>
  c.getContext('2d', read ? { willReadFrequently: true } : undefined)!

/** Decodes through <img>, which applies EXIF rotation in every browser. */
export async function loadImage(blob: Blob) {
  const url = URL.createObjectURL(blob)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return img
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Decodes an image and scales it down so its longer side is at most `max`. */
export async function toCanvas(blob: Blob, max = Infinity) {
  const img = await loadImage(blob)
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight))
  const c = makeCanvas(img.naturalWidth * k, img.naturalHeight * k)
  const ctx = ctx2d(c)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, c.width, c.height)
  return c
}

export const toBlob = (c: HTMLCanvasElement, type = 'image/png', quality?: number) =>
  new Promise<Blob>((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new Error('encode failed'))), type, quality),
  )

export function hasTransparency(c: HTMLCanvasElement) {
  const d = ctx2d(c).getImageData(0, 0, c.width, c.height).data
  let clear = 0
  for (let i = 3; i < d.length; i += 4) if (d[i] < 16) clear++
  return clear > (d.length / 4) * 0.02
}

/** Applies the mask's alpha to the photo and trims the empty margins. Null when nothing is left. */
export function applyMask(src: HTMLCanvasElement, mask: HTMLCanvasElement) {
  const { width: w, height: h } = src
  const full = makeCanvas(w, h)
  const ctx = ctx2d(full, true)
  ctx.drawImage(src, 0, 0)
  ctx.globalCompositeOperation = 'destination-in'
  ctx.drawImage(mask, 0, 0, w, h)
  const d = ctx.getImageData(0, 0, w, h).data
  let x0 = w, y0 = h, x1 = -1, y1 = -1
  for (let y = 0, i = 3; y < h; y++)
    for (let x = 0; x < w; x++, i += 4)
      if (d[i] > 40) {
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        y1 = y
      }
  if (x1 - x0 < 4 || y1 - y0 < 4) return null
  const out = makeCanvas(x1 - x0 + 1, y1 - y0 + 1)
  ctx2d(out).drawImage(full, -x0, -y0)
  return out
}
