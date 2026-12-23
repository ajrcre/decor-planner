import type { ReactNode } from 'react'

interface Props {
  className?: string
  camera?: boolean
  multiple?: boolean
  /** Needed when the visible text can be hidden. */
  label?: string
  onFiles: (files: File[]) => void
  children: ReactNode
}

/** Naming the formats, rather than image/*, makes iPhones convert HEIC photos to JPEG. */
export function FileButton({ className, camera, multiple, label, onFiles, children }: Props) {
  return (
    <label className={`${className ?? ''} ${camera ? 'camera-only' : ''}`}>
      <input
        type="file"
        aria-label={label}
        className="visually-hidden"
        accept={camera ? 'image/*' : 'image/jpeg,image/png,image/webp'}
        capture={camera ? 'environment' : undefined}
        multiple={multiple}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])]
          e.target.value = ''
          if (files.length) onFiles(files)
        }}
      />
      {children}
    </label>
  )
}
