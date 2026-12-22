import { BringToFront, Copy, TrianglesCenterlineDashedVertical, Scissors, SendToBack, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { pxPerCm } from '../lib/geometry'
import { assets, beginGesture, duplicateItem, endGesture, patchItem, patchObject, removeItem, reorderItem, set, useStore } from '../lib/store'
import type { Item } from '../lib/types'
import { CmField } from './NumberField'

const pct = (v: number) => `${v > 0 ? '+' : ''}${Math.round(v * 100)}`

export function ItemTools({ item, onEditCutout }: { item: Item; onEditCutout: (objId: string) => void }) {
  const { scene } = useStore()
  const [tab, setTab] = useState('size')
  const rec = assets.get(item.objId)?.rec
  const ppc = pxPerCm(scene, item.x, item.y)
  const H = scene.photo!.h
  const index = scene.items.indexOf(item)
  const patch = (p: Partial<Item>) => patchItem(item.id, p)

  // The size slider is logarithmic, so small objects are as easy to adjust as large ones.
  const sliders = [
    { id: 'size', label: 'גודל', min: Math.log(H * 0.015), max: Math.log(H * 1.2), step: 0.005, value: Math.log(item.h), zero: null, show: ppc ? `${Math.round(item.h / ppc)} ס״מ` : '', set: (v: number) => patch({ h: Math.exp(v) }) },
    { id: 'rot', label: 'סיבוב', min: -45, max: 45, step: 0.5, value: item.rot, zero: 0, show: `${item.rot}°`, set: (rot: number) => patch({ rot }) },
    { id: 'bright', label: 'בהירות', min: -1, max: 1, step: 0.02, value: item.bright, zero: 0, show: pct(item.bright), set: (bright: number) => patch({ bright }) },
    { id: 'warm', label: 'חמימות', min: -1, max: 1, step: 0.02, value: item.warm, zero: 0, show: pct(item.warm), set: (warm: number) => patch({ warm }) },
    { id: 'shadow', label: 'צל', min: 0, max: 1, step: 0.02, value: item.shadow, zero: 0.5, show: `${Math.round(item.shadow * 100)}`, set: (shadow: number) => patch({ shadow }) },
  ]

  return (
    <section className="panel-section item-tools" aria-label="עריכת החפץ">
      <div className="item-head">
        <h2>{rec?.name || 'חפץ'}</h2>
        <button className="icon-btn" aria-label="סגירה" title="סגירה" onClick={() => set({ selected: null })}>
          <X size={18} />
        </button>
      </div>
      <div className="actions">
        <button onClick={() => duplicateItem(item.id)}>
          <Copy size={18} /> שכפול
        </button>
        <button onClick={() => patch({ flip: !item.flip })}>
          <TrianglesCenterlineDashedVertical size={18} /> היפוך
        </button>
        <button disabled={index === scene.items.length - 1} onClick={() => reorderItem(item.id, 1)}>
          <BringToFront size={18} /> קדימה
        </button>
        <button disabled={index === 0} onClick={() => reorderItem(item.id, -1)}>
          <SendToBack size={18} /> אחורה
        </button>
        <button onClick={() => onEditCutout(item.objId)}>
          <Scissors size={18} /> חיתוך
        </button>
        <button className="danger" onClick={() => removeItem(item.id)}>
          <Trash2 size={18} /> הסרה
        </button>
      </div>
      <div className="slider-tabs">
        {sliders.map((s) => (
          <button key={s.id} aria-pressed={tab === s.id} onClick={() => setTab(s.id)}>
            {s.label}
          </button>
        ))}
      </div>
      <div className="sliders">
        {sliders.map((s) => (
          <label key={s.id} className={`slider ${tab === s.id ? 'active' : ''}`}>
            <span>{s.label}</span>
            <input
              type="range"
              dir="ltr"
              min={s.min}
              max={s.max}
              step={s.step}
              value={s.value}
              onPointerDown={beginGesture}
              onPointerUp={endGesture}
              onPointerCancel={endGesture}
              onChange={(e) => s.set(Number(e.target.value))}
              onDoubleClick={() => s.zero != null && s.set(s.zero)}
            />
            <output dir={s.id === 'size' ? 'rtl' : 'ltr'}>{s.show}</output>
          </label>
        ))}
      </div>
      {ppc && (
        <div className="item-cm">
          <CmField
            label="גובה אמיתי"
            value={item.h / ppc}
            onCommit={(cm) => {
              if (!cm) return
              patch({ h: cm * ppc })
              patchObject(item.objId, { cm })
            }}
          />
        </div>
      )}
    </section>
  )
}
