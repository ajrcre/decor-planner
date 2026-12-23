import { ctx2d, makeCanvas } from './image'
import { assets, photoImg } from './store'
import type { Item, Scene } from './types'

const tinted = new Map<string, { key: string; src: HTMLCanvasElement; out: HTMLCanvasElement }>()

/** Brightness and warmth are computed per pixel because Safari lacks canvas filters. */
function adjusted(it: Item, img: HTMLCanvasElement) {
  if (!it.bright && !it.warm) return img
  const key = `${it.bright}|${it.warm}`
  const hit = tinted.get(it.id)
  if (hit?.key === key && hit.src === img) return hit.out
  const out = makeCanvas(img.width, img.height)
  const ctx = ctx2d(out, true)
  ctx.drawImage(img, 0, 0)
  const data = ctx.getImageData(0, 0, out.width, out.height)
  const gain = 2 ** (it.bright * 1.2)
  const gains = [gain * (1 + it.warm * 0.22), gain * (1 + it.warm * 0.04), gain * (1 - it.warm * 0.26)]
  const luts = gains.map((g) => Uint8ClampedArray.from({ length: 256 }, (_, v) => v * g))
  const d = data.data
  for (let i = 0; i < d.length; i += 4) {
    d[i] = luts[0][d[i]]
    d[i + 1] = luts[1][d[i + 1]]
    d[i + 2] = luts[2][d[i + 2]]
  }
  ctx.putImageData(data, 0, 0)
  tinted.set(it.id, { key, src: img, out })
  return out
}

/** Draws the photo and its objects. `k` is canvas pixels per photo pixel; (ox, oy) is the photo's corner. */
export function drawScene(ctx: CanvasRenderingContext2D, scene: Scene, k: number, ox = 0, oy = 0) {
  if (!scene.photo || !photoImg) return
  ctx.imageSmoothingQuality = 'high'
  ctx.save()
  ctx.beginPath()
  ctx.rect(ox, oy, scene.photo.w * k, scene.photo.h * k)
  ctx.clip()
  ctx.drawImage(photoImg, ox, oy, scene.photo.w * k, scene.photo.h * k)
  for (const it of scene.items) {
    const a = assets.get(it.objId)
    if (!a) continue
    const h = it.h * k
    const w = (h * a.img.width) / a.img.height
    ctx.save()
    ctx.translate(ox + it.x * k, oy + it.y * k)
    ctx.rotate((it.rot * Math.PI) / 180)
    if (it.flip) ctx.scale(-1, 1)
    if (it.shadow > 0) {
      const r = Math.max(2, a.base.width * w * 0.6)
      ctx.save()
      ctx.translate(a.base.offset * w, -r * 0.03)
      ctx.scale(1, 0.13)
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r)
      g.addColorStop(0, `rgba(0,0,0,${0.75 * it.shadow})`)
      g.addColorStop(0.7, `rgba(0,0,0,${0.5 * it.shadow})`)
      g.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(0, 0, r, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
      ctx.shadowColor = `rgba(0,0,0,${0.55 * it.shadow})`
      ctx.shadowBlur = h * 0.07
      ctx.shadowOffsetX = h * 0.015
      ctx.shadowOffsetY = h * 0.01
    }
    ctx.drawImage(adjusted(it, a.img), -w / 2, -h, w, h)
    ctx.restore()
  }
  // Posts stand in front of the shelves, so the photo is drawn again over the objects there.
  if (scene.posts.length && scene.items.length) {
    ctx.beginPath()
    for (const p of scene.posts) {
      const len = Math.hypot(p.x2 - p.x1, p.y2 - p.y1) || 1
      const nx = ((p.y1 - p.y2) / len) * (p.w / 2)
      const ny = ((p.x2 - p.x1) / len) * (p.w / 2)
      // All posts wind the same way, so overlapping ones do not cancel out.
      ctx.moveTo(ox + (p.x1 + nx) * k, oy + (p.y1 + ny) * k)
      ctx.lineTo(ox + (p.x2 + nx) * k, oy + (p.y2 + ny) * k)
      ctx.lineTo(ox + (p.x2 - nx) * k, oy + (p.y2 - ny) * k)
      ctx.lineTo(ox + (p.x1 - nx) * k, oy + (p.y1 - ny) * k)
      ctx.closePath()
    }
    ctx.clip()
    ctx.drawImage(photoImg, ox, oy, scene.photo.w * k, scene.photo.h * k)
  }
  ctx.restore()
}
