import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { PreferencesProvider } from './lib/preferences.tsx'
import { ToastProvider } from './lib/toast.tsx'
import { initPerfMode } from './lib/perf.ts'
import App from './App.tsx'

initPerfMode()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PreferencesProvider>
      <ToastProvider>
        <App />
      </ToastProvider>
    </PreferencesProvider>
  </StrictMode>,
)
