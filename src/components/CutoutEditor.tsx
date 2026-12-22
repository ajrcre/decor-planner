import { Eraser, Lasso, Paintbrush, RotateCcw, Undo2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { ctx2d, makeCanvas } from '../lib/image'
import { clamp } from '../lib/types'
import { CmField } from './NumberField'

export interface CutoutResult {
  mask: HTMLCanvasElement
  name: string
  cm: number | null
}
interface Props {
  src: HTMLCanvasElement
  /** Null while the automatic cutout is still running. */
  mask: HTMLCanvasElement | null
  failed: boolean
  progress: number | null
  name: string
  cm: number | null
  isNew: boolean
  onCancel: () => void
  onSave: (r: CutoutResult) => Promise<void>
}
type Pt = { x: number; y: number }
type Tool = 'erase' | 'restore' | 'lasso'

const copy = (c: HTMLCanvasElement) => {
  const o = makeCanvas(c.width, c.height)
  ctx2d(o).drawImage(c, 0, 0)
  return o
}

export function CutoutEditor(p: Props) {
  const { src, mask: initial } = p
  const dialog = useRef<HTMLDialogElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const mask = useRef<HTMLCanvasElement | null>(null)
  const layer = useRef<HTMLCanvasElement | null>(null)
  const history = useRef<HTMLCanvasElement[]>([])
  const pointers = useRef(new Map<number, Pt>())
  const last = useRef<Pt | null>(null)
  const lasso = useRef<Pt[]>([])
  const pinch = useRef<{ dist: number; zoom: number; anchor: Pt } | null>(null)
  const cursor = useRef<Pt | null>(null)

  const [tool, setTool] = useState<Tool>('erase')
  const [brush, setBrush] = useState(28)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [view, setView] = useState({ zoom: 1, px: 0, py: 0 })
  const [name, setName] = useState(p.name)
  const [cm, setCm] = useState(p.cm)
  const [busy, setBusy] = useState(false)
  const [, redraw] = useState(0)
  const bump = () => redraw((n) => n + 1)

  useEffect(() => {
    const d = dialog.current!
    d.showModal()
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }))
    ro.observe(box.current!)
    return () => {
      ro.disconnect()
      d.close()
    }
  }, [])
  useEffect(() => {
    mask.current = initial && copy(initial)
    history.current = []
    if (p.failed) setTool('lasso')
    bump()
  }, [initial, p.failed])

  const fit = Math.max(0.01, Math.min((size.w - 24) / src.width, (size.h - 24) / src.height))
  const k = fit * view.zoom
  const ox = (size.w - src.width * k) / 2 + view.px
  const oy = (size.h - src.height * k) / 2 + view.py
  const toImg = (s: Pt) => ({ x: (s.x - ox) / k, y: (s.y - oy) / k })

  useEffect(() => {
    const c = canvas.current!
    const dpr = Math.min(devicePixelRatio || 1, 2)
    const w = Math.max(1, Math.round(size.w * dpr))
    const h = Math.max(1, Math.round(size.h * dpr))
    if (c.width !== w || c.height !== h) {
      c.width = w
      c.height = h
    }
    const ctx = ctx2d(c)
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, w, h)
    ctx.setTransform(k * dpr, 0, 0, k * dpr, ox * dpr, oy * dpr)
    ctx.imageSmoothingQuality = 'high'
    // Removed parts stay faintly visible, so they can be painted back.
    ctx.globalAlpha = mask.current ? 0.16 : 1
    ctx.drawImage(src, 0, 0)
    ctx.globalAlpha = 1
    if (mask.current) {
      layer.current ??= makeCanvas(1, 1)
      const l = layer.current
      if (l.width !== w || l.height !== h) {
        l.width = w
        l.height = h
      }
      const lc = ctx2d(l)
      lc.setTransform(1, 0, 0, 1, 0, 0)
      lc.globalCompositeOperation = 'source-over'
      lc.clearRect(0, 0, w, h)
      lc.setTransform(k * dpr, 0, 0, k * dpr, ox * dpr, oy * dpr)
      lc.drawImage(src, 0, 0)
      lc.globalCompositeOperation = 'destination-in'
      lc.drawImage(mask.current, 0, 0)
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.drawImage(l, 0, 0)
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const stroke = () => {
      ctx.lineWidth = 4
      ctx.strokeStyle = 'rgba(0,0,0,.6)'
      ctx.stroke()
      ctx.lineWidth = 2
      ctx.strokeStyle = '#ffc61a'
      ctx.stroke()
    }
    if (lasso.current.length > 1) {
      ctx.beginPath()
      for (const q of lasso.current) ctx.lineTo(q.x * k + ox, q.y * k + oy)
      stroke()
    }
    if (cursor.current && tool !== 'lasso' && mask.current) {
      ctx.beginPath()
      ctx.arc(cursor.current.x, cursor.current.y, brush / 2, 0, Math.PI * 2)
      stroke()
    }
  })

  function paint(a: Pt, b: Pt) {
    const ctx = ctx2d(mask.current!)
    ctx.globalCompositeOperation = tool === 'erase' ? 'destination-out' : 'source-over'
    ctx.strokeStyle = '#fff'
    ctx.lineCap = 'round'
    ctx.lineWidth = brush / k
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(b.x + 0.01, b.y)
    ctx.stroke()
    ctx.globalCompositeOperation = 'source-over'
  }
  function remember() {
    history.current.push(copy(mask.current!))
    if (history.current.length > 12) history.current.shift()
  }
  function undo() {
    const prev = history.current.pop()
    if (prev) mask.current = prev
    bump()
  }
  function showAll() {
    if (!mask.current) return
    remember()
    const ctx = ctx2d(mask.current)
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, src.width, src.height)
    setTool('lasso')
    bump()
  }

  const local = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  const zoomTo = (z: number, anchor: Pt, at: Pt) => {
    const zoom = clamp(z, 1, 8)
    if (zoom === 1) return setView({ zoom, px: 0, py: 0 })
    const nk = fit * zoom
    setView({ zoom, px: at.x - anchor.x * nk - (size.w - src.width * nk) / 2, py: at.y - anchor.y * nk - (size.h - src.height * nk) / 2 })
  }

  function down(e: React.PointerEvent) {
    if (!mask.current || e.button !== 0) return
    const s = local(e)
    box.current!.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, s)
    if (pointers.current.size === 2) {
      if (last.current) {
        undo()
        last.current = null
      }
      lasso.current = []
      cursor.current = null
      const [a, b] = [...pointers.current.values()]
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: view.zoom, anchor: toImg({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }) }
      return
    }
    if (pinch.current) return
    const q = toImg(s)
    if (tool === 'lasso') lasso.current = [q]
    else {
      remember()
      paint(q, q)
      last.current = q
    }
    cursor.current = s
    bump()
  }
  function move(e: React.PointerEvent) {
    const s = local(e)
    if (!pointers.current.has(e.pointerId)) {
      cursor.current = e.pointerType === 'mouse' ? s : null
      return bump()
    }
    pointers.current.set(e.pointerId, s)
    if (pinch.current) {
      const [a, b] = [...pointers.current.values()]
      if (b) zoomTo((pinch.current.zoom * Math.hypot(a.x - b.x, a.y - b.y)) / pinch.current.dist, pinch.current.anchor, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
      return
    }
    cursor.current = s
    const q = toImg(s)
    if (lasso.current.length) lasso.current.push(q)
    else if (last.current) {
      paint(last.current, q)
      last.current = q
    }
    bump()
  }
  function up(e: React.PointerEvent) {
    if (!pointers.current.delete(e.pointerId)) return
    if (!pointers.current.size) pinch.current = null
    const pts = lasso.current
    lasso.current = []
    last.current = null
    if (e.pointerType !== 'mouse') cursor.current = null
    const xs = pts.map((q) => q.x)
    const ys = pts.map((q) => q.y)
    if (pts.length > 8 && (Math.max(...xs) - Math.min(...xs)) * k > 20 && (Math.max(...ys) - Math.min(...ys)) * k > 20) {
      remember()
      const ctx = ctx2d(mask.current!)
      ctx.globalCompositeOperation = 'destination-in'
      ctx.fillStyle = '#fff'
      ctx.beginPath()
      for (const q of pts) ctx.lineTo(q.x, q.y)
      ctx.closePath()
      ctx.fill()
      ctx.globalCompositeOperation = 'source-over'
      setTool('erase')
    }
    bump()
  }

  const loading = !initial
  const hint = loading
    ? p.progress != null
      ? `מורידים את כלי החיתוך, פעם אחת בלבד: ${Math.round(p.progress * 100)}%`
      : 'מפרידים את החפץ מהרקע…'
    : p.failed
      ? 'החיתוך האוטומטי לא הצליח. הקיפו את החפץ בקו, ואז נקו את השוליים במחק.'
      : { erase: 'מחקו שאריות רקע. צביטה או גלגלת מקרבות.', restore: 'צבעו חלקים שנחתכו בטעות כדי להחזיר אותם.', lasso: 'הקיפו את החפץ. כל מה שמחוץ לקו יוסר.' }[tool]

  return (
    <dialog ref={dialog} className="editor" aria-label="חיתוך החפץ" onCancel={(e) => { e.preventDefault(); p.onCancel() }}>
      <header className="editor-head">
        <h2>חיתוך החפץ</h2>
        <p aria-live="polite">{hint}</p>
      </header>
      <div
        ref={box}
        className={`editor-stage ${loading ? 'loading' : ''}`}
        dir="ltr"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onPointerLeave={() => { cursor.current = null; bump() }}
        onWheel={(e) => {
          const r = box.current!.getBoundingClientRect()
          const at = { x: e.clientX - r.left, y: e.clientY - r.top }
          zoomTo(view.zoom * Math.exp(-e.deltaY * 0.0018), toImg(at), at)
        }}
      >
        <canvas ref={canvas} />
        {loading && <div className="bar"><i style={p.progress != null ? { width: `${p.progress * 100}%`, animation: 'none' } : undefined} /></div>}
      </div>
      <div className="editor-tools">
        <div className="segmented" role="group" aria-label="כלי">
          {([['erase', 'מחיקה', Eraser], ['restore', 'החזרה', Paintbrush], ['lasso', 'הקפה', Lasso]] as const).map(([id, label, Icon]) => (
            <button key={id} disabled={loading} aria-pressed={tool === id} onClick={() => setTool(id)}>
              <Icon size={17} /> {label}
            </button>
          ))}
        </div>
        <label className="slider active brush" style={{ visibility: tool === 'lasso' ? 'hidden' : undefined }}>
          <span>מברשת</span>
          <input type="range" dir="ltr" min={6} max={110} value={brush} onChange={(e) => setBrush(Number(e.target.value))} />
        </label>
        <button className="btn" disabled={loading || !history.current.length} onClick={undo}>
          <Undo2 size={17} /> ביטול
        </button>
        <button className="btn" disabled={loading} onClick={showAll}>
          <RotateCcw size={17} /> כל התמונה
        </button>
      </div>
      <footer className="editor-foot">
        <label className="name-field">
          <span>שם</span>
          <input value={name} maxLength={40} placeholder="למשל: פוטוס" onChange={(e) => setName(e.target.value)} />
        </label>
        <CmField label="גובה אמיתי" value={cm} placeholder="לא חובה" onCommit={setCm} />
        <div className="row">
          <button
            className="btn primary"
            disabled={loading || busy}
            onClick={async () => {
              setBusy(true)
              await p.onSave({ mask: mask.current!, name: name.trim(), cm })
              setBusy(false)
            }}
          >
            {p.isNew ? 'הנחה על המדף' : 'שמירה'}
          </button>
          <button className="btn" onClick={p.onCancel}>
            סגירה
          </button>
        </div>
      </footer>
    </dialog>
  )
}
