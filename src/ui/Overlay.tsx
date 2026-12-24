import { AnimatePresence, motion, MotionConfig } from 'motion/react'
import { useEffect } from 'react'
import { momentOf, PLAYER_IDS } from '../engine/legacy'
import { PANEL_HEIGHT, useStore } from '../store'
import { Timeline } from './Timeline'
import './ui.css'

const PICK_ORDER = ['QB', 'RB', 'X', 'H', 'Y', 'Z', 'LT', 'LG', 'C', 'RG', 'RT'] as const satisfies readonly (typeof PLAYER_IDS)[number][]
const NAMES: Record<(typeof PICK_ORDER)[number], string> = {
  QB: 'Quarterback', RB: 'Running back', X: 'Receiver X', H: 'Receiver H', Y: 'Tight end Y', Z: 'Receiver Z',
  LT: 'Left tackle', LG: 'Left guard', C: 'Center', RG: 'Right guard', RT: 'Right tackle',
}

/** One line at a time: first his job, then why it matters once it starts to matter. */
function Line() {
  const selected = useStore((s) => s.selected)
  const { job, why } = useStore((s) => s.play.assignments[s.selected])
  const matters = useStore((s) => s.t >= momentOf(s.play, s.selected) - 0.15)
  return (
    <div className="line" aria-live="polite">
      <AnimatePresence mode="wait" initial={false}>
        <motion.p
          key={`${selected}${matters}`}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.16, ease: 'easeOut' }}
        >
          {matters ? why : job}
        </motion.p>
      </AnimatePresence>
    </div>
  )
}

function Players() {
  const flat = useStore((s) => s.view === 'page')
  const selected = useStore((s) => s.selected)
  const select = useStore((s) => s.select)
  return (
    <div className={flat ? 'players hidden' : 'players'} role="group" aria-label="Players">
      {PICK_ORDER.map((id) => (
        <button key={id} type="button" aria-label={NAMES[id]} aria-pressed={!flat && id === selected} onClick={() => select(id)}>
          {id}
        </button>
      ))}
    </div>
  )
}

export function Overlay() {
  const view = useStore((s) => s.view)
  const showPage = useStore((s) => s.showPage)
  const toggleSideline = useStore((s) => s.toggleSideline)

  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      const { view: now, showPage: back, togglePlay } = useStore.getState()
      if (now === 'page') return
      if (e.key === 'Escape') back()
      if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault()
        togglePlay()
      }
    }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  }, [])

  if (view === 'page') return <Players />
  return (
    <MotionConfig reducedMotion="user">
      <motion.nav initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5, duration: 0.25 }}>
        <button type="button" onClick={showPage}>Page</button>
        <button type="button" onClick={toggleSideline}>{view === 'sideline' ? 'Follow' : 'Sideline'}</button>
      </motion.nav>
      <motion.section
        className="panel"
        style={{ height: PANEL_HEIGHT }}
        aria-label="Job and timeline"
        initial={{ y: PANEL_HEIGHT }}
        animate={{ y: 0 }}
        transition={{ delay: 0.35, duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      >
        <svg className="edge" viewBox="0 0 400 6" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 3.4C40 2.2 78 3.9 121 3.1S214 2 262 3.3s92 .9 138-.4" />
        </svg>
        <Line />
        <Timeline />
        <Players />
      </motion.section>
    </MotionConfig>
  )
}
