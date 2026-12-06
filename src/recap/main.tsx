import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import ErrorBoundary from '../components/ErrorBoundary'
import { ThemeEffect } from '../stores/theme-store'
import RecapApp from './RecapApp'
import '../index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeEffect />
    <ErrorBoundary>
      <RecapApp />
    </ErrorBoundary>
  </StrictMode>,
)
