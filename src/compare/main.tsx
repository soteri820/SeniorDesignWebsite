import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../index.css'
import CadCompare from './CadCompare'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CadCompare />
  </StrictMode>,
)
