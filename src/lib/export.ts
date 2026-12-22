import { ctx2d, makeCanvas, toBlob } from './image'
import { drawScene } from './render'
import { getState, toast } from './store'

export async function exportImage() {
  const { scene } = getState()
  if (!scene.photo) return
  const c = makeCanvas(scene.photo.w, scene.photo.h)
  drawScene(ctx2d(c), scene, 1)
  const file = new File([await toBlob(c, 'image/jpeg', 0.93)], 'shelf-plan.jpg', { type: 'image/jpeg' })
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      return await navigator.share({ files: [file] })
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
    }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file)
  a.download = file.name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
  toast('התמונה נשמרה בהורדות')
}
