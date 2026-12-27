import { AnimatePresence, motion, MotionConfig } from 'motion/react'
import { useEffect, useMemo } from 'react'
import { momentOf } from '../engine'
import { PANEL_HEIGHT, useStore } from '../store'
import { DrawPanel } from './DrawPanel'
import { BottomPanel, Button, ChoiceRow } from './kit'
import { nameOf, pickingOrder } from './names'
import { Share } from './Share'
import { Timeline } from './Timeline'
import './ui.css'

const Panel = motion.create(BottomPanel)

/** What a player with no job written yet shows. */
const NO_JOB = 'No job written for this player yet.'

/**
 * His job shows at least this long after the snap before why it matters takes its place. Some moments come at the
 * snap itself (a straight route has no cut), and the job must still be readable first.
 */
const JOB_SECONDS = 1

/** One line at a time: first his job, then why it matters once it starts to matter. */
function Line() {
  const selected = useStore((s) => s.selected)
  const player = useStore((s) => s.play.players.find((p) => p.id === s.selected))
  const job = player?.job ?? NO_JOB
  const why = player?.why ?? job
  const matters = useStore((s) => s.t >= Math.max(momentOf(s.play, s.selected), JOB_SECONDS) - 0.15)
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
  const play = useStore((s) => s.play)
  const flat = useStore((s) => s.view === 'page')
  const selected = useStore((s) => s.selected)
  const select = useStore((s) => s.select)
  const choices = useMemo(() => pickingOrder(play).map((p) => ({ value: p.id, text: p.label, label: nameOf(play, p), group: p.team })), [play])
  // On the flat page you tap the drawing. The buttons stay for keyboards and screen readers.
  return <ChoiceRow label="Players" choices={choices} chosen={flat ? undefined : selected} onChoose={select} keyboardOnly={flat} />
}

/**
 * The switch between Watch and Draw, at the top right of the page. In Watch, Share sits beside it: up there it never
 * covers the drawing, which on a wide screen reaches the bottom of the window.
 */
function ModeSwitch() {
  const mode = useStore((s) => s.mode)
  const play = useStore((s) => s.history.present)
  const { draw, watch } = useStore.getState()
  return (
    <nav className="mode">
      {mode === 'watch' && <Share play={play} className="share-top" />}
      <Button look="link" onClick={mode === 'draw' ? watch : draw}>{mode === 'draw' ? 'Watch' : 'Draw'}</Button>
    </nav>
  )
}

export function Overlay() {
  const view = useStore((s) => s.view)
  const mode = useStore((s) => s.mode)
  const showPage = useStore((s) => s.showPage)
  const toggleSideline = useStore((s) => s.toggleSideline)

  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      const { view: now, mode: doing, showPage: back, togglePlay, undo, redo } = useStore.getState()
      if (doing === 'draw') {
        // Ctrl+Z and Ctrl+Shift+Z, or Cmd on a Mac, outside a text field.
        if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || e.target instanceof HTMLInputElement) return
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
        return
      }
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

  if (mode === 'draw') {
    return (
      <>
        <ModeSwitch />
        <DrawPanel />
      </>
    )
  }
  if (view === 'page') {
    return (
      <>
        {/* The players come first for the keyboard, as before; the switch to Draw after them. */}
        <Players />
        <ModeSwitch />
      </>
    )
  }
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
