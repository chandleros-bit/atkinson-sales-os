import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import ErrorBoundary from './components/ErrorBoundary'
import { startMonitoring } from './lib/reportError'
import './index.css'

// Sentry, when VITE_SENTRY_DSN is set (lib/reportError.js). Loads beside the
// app, not ahead of it.
startMonitoring()

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {/* Last resort: a crash outside any page (auth, providers, the shell). */}
    <ErrorBoundary scope="app">
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
)
