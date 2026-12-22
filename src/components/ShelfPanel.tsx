import { Plus } from 'lucide-react'
import { edit, set, useStore } from '../lib/store'
import { uid } from '../lib/types'
import { CmField } from './NumberField'

function addShelf() {
  edit((s) => {
    const { w, h } = s.photo!
    const rows = [...s.shelves].sort((a, b) => a.y1 - b.y1)
    const last = rows.at(-1)
    if (!last) return { ...s, shelves: [{ id: uid(), x1: w * 0.12, y1: h * 0.3, x2: w * 0.88, y2: h * 0.3 }] }
    const prev = rows.at(-2)
    const gap = prev ? last.y1 - prev.y1 : h * 0.18
    const dy = Math.min(gap, h * 0.97 - Math.max(last.y1, last.y2))
    return { ...s, shelves: [...s.shelves, { ...last, id: uid(), y1: last.y1 + dy, y2: last.y2 + dy }] }
  })
}

export function ShelfPanel() {
  const { scene } = useStore()
  const n = scene.shelves.length
  return (
    <section className="panel-section shelf-panel">
      <div className="shelf-help">
        <h2>סימון המדפים</h2>
        <p>
          {n
            ? 'גררו את הקצוות לדיוק, או ציירו קו נוסף. חפצים ייצמדו לקווים האלה.'
            : 'ציירו על התמונה קו לאורך כל מדף, מקצה לקצה, במקום שבו חפצים עומדים.'}
        </p>
      </div>
      <div className="shelf-width">
        <CmField label="רוחב המדף" value={scene.unitCm} placeholder="80" onCommit={(unitCm) => edit((s) => ({ ...s, unitCm }))} />
        <p className="fine">עם הרוחב האמיתי, החפצים יופיעו בגודל הנכון.</p>
      </div>
      <div className="row">
        <button className="btn primary" onClick={() => set({ mode: 'arrange' })}>
          {n ? 'סיום' : 'דילוג'}
        </button>
        <button className="btn" onClick={addShelf}>
          <Plus size={17} /> הוספת קו
        </button>
      </div>
    </section>
  )
}
