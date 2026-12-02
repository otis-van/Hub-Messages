import '@fontsource/space-grotesk/500.css'
import '@fontsource/space-grotesk/700.css'
import '@fontsource/space-mono/400.css'
import '@fontsource/space-mono/700.css'
import '@fontsource/archivo-black/400.css'
import '@fontsource/michroma/400.css'
import '@fontsource/share-tech-mono/400.css'
import '@fontsource/vt323/400.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import ErrorBoundary from './ErrorBoundary'
import TitleBar from './components/TitleBar'
import './index.css'
import './theme-space.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TitleBar />
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
)
