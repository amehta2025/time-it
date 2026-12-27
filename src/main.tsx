import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { parsePlay } from './engine'
import { useStore } from './store'

// Browser tests open plays of any size through this. Only the build made for them has it: the build the app ships
// leaves it out, so there is no way to load a play in the app until the play library exists.
if (import.meta.env.VITE_TEST_HOOKS === '1') {
  Object.assign(window, {
    timeIt: {
      load(input: unknown) {
        const parsed = parsePlay(input)
        if (!parsed.ok) throw new Error(parsed.problems.map((p) => p.message).join(' '))
        useStore.getState().open(parsed.play)
      },
    },
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
