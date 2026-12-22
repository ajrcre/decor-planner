import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { fromItemSpace, nearestShelf, pxPerCm, shelfY, toItemSpace } from '../lib/geometry'
import { drawScene } from '../lib/render'
import { aspectOf, assets, beginGesture, edit, endGesture, getState, patchItem, placeObject, set, useStore } from '../lib/store'
import { clamp, uid, type Item, type Shelf } from '../lib/types'

type Pt = { x: number; y: number }
type Gesture =
  | { kind: 'move'; start: Pt; item: Item; cm: number | null; moved: boolean }
  | { kind: 'resize'; item: Item; dist: number }
  | { kind: 'pinch-item'; item: Item; dist: number }
  | { kind: 'pinch-view'; dist: number; anchor: Pt; zoom: number }
  | { kind: 'pan'; start: Pt; px: number; py: number; moved: boolean }
  | { kind: 'draw'; start: Pt; id: string | null }
  | { kind: 'shelf'; start: Pt; shelf: Shelf; part: 'a' | 'b' | 'all' }

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y)
const mid = (a: Pt, b: Pt) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

export function Stage() {
  const { scene, selected, mode } = useStore()
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [view, setView] = useState({ zoom: 1, px: 0, py: 0 })
  const [snapped, setSnapped] = useState<string | null>(null)
  const pointers = useRef(new Map<number, Pt>())
  const gesture = useRef<Gesture | null>(null)

  const photo = scene.photo!
  const margin = size.w > 700 ? 28 : 8
  const fit = Math.max(0.01, Math.min((size.w - margin * 2) / photo.w, (size.h - margin * 2) / photo.h))
  const k = fit * view.zoom
  const ox = (size.w - photo.w * k) / 2 + view.px
  const oy = (size.h - photo.h * k) / 2 + view.py
  const toPhoto = (p: Pt) => ({ x: (p.x - ox) / k, y: (p.y - oy) / k })
  const toScreen = (p: Pt) => ({ x: p.x * k + ox, y: p.y * k + oy })

  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }))
    ro.observe(box.current!)
    return () => ro.disconnect()
  }, [])
  useEffect(() => setView({ zoom: 1, px: 0, py: 0 }), [photo.id])

  useLayoutEffect(() => {
    const c = canvas.current!
    const dpr = Math.min(devicePixelRatio || 1, 2.5)
    const w = Math.round(size.w * dpr)
    const h = Math.round(size.h * dpr)
    if (c.width !== w || c.height !== h) {
      c.width = w
      c.height = h
    }
    const ctx = c.getContext('2d')!
    ctx.clearRect(0, 0, w, h)
    drawScene(ctx, scene, k * dpr, ox * dpr, oy * dpr)
  })

  /** Zooms so that photo point `anchor` ends up under screen point `at`. */
  function zoomTo(zoom: number, anchor: Pt, at: Pt) {
    const z = clamp(zoom, 1, 6)
    if (z === 1) return setView({ zoom: 1, px: 0, py: 0 })
    const nk = fit * z
    pan(z, at.x - anchor.x * nk - (size.w - photo.w * nk) / 2, at.y - anchor.y * nk - (size.h - photo.h * nk) / 2)
  }
  function pan(zoom: number, px: number, py: number) {
    const mx = Math.max(0, (photo.w * fit * zoom - size.w) / 2 + margin)
    const my = Math.max(0, (photo.h * fit * zoom - size.h) / 2 + margin)
    setView({ zoom, px: clamp(px, -mx, mx), py: clamp(py, -my, my) })
  }
  const zoomRef = useRef(zoomTo)
  zoomRef.current = zoomTo
  const toPhotoRef = useRef(toPhoto)
  toPhotoRef.current = toPhoto
  const zoomNow = useRef(view.zoom)
  zoomNow.current = view.zoom

  useEffect(() => {
    const el = box.current!
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = el.getBoundingClientRect()
      const at = { x: e.clientX - r.left, y: e.clientY - r.top }
      zoomRef.current(zoomNow.current * Math.exp(-e.deltaY * 0.0018), toPhotoRef.current(at), at)
    }
    const block = (e: Event) => e.preventDefault()
    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('gesturestart', block)
    return () => {
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('gesturestart', block)
    }
  }, [])

  const local = (e: { clientX: number; clientY: number }) => {
    const r = box.current!.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  function inBox(it: Item, p: Pt, pad: number) {
    const q = toItemSpace(it, p.x, p.y)
    const w = it.h * aspectOf(it.objId)
    return Math.abs(q.x) <= w / 2 + pad && q.y >= -pad && q.y <= it.h + pad
  }
  function touchesPixels(it: Item, p: Pt, pad: number) {
    const a = assets.get(it.objId)
    if (!a || !inBox(it, p, pad)) return false
    const q = toItemSpace(it, p.x, p.y)
    const s = a.img.height / it.h
    const cx = (it.flip ? -q.x : q.x) * s + a.img.width / 2
    const cy = a.img.height - q.y * s
    const r = pad * s
    for (const [dx, dy] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) {
      const x = Math.round(cx + dx)
      const y = Math.round(cy + dy)
      if (x >= 0 && y >= 0 && x < a.img.width && y < a.img.height && a.alpha.data[(y * a.img.width + x) * 4 + 3] > 60) return true
    }
    return false
  }
  /** The topmost object under the point, by its visible pixels; then anywhere in the selected object's frame. */
  function hit(p: Pt, touch: boolean) {
    const top = [...scene.items].reverse()
    const pad = (touch ? 12 : 4) / k
    return top.find((i) => touchesPixels(i, p, pad)) ?? top.find((i) => i.id === selected && inBox(i, p, pad))
  }

  function onPointerDown(e: React.PointerEvent) {
    if (e.button !== 0) return
    const s = local(e)
    box.current!.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, s)
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()

    if (pointers.current.size === 2) return startPinch()
    if (pointers.current.size > 2) return
    const p = toPhoto(s)
    const touch = e.pointerType === 'touch'

    if (mode === 'shelves') {
      const reach = touch ? 26 : 14
      for (const shelf of scene.shelves) {
        const a = toScreen({ x: shelf.x1, y: shelf.y1 })
        const b = toScreen({ x: shelf.x2, y: shelf.y2 })
        const part = dist(a, s) < reach ? 'a' : dist(b, s) < reach ? 'b' : null
        const onLine = s.x > Math.min(a.x, b.x) && s.x < Math.max(a.x, b.x) && Math.abs(shelfY(shelf, p.x) - p.y) * k < reach * 0.7
        if (part || onLine) {
          beginGesture()
          gesture.current = { kind: 'shelf', start: p, shelf, part: part ?? 'all' }
          return
        }
      }
      beginGesture()
      gesture.current = { kind: 'draw', start: p, id: null }
      return
    }

    const sel = scene.items.find((i) => i.id === selected)
    if (sel && corners(sel).slice(2).some((c) => dist(toScreen(c), s) < (touch ? 24 : 12))) {
      beginGesture()
      gesture.current = { kind: 'resize', item: sel, dist: dist(p, sel) }
      return
    }
    const it = hit(p, touch)
    if (it) {
      set({ selected: it.id })
      beginGesture()
      const ppc = pxPerCm(scene, it.x, it.y)
      gesture.current = { kind: 'move', start: p, item: it, cm: ppc && it.h / ppc, moved: false }
    } else {
      gesture.current = { kind: 'pan', start: s, px: view.px, py: view.py, moved: false }
    }
  }

  function startPinch() {
    const [a, b] = [...pointers.current.values()]
    const g = gesture.current
    const now = getState()
    // A second finger while drawing means the person wanted to zoom, not to draw a shelf.
    if (g?.kind === 'draw' && g.id) edit((s) => ({ ...s, shelves: s.shelves.filter((x) => x.id !== g.id) }))
    const m = toPhoto(mid(a, b))
    const sel = mode === 'arrange' ? now.scene.items.find((i) => i.id === now.selected) : undefined
    if (sel && inBox(sel, m, 60 / k)) {
      beginGesture()
      gesture.current = { kind: 'pinch-item', item: sel, dist: dist(a, b) }
    } else {
      endGesture()
      gesture.current = { kind: 'pinch-view', dist: dist(a, b), anchor: m, zoom: view.zoom }
    }
  }

  const limitH = (h: number) => clamp(h, photo.h * 0.015, photo.h * 1.5)

  function onPointerMove(e: React.PointerEvent) {
    if (!pointers.current.has(e.pointerId)) return
    const s = local(e)
    pointers.current.set(e.pointerId, s)
    const g = gesture.current
    if (!g) return
    const p = toPhoto(s)
    const [a, b] = [...pointers.current.values()]

    switch (g.kind) {
      case 'move': {
        const slop = e.pointerType === 'touch' ? 6 : 3
        if (!g.moved && dist(p, g.start) * k < slop) return
        g.moved = true
        const x = clamp(g.item.x + p.x - g.start.x, 0, photo.w)
        let y = clamp(g.item.y + p.y - g.start.y, 0, photo.h * 1.1)
        const near = nearestShelf(scene.shelves, x, y)
        const snap = !e.altKey && near && near.dist * k < 12
        if (snap) y = shelfY(near.shelf, x)
        setSnapped(snap ? near.shelf.id : null)
        const ppc = pxPerCm(scene, x, y)
        patchItem(g.item.id, { x, y, h: g.cm && ppc ? g.cm * ppc : g.item.h })
        return
      }
      case 'resize':
        return patchItem(g.item.id, { h: limitH((g.item.h * dist(p, g.item)) / g.dist) })
      case 'pinch-item':
        if (b) patchItem(g.item.id, { h: limitH((g.item.h * dist(a, b)) / g.dist) })
        return
      case 'pinch-view':
        if (b) zoomTo((g.zoom * dist(a, b)) / g.dist, g.anchor, mid(a, b))
        return
      case 'pan':
        if (dist(s, g.start) > 4) g.moved = true
        if (g.moved && view.zoom > 1) pan(view.zoom, g.px + s.x - g.start.x, g.py + s.y - g.start.y)
        return
      case 'draw': {
        const end = { x2: clamp(p.x, 0, photo.w), y2: clamp(p.y, 0, photo.h) }
        if (g.id) {
          edit((sc) => ({ ...sc, shelves: sc.shelves.map((x) => (x.id === g.id ? { ...x, ...end } : x)) }))
        } else if (dist(p, g.start) * k > 12) {
          g.id = uid()
          const line = { id: g.id, x1: clamp(g.start.x, 0, photo.w), y1: clamp(g.start.y, 0, photo.h), ...end }
          edit((sc) => ({ ...sc, shelves: [...sc.shelves, line] }))
        }
        return
      }
      case 'shelf': {
        const dx = p.x - g.start.x
        const dy = p.y - g.start.y
        const o = g.shelf
        const next = {
          ...o,
          ...(g.part !== 'b' && { x1: clamp(o.x1 + dx, 0, photo.w), y1: clamp(o.y1 + dy, 0, photo.h) }),
          ...(g.part !== 'a' && { x2: clamp(o.x2 + dx, 0, photo.w), y2: clamp(o.y2 + dy, 0, photo.h) }),
        }
        edit((sc) => ({ ...sc, shelves: sc.shelves.map((x) => (x.id === o.id ? next : x)) }))
      }
    }
  }

  function onPointerUp(e: React.PointerEvent) {
    if (!pointers.current.delete(e.pointerId)) return
    const g = gesture.current
    if (g?.kind === 'pan' && !g.moved) set({ selected: null })
    if (g?.kind === 'draw' && g.id) {
      edit((s) => ({ ...s, shelves: s.shelves.filter((x) => x.id !== g.id || Math.abs(x.x2 - x.x1) * k > 40) }))
    }
    gesture.current = null
    setSnapped(null)
    endGesture()
  }

  function corners(it: Item) {
    const w = (it.h * aspectOf(it.objId)) / 2
    return [fromItemSpace(it, -w, 0), fromItemSpace(it, w, 0), fromItemSpace(it, w, it.h), fromItemSpace(it, -w, it.h)]
  }

  const sel = mode === 'arrange' ? scene.items.find((i) => i.id === selected) : undefined
  return (
    <div
      ref={box}
      className={`stage ${mode === 'shelves' ? 'drawing' : ''}`}
      dir="ltr"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDragOver={(e) => e.dataTransfer.types.includes('text/object') && e.preventDefault()}
      onDrop={(e) => {
        const id = e.dataTransfer.getData('text/object')
        if (!id) return
        e.preventDefault()
        e.stopPropagation()
        placeObject(id, toPhoto(local(e)))
      }}
    >
      <canvas ref={canvas} role="img" aria-label="תמונת המדפים עם החפצים שהונחו עליהם" />
      <svg className="overlay" width={size.w} height={size.h} aria-hidden="true">
        {mode === 'shelves' &&
          scene.shelves.map((s) => (
            <ShelfLine key={s.id} a={toScreen({ x: s.x1, y: s.y1 })} b={toScreen({ x: s.x2, y: s.y2 })} cm={scene.unitCm} />
          ))}
        {scene.shelves
          .filter((s) => s.id === snapped)
          .map((s) => {
            const a = toScreen({ x: s.x1, y: s.y1 })
            const b = toScreen({ x: s.x2, y: s.y2 })
            return <line key={s.id} className="snap" x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
          })}
        {sel && <Selection pts={corners(sel).map(toScreen)} cm={(pxPerCm(scene, sel.x, sel.y) && sel.h / pxPerCm(scene, sel.x, sel.y)!) || null} />}
      </svg>
      {mode === 'shelves' &&
        scene.shelves.map((s) => {
          const c = toScreen({ x: s.x1 + (s.x2 - s.x1) * 0.5, y: s.y1 + (s.y2 - s.y1) * 0.5 })
          return (
            <button
              key={s.id}
              className="shelf-remove"
              style={{ left: c.x, top: c.y }}
              aria-label="מחיקת סימון המדף"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => edit((sc) => ({ ...sc, shelves: sc.shelves.filter((x) => x.id !== s.id) }))}
            >
              ×
            </button>
          )
        })}
      {view.zoom > 1.01 && (
        <button className="btn small zoom-reset" onPointerDown={(e) => e.stopPropagation()} onClick={() => setView({ zoom: 1, px: 0, py: 0 })}>
          כל התמונה
        </button>
      )}
    </div>
  )
}

function ShelfLine({ a, b, cm }: { a: Pt; b: Pt; cm: number | null }) {
  const len = dist(a, b) || 1
  const n = { x: -(b.y - a.y) / len, y: (b.x - a.x) / len }
  const ticks = []
  if (cm && (len / cm) * 10 > 5) {
    for (let c = 10; c < cm; c += 10) {
      const t = c / cm
      const size = c % 50 === 0 ? 9 : 5
      const p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
      ticks.push(`M${p.x} ${p.y}l${n.x * size} ${n.y * size}`)
    }
  }
  const d = `M${a.x} ${a.y}L${b.x} ${b.y}${ticks.join('')}`
  return (
    <g>
      <path className="casing" d={d} />
      <path className="tape" d={d} />
      {[a, b].map((p, i) => (
        <circle key={i} className="handle" cx={p.x} cy={p.y} r={7} />
      ))}
    </g>
  )
}

function Selection({ pts, cm }: { pts: Pt[]; cm: number | null }) {
  const [bl, br, tr, tl] = pts
  const len = dist(bl, tl) || 1
  const up = { x: (tl.x - bl.x) / len, y: (tl.y - bl.y) / len }
  const out = { x: up.y, y: -up.x }
  // The dimension line sits left of the object, or to its right near the photo's edge.
  const flip = Math.min(bl.x, tl.x) < 70
  const o = flip ? { x: -out.x * 14, y: -out.y * 14 } : { x: out.x * 14, y: out.y * 14 }
  const [p, q] = flip ? [br, tr] : [bl, tl]
  const p1 = { x: p.x + o.x, y: p.y + o.y }
  const q1 = { x: q.x + o.x, y: q.y + o.y }
  const t = { x: o.x * 0.36, y: o.y * 0.36 }
  const d = `M${p1.x} ${p1.y}L${q1.x} ${q1.y}M${p1.x - t.x} ${p1.y - t.y}l${t.x * 2} ${t.y * 2}M${q1.x - t.x} ${q1.y - t.y}l${t.x * 2} ${t.y * 2}`
  const label = { x: (p1.x + q1.x) / 2 + o.x * 1.9, y: (p1.y + q1.y) / 2 + o.y * 1.9 }
  const frame = pts.map((c) => `${c.x},${c.y}`).join(' ')
  return (
    <g>
      <polygon className="frame-casing" points={frame} />
      <polygon className="frame" points={frame} />
      {cm && (
        <>
          <path className="casing" d={d} />
          <path className="tape" d={d} />
          <rect className="tag" x={label.x - 25} y={label.y - 11} width={50} height={22} rx={3} />
          <text className="tag-text" x={label.x} y={label.y + 4.5} direction="rtl">
            {Math.round(cm)} ס״מ
          </text>
        </>
      )}
      {[tl, tr].map((c, i) => (
        <circle key={i} className="handle" cx={c.x} cy={c.y} r={7} />
      ))}
    </g>
  )
}

