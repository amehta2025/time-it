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
      /** The committed play, read only, so tests can check what an edit stored. */
      play: () => structuredClone(useStore.getState().history.present),
      /** How many steps there are to undo. */
      steps: () => useStore.getState().history.past.length,
      /** Where a run drawn now for player `id` would begin, or `null`: the store's `originOf`. */
      origin: (id: string) => useStore.getState().originOf(id),
      /** Where the ink of a run being drawn starts on the page, or `null` when nothing is being drawn. */
      ink: () => {
        const pen = useStore.getState().pen
        return pen ? { x: pen.points[0][0] + pen.shift.x, y: pen.points[0][1] + pen.shift.y } : null
      },
    },
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
