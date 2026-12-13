import { createFrameHandler } from './frameCore'
import { FRAME_PATH } from './protocol'

// Entry point of /analytics.html. Only messages from the embedding Luma page (same origin) are accepted.
const handler = createFrameHandler(import.meta.env.VITE_LUMA_GA_MEASUREMENT_ID, {
  target: window as unknown as Record<string, unknown>,
  loadScript(src) {
    const script = document.createElement('script')
    script.async = true
    script.src = src
    script.onerror = () => { /* A blocked tag has no effect on Luma. */ }
    document.head.appendChild(script)
  },
  now: () => Date.now(),
})

if (window.parent !== window && window.location.pathname === FRAME_PATH) {
  window.addEventListener('message', (event) => {
    if (event.origin !== window.location.origin || event.source !== window.parent) return
    handler(event.data)
  })
  window.parent.postMessage({ luma: 'ga4', type: 'ready' }, window.location.origin)
}
