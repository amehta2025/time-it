import { useEffect, useState } from 'react'
import { autosave } from './library/persistence'
import { Scene } from './scene/Scene'
import { useStore } from './store'
import { Button } from './ui/kit/Button'
import { Overlay } from './ui/Overlay'

// Restore before the scene first reads the store. Opening the fallback must never trigger a save.
const session = autosave()
if (session.play) useStore.getState().open(session.play)

export default function App() {
  const [problems, setProblems] = useState(session.problems)
  const [failure, setFailure] = useState<string | null>(null)

  const [changedElsewhere, setChangedElsewhere] = useState(false)
  useEffect(() => session.watch(() => setChangedElsewhere(true)), [])
  useEffect(() => useStore.subscribe(({ history }, previous) => {
    if (history.present === previous.history.present) return
    setFailure(session.save(history.present, !history.past.length && !history.future.length))
  }), [])

  return (
    <main>
      <Scene />
      <Overlay />
      {(problems.length > 0 || failure || changedElsewhere) && (
        <aside role="alert" style={{
          position: 'fixed', inset: 'calc(60px + env(safe-area-inset-top)) 12px auto', zIndex: 100,
          maxHeight: '40dvh', overflowY: 'auto', overflowWrap: 'anywhere', padding: '8px 16px',
          background: 'var(--paper)', border: '2px solid var(--ink)', font: '20px/1.2 var(--font)',
        }}>
          {problems.length > 0 && <strong>{problems[0]}</strong>}
          {problems.slice(1).map((message, i) => <div key={i}>{message}</div>)}
          {failure && <div>{failure}</div>}
          {changedElsewhere && !failure && <div>This play was changed in another tab. Your changes here are still saved.</div>}
          <Button look="link" onClick={() => { setProblems([]); setFailure(null); setChangedElsewhere(false) }}>Dismiss</Button>
        </aside>
      )}
    </main>
  )
}
