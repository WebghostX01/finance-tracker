import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import './index.css'
import App from './App'

// After a new deploy, a tab that was already open asks for page files whose names have changed,
// and they no longer exist. Reload once to pick up the new version instead of showing a blank
// page. (Not again within 10 seconds, so a real outage can't cause a reload loop.)
window.addEventListener('vite:preloadError', (event) => {
  const key = 'trackr:reloaded-for-update'
  const last = Number(sessionStorage.getItem(key) ?? 0)
  if (Date.now() - last < 10_000) return
  sessionStorage.setItem(key, String(Date.now()))
  event.preventDefault()
  window.location.reload()
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
