import { broadcastResponseToMainFrame } from '@azure/msal-browser/redirect-bridge'

void broadcastResponseToMainFrame().catch(() => {
  const status = document.getElementById('status')
  if (status) status.textContent = 'Sign-in could not be completed. Return to Luma and try again.'
})
