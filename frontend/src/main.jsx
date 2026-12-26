import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import AppProviders from './providers/AppProviders.jsx'
import ErrorBoundary from './components/common/ErrorBoundary.jsx'
import { logs } from './utils/logs.js'

logs.info('Starting FlowPilot frontend')
window.addEventListener('error', () => logs.error('Unhandled browser error'))
window.addEventListener('unhandledrejection', () => logs.error('Unhandled browser rejection'))

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <AppProviders><App /></AppProviders>
    </ErrorBoundary>
  </StrictMode>,
)
