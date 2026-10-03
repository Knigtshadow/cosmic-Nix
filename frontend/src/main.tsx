import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './app.tsx'
import './styles.css'

/* Mount the app, and if it throws, render the error visibly.
   A silent blank page is the worst failure mode — this turns any mount
   crash into readable text on screen plus a console error.
   All text is written with textContent (never innerHTML), so nothing
   from an error message can be interpreted as markup. */

function showFatal(where: string, err: unknown) {
  const msg = err instanceof Error ? `${err.message}\n\n${err.stack ?? ''}` : String(err)
  const pre = document.createElement('pre')
  pre.style.cssText =
    'color:#f87171;font:12px/1.5 monospace;padding:16px;white-space:pre-wrap;text-align:left'
  pre.textContent = `${where}\n${msg}`
  document.body.appendChild(pre)
  console.error('[cosmic-nix]', where, err)
}

const container = document.getElementById('react-root')

if (!container) {
  showFatal('Mount error: #react-root not found in the page.', '')
} else {
  try {
    createRoot(container).render(
      <StrictMode>
        <App />
      </StrictMode>,
    )
  } catch (err) {
    showFatal('App failed to start:', err)
  }
}
