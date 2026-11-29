import '@react95/core/GlobalStyle'
import '@react95/core/themes/win95.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './display.css'
import { initDisplay } from './lib/display.ts'
import App from './App.tsx'

initDisplay()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
