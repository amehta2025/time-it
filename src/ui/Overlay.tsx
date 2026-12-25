import { AnimatePresence, motion, MotionConfig } from 'motion/react'
import { useEffect } from 'react'
import { momentOf, PLAYER_IDS } from '../engine/legacy'
import { PANEL_HEIGHT, useStore } from '../store'
import { BottomPanel, Button, ChoiceRow } from './kit'
import { Timeline } from './Timeline'
import './ui.css'

const Panel = motion.create(BottomPanel)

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

const CHOICES = PICK_ORDER.map((id) => ({ value: id, text: id, label: NAMES[id] }))

function Players() {
  const flat = useStore((s) => s.view === 'page')
  const selected = useStore((s) => s.selected)
  const select = useStore((s) => s.select)
  // On the flat page you tap the drawing. The buttons stay for keyboards and screen readers.
  return <ChoiceRow label="Players" choices={CHOICES} chosen={flat ? undefined : selected} onChoose={select} keyboardOnly={flat} />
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
        <Button look="link" onClick={showPage}>Page</Button>
        <Button look="link" onClick={toggleSideline}>{view === 'sideline' ? 'Follow' : 'Sideline'}</Button>
      </motion.nav>
      <Panel
        className="watch"
        label="Job and timeline"
        height={PANEL_HEIGHT}
        initial={{ y: PANEL_HEIGHT }}
        animate={{ y: 0 }}
        transition={{ delay: 0.35, duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      >
        <Line />
        <Timeline />
        <Players />
      </Panel>
    </MotionConfig>
  )
}
