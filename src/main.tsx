import '@fontsource/ibm-plex-sans-hebrew/400.css'
import '@fontsource/ibm-plex-sans-hebrew/500.css'
import '@fontsource/ibm-plex-sans-hebrew/600.css'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { init } from './lib/store'
import { startSync } from './lib/sync'
import './styles.css'

init().then(startSync)
createRoot(document.getElementById('root')!).render(<App />)
