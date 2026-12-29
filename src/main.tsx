import '@fontsource/chakra-petch/400.css'
import '@fontsource/chakra-petch/600.css'
import '@fontsource/chakra-petch/700.css'
import '@fontsource/tilt-neon/400.css'
import './estilos.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'

if (import.meta.env.PROD) navigator.serviceWorker?.register('./sw.js').catch(() => {})

// Quien la deja abierta de una noche para otra, al volver ve lo nuevo
let seFue = Date.now()
document.addEventListener('visibilitychange', () => {
  if (document.hidden) seFue = Date.now()
  else if (Date.now() - seFue > 12 * 3600e3 && navigator.onLine) location.reload()
})

createRoot(document.getElementById('raiz')!).render(<StrictMode><App /></StrictMode>)
