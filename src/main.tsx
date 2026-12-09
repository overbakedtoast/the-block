import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Base styles first, so component styles imported by App can override them.
import './index.css'
import App from './App'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
