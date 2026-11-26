import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './app'
import './styles.css'
import { installBrowserBackendBridge } from './api/browserBridge'
import { applyStoredPreferences } from './applyPreferences'

installBrowserBackendBridge()
applyStoredPreferences()

createRoot(document.getElementById('react-root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
