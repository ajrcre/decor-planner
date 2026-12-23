import { Camera, ImageUp } from 'lucide-react'
import { useStore } from '../lib/store'
import { FileButton } from './FileButton'

export function Welcome({ onPhoto }: { onPhoto: (f: File[]) => void }) {
  const { sync } = useStore()
  return (
    <main className="welcome">
      <div className="welcome-text">
        <h1>רואים איך זה ייראה על המדף, לפני שמזיזים משהו</h1>
        <p>
          מתחילים בתמונה של יחידת המדפים. צלמו ישר מלפנים, באור טוב, וכשהמדפים ריקים ככל האפשר. אחר כך תוסיפו תמונות של
          צמחים וחפצים ותסדרו אותם.
        </p>
        <div className="welcome-actions">
          <FileButton camera className="btn primary" onFiles={onPhoto}>
            <Camera size={18} /> צילום המדפים
          </FileButton>
          <FileButton className="btn primary-desktop" onFiles={onPhoto}>
            <ImageUp size={18} /> בחירת תמונה
          </FileButton>
        </div>
        <p className="fine">
          {sync === 'off' || sync === 'denied'
            ? 'התמונות נשמרות רק במכשיר הזה ולא נשלחות לשום מקום.'
            : 'התוכנית מסונכרנת. כל מי שהקישור הפרטי אצלו יכול לראות ולערוך אותה.'}
        </p>
      </div>
      <svg className="welcome-art" viewBox="0 0 360 400" aria-hidden="true">
        <g className="art-unit">
          <path d="M60 36V372M300 36V372" />
          <path d="M60 128H300M60 226H300M60 324H300" />
        </g>
        <g className="art-solid">
          <path d="M92 96h34l-5 30H97z" />
          <path d="M109 96C108 78 98 66 86 62M109 96c0-22 4-34 16-42M109 96c-1-14-1-30-4-46" />
          <path d="M222 224c-14-10-16-34-4-44v-14h20v14c12 10 10 34-4 44z" />
          <path d="M84 224v-46h13v46M97 224v-54h11v54M108 224v-40h15v40" />
        </g>
        <g className="art-ghost">
          <path d="M196 292h44l-6 32h-32z" />
          <path d="M218 292c-4-20-22-24-32-20 6 12 18 18 32 20zM218 292c2-24 18-34 34-32-2 16-14 28-34 32zM218 292c-6-16-6-30 2-42 8 12 8 28-2 42z" />
        </g>
        <g className="art-dim">
          <path d="M268 250V324M262 250h12M262 324h12" />
          <path d="M60 18H300M60 12v12M300 12v12" />
        </g>
      </svg>
    </main>
  )
}
