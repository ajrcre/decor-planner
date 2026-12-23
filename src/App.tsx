import { Download, ImageUp, Redo2, Rows3, Undo2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { CutoutEditor, type CutoutResult } from './components/CutoutEditor'
import { FileButton } from './components/FileButton'
import { ItemTools } from './components/ItemTools'
import { Library } from './components/Library'
import { ShelfPanel } from './components/ShelfPanel'
import { Stage } from './components/Stage'
import { SyncButton, SyncChoice } from './components/Sync'
import { Welcome } from './components/Welcome'
import { autoMask, onModelProgress } from './lib/cutout'
import { exportImage } from './lib/export'
import { applyMask, ctx2d, hasTransparency, makeCanvas, toBlob, toCanvas } from './lib/image'
import { assets, duplicateItem, getState, patchItem, placeObject, redo, removeItem, reorderItem, saveObject, set, setPhoto, toast, undo, useStore } from './lib/store'
import { uid } from './lib/types'

const OBJECT_MAX = 1400
const BAD_FILE = 'לא הצלחנו לפתוח את הקובץ. נסו תמונת JPG או PNG.'

interface Editing {
  id: string
  isNew: boolean
  src: HTMLCanvasElement
  mask: HTMLCanvasElement | null
  failed: boolean
  name: string
  cm: number | null
}

function solidMask(src: HTMLCanvasElement) {
  const m = makeCanvas(src.width, src.height)
  const ctx = ctx2d(m)
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, m.width, m.height)
  return m
}

/** Images that already have a transparent background keep it; others go through the model. */
async function cutout(src: HTMLCanvasElement) {
  if (hasTransparency(src)) return { mask: solidMask(src), failed: false }
  try {
    const mask = await autoMask(src)
    if (applyMask(src, mask)) return { mask, failed: false }
  } catch (e) {
    console.error(e)
  }
  return { mask: solidMask(src), failed: true }
}

async function store(id: string, src: HTMLCanvasElement, r: CutoutResult) {
  const cut = applyMask(src, r.mask)
  if (!cut) return false
  const [s, m, c] = await Promise.all([toBlob(src), toBlob(r.mask), toBlob(cut)])
  await saveObject({ id, name: r.name, cm: r.cm, v: uid(), src: s, mask: m, cut: c })
  return true
}

export function App() {
  const { ready, scene, selected, mode, canUndo, canRedo, toast: note } = useStore()
  const [editing, setEditing] = useState<Editing | null>(null)
  const [pending, setPending] = useState(0)
  const [progress, setProgress] = useState<number | null>(null)
  const [dropping, setDropping] = useState(false)
  const editingRef = useRef(editing)
  editingRef.current = editing

  useEffect(() => onModelProgress(setProgress), [])

  async function onPhoto([file]: File[]) {
    try {
      await setPhoto(file)
    } catch {
      toast(BAD_FILE)
    }
  }

  async function onAdd(files: File[]) {
    if (files.length === 1) {
      try {
        const src = await toCanvas(files[0], OBJECT_MAX)
        const id = uid()
        setEditing({ id, isNew: true, src, mask: null, failed: false, name: '', cm: null })
        const r = await cutout(src)
        setEditing((e) => (e?.id === id ? { ...e, ...r } : e))
      } catch {
        toast(BAD_FILE)
      }
      return
    }
    setPending((n) => n + files.length)
    let bad = 0
    let failed = 0
    for (const file of files) {
      try {
        const src = await toCanvas(file, OBJECT_MAX)
        const r = await cutout(src)
        if (r.failed) failed++
        await store(uid(), src, { mask: r.mask, name: '', cm: null })
      } catch {
        bad++
      }
      setPending((n) => n - 1)
    }
    if (bad) toast(bad === 1 ? 'קובץ אחד לא נפתח. נסו תמונת JPG או PNG.' : `${bad} קבצים לא נפתחו. נסו תמונות JPG או PNG.`)
    else if (failed) toast('חלק מהחפצים לא נחתכו אוטומטית. אפשר לחתוך אותם דרך עריכה.')
  }

  async function onEdit(objId: string) {
    const rec = assets.get(objId)?.rec
    if (!rec) return
    const [src, mask] = await Promise.all([toCanvas(rec.src), toCanvas(rec.mask)])
    setEditing({ id: rec.id, isNew: false, src, mask, failed: false, name: rec.name, cm: rec.cm })
  }

  async function onSave(r: CutoutResult) {
    const e = editing!
    try {
      if (!(await store(e.id, e.src, r))) return toast('לא נשאר חפץ בתמונה. החזירו חלק ממנו ונסו שוב.')
    } catch {
      return toast('השמירה במכשיר נכשלה. ייתכן שנגמר המקום.')
    }
    setEditing(null)
    if (e.isNew) placeObject(e.id)
  }

  const handlers = useRef({ onAdd, onPhoto })
  handlers.current = { onAdd, onPhoto }

  useEffect(() => {
    const take = (list?: FileList | null) => {
      const files = [...(list ?? [])].filter((f) => f.type.startsWith('image/'))
      if (!files.length || editingRef.current) return
      if (getState().scene.photo) handlers.current.onAdd(files)
      else handlers.current.onPhoto(files)
    }
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (editingRef.current || (t instanceof HTMLInputElement && t.type !== 'range' && t.type !== 'file')) return
      const mod = e.ctrlKey || e.metaKey
      // Physical codes, because a Hebrew keyboard layout reports different letters.
      if (mod && e.code === 'KeyZ') {
        e.preventDefault()
        return e.shiftKey ? redo() : undo()
      }
      if (mod && e.code === 'KeyY') {
        e.preventDefault()
        return redo()
      }
      const { scene, selected } = getState()
      const it = scene.items.find((i) => i.id === selected)
      if (!it) return
      if (mod && e.code === 'KeyD') {
        e.preventDefault()
        return duplicateItem(it.id)
      }
      if (e.code === 'Delete' || e.code === 'Backspace') {
        e.preventDefault()
        return removeItem(it.id)
      }
      if (e.code === 'Escape') return set({ selected: null })
      if (e.code === 'BracketRight') return reorderItem(it.id, 1)
      if (e.code === 'BracketLeft') return reorderItem(it.id, -1)
      const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
      const dir = arrows[e.code]
      if (!dir || t instanceof HTMLInputElement) return
      e.preventDefault()
      const step = (scene.photo!.w / 800) * (e.shiftKey ? 10 : 1)
      patchItem(it.id, { x: it.x + dir[0] * step, y: it.y + dir[1] * step })
    }
    const isFile = (e: DragEvent) => e.dataTransfer?.types.includes('Files')
    const over = (e: DragEvent) => {
      if (!isFile(e)) return
      e.preventDefault()
      setDropping(true)
    }
    const leave = (e: DragEvent) => !e.relatedTarget && setDropping(false)
    const drop = (e: DragEvent) => {
      setDropping(false)
      if (!isFile(e)) return
      e.preventDefault()
      take(e.dataTransfer?.files)
    }
    const paste = (e: ClipboardEvent) => take(e.clipboardData?.files)
    addEventListener('keydown', onKey)
    addEventListener('dragover', over)
    addEventListener('dragleave', leave)
    addEventListener('drop', drop)
    addEventListener('paste', paste)
    return () => {
      removeEventListener('keydown', onKey)
      removeEventListener('dragover', over)
      removeEventListener('dragleave', leave)
      removeEventListener('drop', drop)
      removeEventListener('paste', paste)
    }
  }, [])

  if (!ready) return null
  const item = scene.items.find((i) => i.id === selected)

  return (
    <div className={`app ${scene.photo ? '' : 'is-empty'}`}>
      <header className="topbar">
        <strong className="brand">מדף</strong>
        {!scene.photo && <span className="spacer" />}
        {scene.photo && (
          <>
            <button className="icon-btn" disabled={!canUndo} onClick={undo} aria-label="ביטול" title="ביטול">
              <Undo2 size={19} />
            </button>
            <button className="icon-btn" disabled={!canRedo} onClick={redo} aria-label="ביצוע מחדש" title="ביצוע מחדש">
              <Redo2 size={19} />
            </button>
            <span className="spacer" />
            <FileButton className="btn quiet" onFiles={onPhoto} label="החלפת תמונה">
              <ImageUp size={18} /> <span className="wide">החלפת תמונה</span>
            </FileButton>
            <button className="btn quiet" aria-pressed={mode === 'shelves'} onClick={() => set({ mode: mode === 'shelves' ? 'arrange' : 'shelves', selected: null })}>
              <Rows3 size={18} /> <span>מדפים</span>
            </button>
            <button className="btn quiet" aria-label="שמירת תמונה" onClick={() => exportImage().catch(() => toast('יצירת התמונה נכשלה. נסו שוב.'))}>
              <Download size={18} /> <span className="wide">שמירת תמונה</span>
            </button>
          </>
        )}
        <SyncButton />
      </header>
      {scene.photo ? (
        <>
          <Stage />
          <aside className="panel">
            {mode === 'shelves' ? (
              <ShelfPanel />
            ) : (
              <>
                {item && <ItemTools key={item.id} item={item} onEditCutout={onEdit} />}
                <Library pending={pending} onAdd={onAdd} onEdit={onEdit} />
              </>
            )}
          </aside>
        </>
      ) : (
        <Welcome onPhoto={onPhoto} />
      )}
      {editing && (
        <CutoutEditor
          key={editing.id}
          {...editing}
          progress={progress}
          onCancel={() => setEditing(null)}
          onSave={onSave}
        />
      )}
      <SyncChoice />
      {dropping && <div className="dropzone">{scene.photo ? 'שחררו כדי להוסיף חפצים' : 'שחררו את תמונת המדפים'}</div>}
      <div className="toasts" role="status">
        {note && (
          <div key={note.key} className="toast">
            {note.text}
            {note.undo && <button onClick={undo}>ביטול</button>}
          </div>
        )}
      </div>
    </div>
  )
}
