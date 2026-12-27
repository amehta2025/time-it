import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { Play } from './engine'
import { autosave } from './library/persistence'
import { decodeLink } from './library/transfer'
import { removePlay, type Entry } from './library/book'
import { AnimatePresence } from 'motion/react'
import { Playbook, Unsaved } from './ui/playbook/Playbook'
import { Capture } from './ui/capture/Capture'
import { Scene } from './scene/Scene'
import { useStore } from './store'
import { Button } from './ui/kit/Button'
import { Overlay } from './ui/Overlay'

// Restore before the scene first reads the store. Opening the fallback must never trigger a save.
const session = window.location.hash === '#capture' ? null : autosave()
if (session?.play) useStore.getState().open(session.play)

export default function App() {
  return session ? <Notebook session={session} /> : <Capture />
}

function Notebook({ session }: { session: ReturnType<typeof autosave> }) {
  const [pending, setPending] = useState<Entry>()
  const [proceed, setProceed] = useState<() => void>()
  const [book, setBook] = useState(false)
  const onPage = useStore(s => s.view === 'page')
  const restoring = useRef(false)
  const [storageProblems, setStorageProblems] = useState(session.problems)
  const [linkProblems, setLinkProblems] = useState<string[]>([])
  const problems = [...linkProblems, ...storageProblems]
  const [forgotten, setForgotten] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  const [changedElsewhere, setChangedElsewhere] = useState(false)
  useEffect(() => session.watch(() => setChangedElsewhere(true)), [session])
  useEffect(() => useStore.subscribe(({ history, opened }, previous) => {
    const fresh = opened !== previous.opened
    if (restoring.current || (!fresh && history.present === previous.history.present)) return
    const problem = session.save(history.present, fresh)
    if (!problem) setForgotten(false)
    setFailure(problem)
  }), [session])

  function guard(action: () => void) {
    if (failure) setProceed(() => action)
    else action()
  }

  function finishDelete() {
    if (!pending) return
    removePlay(localStorage, pending)
    if (session.active() === pending.key) session.detach()
    setPending(undefined)
  }

  const openShared = useEffectEvent((play: Play) => {
    guard(() => {
      try {
        finishDelete()
      } catch {
        setLinkProblems(['The pending deletion could not be completed.'])
        return
      }
      setBook(false)
      setLinkProblems([])
      useStore.getState().open(play)
    })
  })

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
      openShared(result.value)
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
      <AnimatePresence>
        {book && <Playbook
          pending={pending}
          setPending={setPending}
          finishDelete={finishDelete}
          guard={guard}
          active={session.active()}
          close={() => setBook(false)}
          restore={(entry) => {
            restoring.current = true
            try {
              const { play, remembered } = session.select(entry.key, entry.json)
              useStore.getState().open(play)
              setForgotten(!remembered)
              // A failed edit can reach this point only through Open anyway.
              setFailure(null)
            } finally {
              restoring.current = false
            }
          }}
        />}
      </AnimatePresence>
      {proceed && <Unsaved cancel={() => setProceed(undefined)} proceed={() => {
        setProceed(undefined)
        proceed()
      }} />}
      {(problems.length > 0 || failure || forgotten || changedElsewhere) && (
        <aside role="alert" style={{
          position: 'fixed', inset: 'calc(60px + env(safe-area-inset-top)) 12px auto', zIndex: 100,
          maxHeight: '40dvh', overflowY: 'auto', overflowWrap: 'anywhere', padding: '8px 16px',
          background: 'var(--paper)', border: '2px solid var(--ink)', font: '20px/1.2 var(--font)',
        }}>
          {problems.length > 0 && <strong>{problems[0]}</strong>}
          {problems.slice(1).map((message, i) => <div key={i}>{message}</div>)}
          {failure && <div>{failure}</div>}
          {forgotten && <div>This play opened, but reloading may reopen the previous play.</div>}
          {changedElsewhere && !failure && <div>This play was changed in another tab. This tab keeps its own copy.</div>}
          {(problems.length > 0 || changedElsewhere) && <Button look="link" onClick={() => {
            setLinkProblems([])
            setStorageProblems([])
            setChangedElsewhere(false)
          }}>Dismiss</Button>}
        </aside>
      )}
    </main>
  )
}
