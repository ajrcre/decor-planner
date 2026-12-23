import { Cloud, CloudAlert, CloudCheck, Link } from 'lucide-react'
import { useEffect, useReducer, useRef, useState } from 'react'
import { toast, useStore } from '../lib/store'
import { choose, needsChoice, onChoosing, planLink, syncNow } from '../lib/sync'

const TEXT = {
  busy: ['מסנכרן…', 'השינויים נשמרים גם במכשיר הזה.'],
  ok: ['מסונכרן', 'השינויים יופיעו בכל מכשיר שפותח את הקישור הפרטי.'],
  offline: ['לא מסונכרן כרגע', 'השינויים נשמרים במכשיר ויסונכרנו כשהחיבור יחזור.'],
  denied: ['הקישור לא תקף', 'העבודה נשמרת רק במכשיר הזה.'],
} as const

export function SyncButton() {
  const { sync } = useStore()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false)
    }
    addEventListener('pointerdown', close, true)
    addEventListener('keydown', close)
    return () => {
      removeEventListener('pointerdown', close, true)
      removeEventListener('keydown', close)
    }
  }, [open])
  if (sync === 'off') return null
  const [title, detail] = TEXT[sync]
  const Icon = sync === 'ok' ? CloudCheck : sync === 'busy' ? Cloud : CloudAlert

  async function share() {
    const url = planLink()
    if (!url) return
    try {
      await navigator.clipboard.writeText(url)
      toast('הקישור הפרטי הועתק')
    } catch {
      toast('ההעתקה נכשלה. אפשר להעתיק את הכתובת מהדפדפן.')
    }
    setOpen(false)
  }

  return (
    <div className="sync" ref={box}>
      <button className={`icon-btn ${sync}`} aria-label={`סנכרון: ${title}`} title={title} aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon size={20} />
      </button>
      {open && (
        <div className="popover">
          <h2>{title}</h2>
          <p>{detail}</p>
          {sync !== 'denied' && (
            <>
              <button className="btn primary" onClick={share}>
                <Link size={17} /> העתקת הקישור הפרטי
              </button>
              <p className="fine">כל מי שהקישור אצלו יכול לראות ולערוך את התוכנית.</p>
            </>
          )}
          {sync === 'offline' && (
            <button className="btn" onClick={() => syncNow()}>
              ניסיון נוסף
            </button>
          )}
        </div>
      )}
    </div>
  )
}

export function SyncChoice() {
  const [, update] = useReducer((n: number) => n + 1, 0)
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    onChoosing(update)
    update()
  }, [])
  const open = needsChoice()
  useEffect(() => {
    if (open) dialog.current?.showModal()
    else dialog.current?.close()
  }, [open])
  return (
    <dialog ref={dialog} className="choice" onCancel={(e) => e.preventDefault()}>
      <h2>איזה סידור לשמור?</h2>
      <p>גם בקישור הפרטי וגם במכשיר הזה יש כבר תוכנית. רק סידור אחד יישאר, אבל החפצים משתי התוכניות יישמרו באוסף.</p>
      <div className="row">
        <button className="btn primary" onClick={() => choose('link')}>
          הסידור מהקישור
        </button>
        <button className="btn" onClick={() => choose('device')}>
          הסידור מהמכשיר הזה
        </button>
      </div>
    </dialog>
  )
}
