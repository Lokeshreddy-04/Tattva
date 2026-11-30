/// <reference types="vite/client" />
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'

// Capture the browser's native install event before React mounts so the
// one-tap Install button never misses it during app startup.
type TattvaInstallWindow = Window & { __tattvaInstallPrompt?: Event }
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault()
  ;(window as TattvaInstallWindow).__tattvaInstallPrompt = event
  window.dispatchEvent(new Event('tattva:installprompt'))
})

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    const hadController = Boolean(navigator.serviceWorker.controller)
    if (hadController) {
      let refreshing = false
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (refreshing) return
        refreshing = true
        window.location.reload()
      })
    }

    navigator.serviceWorker.register('/sw.js')
      .then(registration => registration.update())
      .catch(console.error)
  })
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode><App /></React.StrictMode>,
)
