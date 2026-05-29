import { createRoot } from 'react-dom/client'
import App from './App'
import { ErrorBoundary } from './ErrorBoundary'
import './index.css'

const rootEl = document.getElementById('root')
if (!rootEl) {
  throw new Error('找不到 #root，请检查 index.html')
}

createRoot(rootEl).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
)
