import {prepareDecor} from './dist/src/apps/slop/decor'
import { loadArt } from './dist/src/apps/slop/atlas'
import { createRoot } from 'react-dom/client'
import { Slop } from './dist/src/apps/slop/Slop'
import './modern.css'
loadArt()
  .then(() => {
    prepareDecor()
    createRoot(document.body).render(<Slop />)
  })
  .catch(() => {
    document.body.textContent = 'Art failed to load. Reload to retry.'
  })
