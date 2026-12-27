import { useMemo } from 'react'
import { eventsOf, momentOf, type Play } from '../engine'
import { useStore } from '../store'
import { Button, Scrubber } from './kit'

const BALL_WORDS = { handoff: 'Handoff', throw: 'Throw' } as const

/**
 * Labelled marks for what the ball does after the snap: each handoff and throw, and the catch after a throw. An event
 * with a problem is never left out: the engine skips it, so it is marked, underlined by hand with a broken tick, and
 * has no catch.
 */
function ballMarks(play: Play) {
  const { end } = eventsOf(play)
  return eventsOf(play).ball.flatMap((row) => {
    if (row.type === 'snap') return []
    // Kept on the line even if it would come after the play ends.
    if (!row.valid) return [{ at: Math.min(row.at, end), text: BALL_WORDS[row.type], flagged: true }]
    const marks: { at: number; text: string }[] = [{ at: row.at, text: BALL_WORDS[row.type] }]
    if (row.type === 'throw') marks.push({ at: row.arrives, text: 'Catch' })
    return marks
  })
}

/**
 * Drag to any moment of the play. The red tick is when the selected player's job matters most: the engine's
 * `momentOf`, unchanged. The job line above holds his job for its first `JOB_SECONDS` after the snap as a floor
 * for reading (see Overlay), so for a player whose moment is at the snap the tick and the switch to "why" differ.
 */
export function Timeline() {
  const play = useStore((s) => s.play)
  const selected = useStore((s) => s.selected)
  const t = useStore((s) => Math.max(0, s.t))
  const running = useStore((s) => s.clock !== 'stopped')
  const speed = useStore((s) => s.speed)
  const { seek, togglePlay, toggleSpeed } = useStore.getState()
  const { end } = eventsOf(play)
  // The same marks every frame while the play and player stay the same, so the labels are not measured again.
  // "Start" gives way to a ball event right after the snap: the event says more.
  const marks = useMemo(
    () => [{ at: 0, text: 'Start', yields: true }, ...ballMarks(play), { at: momentOf(play, selected), strong: true }],
    [play, selected],
  )

  return (
    <div className="timeline">
      <Button className="play" onClick={togglePlay} aria-label={running ? 'Pause' : 'Play'}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          {running ? <path d="M8.2 5.2 8 19M16 5l.2 13.8" /> : <path d="M7.2 4.6c.2 5 .1 9.8-.1 14.9 4.3-2.3 8.3-4.7 12.2-7.4C15.4 9.4 11.4 6.9 7.2 4.6Z" />}
        </svg>
      </Button>
      <Scrubber
        label="Time in the play"
        value={t}
        max={end}
        step={0.01}
        valueText={`${t.toFixed(1)} seconds`}
        marks={marks}
        onScrub={seek}
      />
      <Button className="speed" onClick={toggleSpeed} aria-label={speed === 1 ? 'Full speed' : 'Half speed'}>
        {speed === 1 ? 'Full' : 'Slow'}
      </Button>
    </div>
  )
}
