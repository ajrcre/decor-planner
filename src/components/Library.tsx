import { Camera, ImagePlus, Pencil, Trash2 } from 'lucide-react'
import { assets, deleteObject, placeObject, useStore } from '../lib/store'
import { FileButton } from './FileButton'

interface Props {
  pending: number
  onAdd: (files: File[]) => void
  onEdit: (objId: string) => void
}

export function Library({ pending, onAdd, onEdit }: Props) {
  const { scene } = useStore()
  return (
    <section className="panel-section library">
      <div className="library-head">
        <h2>החפצים שלי</h2>
        <p className="fine">{scene.library.length ? 'בחרו חפץ כדי להניח אותו על המדף' : 'צלמו צמח, אגרטל או ספר. הרקע יוסר אוטומטית.'}</p>
      </div>
      <div className="add-row">
        <FileButton camera className="btn primary" onFiles={onAdd}>
          <Camera size={18} /> צילום
        </FileButton>
        <FileButton multiple className="btn primary-desktop" onFiles={onAdd}>
          <ImagePlus size={18} /> הוספת תמונות
        </FileButton>
      </div>
      <ul className="tiles">
        {Array.from({ length: pending }, (_, i) => (
          <li key={i} className="tile pending" aria-label="מסירים רקע" />
        ))}
        {scene.library.map((id) => {
          const a = assets.get(id)
          if (!a) return null
          const name = a.rec.name || 'חפץ'
          return (
            <li key={id} className="tile">
              <button
                className="tile-main"
                aria-label={`הנחת ${name} על המדף`}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData('text/object', id)
                  e.dataTransfer.effectAllowed = 'copy'
                }}
                onClick={() => placeObject(id)}
              >
                <img src={a.thumb} alt="" draggable={false} />
                <span>{name}</span>
              </button>
              <span className="tile-tools">
                <button aria-label={`עריכת ${name}`} title="עריכה" onClick={() => onEdit(id)}>
                  <Pencil size={15} />
                </button>
                <button aria-label={`מחיקת ${name} מהאוסף`} title="מחיקה" onClick={() => deleteObject(id)}>
                  <Trash2 size={15} />
                </button>
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
