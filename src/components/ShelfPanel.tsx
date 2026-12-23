import { Plus } from 'lucide-react'
import { beginGesture, edit, endGesture, set, useStore } from '../lib/store'
import { uid } from '../lib/types'
import { CmField } from './NumberField'

function addShelf() {
  const id = uid()
  edit((s) => {
    const { w, h } = s.photo!
    const rows = [...s.shelves].sort((a, b) => a.y1 - b.y1)
    const last = rows.at(-1)
    if (!last) return { ...s, shelves: [{ id, x1: w * 0.12, y1: h * 0.3, x2: w * 0.88, y2: h * 0.3, cm: null }] }
    const dy = Math.min(h * 0.12, h * 0.97 - Math.max(last.y1, last.y2))
    return { ...s, shelves: [...s.shelves, { ...last, id, cm: null, y1: last.y1 + dy, y2: last.y2 + dy }] }
  })
  set({ line: id })
}

function addPost() {
  const id = uid()
  edit((s) => {
    const { w, h } = s.photo!
    const last = s.posts.at(-1)
    if (!last) return { ...s, posts: [{ id, x1: w / 2, y1: h * 0.2, x2: w / 2, y2: h * 0.8, w: w * 0.007 }] }
    const dx = last.x1 < w / 2 ? w * 0.15 : -w * 0.15
    return { ...s, posts: [...s.posts, { ...last, id, x1: last.x1 + dx, x2: last.x2 + dx }] }
  })
  set({ line: id })
}

export function ShelfPanel() {
  const { scene, marking, line } = useStore()
  const shelf = scene.shelves.find((s) => s.id === line)
  const post = scene.posts.find((p) => p.id === line)
  const measured = scene.shelves.some((s) => s.cm)
  return (
    <section className="panel-section shelf-panel">
      <div className="segmented" role="group" aria-label="מה מסמנים">
        <button aria-pressed={marking === 'shelves'} onClick={() => set({ marking: 'shelves', line: null })}>
          מדפים
        </button>
        <button aria-pressed={marking === 'posts'} onClick={() => set({ marking: 'posts', line: null })}>
          עמודים מלפנים
        </button>
      </div>
      {marking === 'shelves' ? (
        <>
          <p>
            {!scene.shelves.length
              ? 'ציירו קו לאורך כל מדף, מקצה לקצה, במקום שבו חפצים עומדים.'
              : measured
                ? 'מדף בלי רוחב מקבל קנה מידה מהמדף המדוד הקרוב אליו.'
                : 'בחרו קו והזינו את אורכו האמיתי, כדי שחפצים יופיעו בגודל הנכון.'}
          </p>
          <div className={shelf ? '' : 'off'}>
            <CmField
              key={shelf?.id}
              label="רוחב המדף שנבחר"
              value={shelf?.cm ?? null}
              placeholder="80"
              onCommit={(cm) => shelf && edit((s) => ({ ...s, shelves: s.shelves.map((x) => (x.id === shelf.id ? { ...x, cm } : x)) }))}
            />
          </div>
        </>
      ) : (
        <>
          <p>
            {scene.posts.length
              ? 'התאימו את העובי כך שהסימון יכסה בדיוק את העמוד. כדאי לקרב.'
              : 'יש עמוד שעומד לפני המדפים? ציירו קו לאורכו, וחפצים יעברו מאחוריו.'}
          </p>
          <label className={`slider active thickness ${post ? '' : 'off'}`}>
            <span>עובי</span>
            <input
              type="range"
              dir="ltr"
              min={0.002}
              max={0.05}
              step={0.0005}
              value={(post?.w ?? 0) / scene.photo!.w}
              onPointerDown={beginGesture}
              onPointerUp={endGesture}
              onPointerCancel={endGesture}
              onChange={(e) => {
                const w = Number(e.target.value) * scene.photo!.w
                if (post) edit((s) => ({ ...s, posts: s.posts.map((x) => (x.id === post.id ? { ...x, w } : x)) }))
              }}
            />
          </label>
        </>
      )}
      <div className="row">
        <button className="btn primary" onClick={() => set({ mode: 'arrange', line: null })}>
          {scene.shelves.length ? 'סיום' : 'דילוג'}
        </button>
        <button className="btn" onClick={marking === 'shelves' ? addShelf : addPost}>
          <Plus size={17} /> הוספת קו
        </button>
      </div>
    </section>
  )
}
