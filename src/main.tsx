import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import Wake from './wake/Wake'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Wake />
  </StrictMode>,
)
