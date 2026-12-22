import { useEffect, useState } from 'react'

interface Props {
  label: string
  value: number | null
  placeholder?: string
  onCommit: (v: number | null) => void
}

/** A centimetre field. It commits on Enter or blur, so half-typed numbers never resize anything. */
export function CmField({ label, value, placeholder, onCommit }: Props) {
  const shown = value == null ? '' : String(Math.round(value * 10) / 10)
  const [text, setText] = useState(shown)
  useEffect(() => setText(shown), [shown])
  const commit = () => {
    if (text === shown) return
    const n = parseFloat(text.replace(',', '.'))
    if (text.trim() === '') onCommit(null)
    else if (n > 0 && n < 1000) onCommit(n)
    else setText(shown)
  }
  return (
    <label className="cm-field">
      <span>{label}</span>
      <span className="cm-input">
        <input
          inputMode="decimal"
          value={text}
          placeholder={placeholder}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
        <span>ס״מ</span>
      </span>
    </label>
  )
}
