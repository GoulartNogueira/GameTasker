import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ErrorBoundary } from 'react-error-boundary'
import './index.css'
import App from './App.tsx'
import { ErrorScreen } from './components/ErrorScreen.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary fallbackRender={({ error }) => <ErrorScreen message={error instanceof Error ? error.message : String(error)} />}>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
