import { useEffect, useRef, useState } from 'react'
import { autosave } from './library/persistence'
import { decodeLink } from './library/transfer'
import { Playbook } from './ui/playbook/Playbook'
import { dagger } from './plays/v1/dagger'
import { Scene } from './scene/Scene'
import { useStore } from './store'
import { Button } from './ui/kit/Button'
import { Overlay } from './ui/Overlay'

// Restore before the scene first reads the store. Opening the fallback must never trigger a save.
const session = autosave()
if (session.play) useStore.getState().open(session.play)

export default function App() {
  const [book, setBook] = useState(false)
  const onPage = useStore(s => s.view === 'page')
  const restoring = useRef(false)
  const [storageProblems, setStorageProblems] = useState(session.problems)
  const [linkProblems, setLinkProblems] = useState<string[]>([])
  const problems = [...linkProblems, ...storageProblems]
  const [failure, setFailure] = useState<string | null>(null)

  const [changedElsewhere, setChangedElsewhere] = useState(false)
  useEffect(() => session.watch(() => setChangedElsewhere(true)), [])
  useEffect(() => useStore.subscribe(({ history, opened }, previous) => {
    const fresh = opened !== previous.opened
    if (restoring.current || (!fresh && history.present === previous.history.present)) return
    setFailure(session.save(history.present, fresh))
  }), [])

  useEffect(() => {
    let cancelled = false
    async function openLink() {
      const href = window.location.href
      if (!window.location.hash.startsWith('#play=')) return
      const historyBefore = useStore.getState().history
      const result = await decodeLink(href)
      if (cancelled || href !== window.location.href) return
      window.history.replaceState(window.history.state, '', href.split('#')[0])
      if (!result.ok) {
        setLinkProblems(result.problems)
        return
      }
      // A slow decode must never replace an edit made while it was pending.
      if (useStore.getState().history !== historyBefore) {
        setLinkProblems(['The play changed while the link was opening, so your edits were kept.'])
        return
      }
      setBook(false)
      setLinkProblems([])
      useStore.getState().open(result.value)
    }
    void openLink()
    window.addEventListener('hashchange', openLink)
    return () => {
      cancelled = true
      window.removeEventListener('hashchange', openLink)
    }
  }, [])

  return (
    <main>
      <Scene />
      {!book && <Overlay />}
      {onPage && <Button className="plays-link" look="link" onClick={() => setBook(true)}>Plays</Button>}
      {book && <Playbook
        active={session.active()}
        close={() => setBook(false)}
        restore={(entry) => {
          restoring.current = true
          try {
            if (!entry) session.detach()
            useStore.getState().open(entry ? session.select(entry.key, entry.json) : dagger)
            setFailure(null)
          } finally {
            restoring.current = false
          }
        }}
      />}
      {(problems.length > 0 || failure || changedElsewhere) && (
        <aside role="alert" style={{
          position: 'fixed', inset: 'calc(60px + env(safe-area-inset-top)) 12px auto', zIndex: 100,
          maxHeight: '40dvh', overflowY: 'auto', overflowWrap: 'anywhere', padding: '8px 16px',
          background: 'var(--paper)', border: '2px solid var(--ink)', font: '20px/1.2 var(--font)',
        }}>
          {problems.length > 0 && <strong>{problems[0]}</strong>}
          {problems.slice(1).map((message, i) => <div key={i}>{message}</div>)}
          {failure && <div>{failure}</div>}
          {changedElsewhere && !failure && <div>This play was changed in another tab. This tab keeps its own copy.</div>}
          <Button look="link" onClick={() => {
            setLinkProblems([])
            setStorageProblems([])
            setFailure(null)
            setChangedElsewhere(false)
          }}>Dismiss</Button>
        </aside>
      )}
    </main>
  )
}
