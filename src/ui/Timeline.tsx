import { eventsOf, momentOf } from '../engine/legacy'
import { useStore } from '../store'

/** Drag to any moment of the play. The red tick is when the selected player's job matters most. */
export function Timeline() {
  const play = useStore((s) => s.play)
  const selected = useStore((s) => s.selected)
  const t = useStore((s) => Math.max(0, s.t))
  const running = useStore((s) => s.clock !== 'stopped')
  const speed = useStore((s) => s.speed)
  const { seek, togglePlay, toggleSpeed } = useStore.getState()
  const { throw: thrown, catch: caught, end } = eventsOf(play)
  const left = (time: number) => ({ left: `${(time / end) * 100}%` })

  return (
    <div className="timeline">
      <button type="button" className="play" onClick={togglePlay} aria-label={running ? 'Pause' : 'Play'}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          {running ? <path d="M8.2 5.2 8 19M16 5l.2 13.8" /> : <path d="M7.2 4.6c.2 5 .1 9.8-.1 14.9 4.3-2.3 8.3-4.7 12.2-7.4C15.4 9.4 11.4 6.9 7.2 4.6Z" />}
        </svg>
      </button>
      <div className="track">
        <svg viewBox="0 0 300 8" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 4.3C31 3.2 66 4.9 104 4.1s78-1.2 112 .1 58 .7 84-.4" />
        </svg>
        {([['Start', 0], ['Throw', thrown], ['Catch', caught]] as const).map(([name, time]) => (
          <span key={name} className="tick" style={left(time)}>
            {name}
          </span>
        ))}
        <span className="tick mine" style={left(momentOf(play, selected))} />
        <input
          type="range"
          min={0}
          max={end}
          step={0.01}
          value={t}
          aria-label="Time in the play"
          aria-valuetext={`${t.toFixed(1)} seconds`}
          onChange={(e) => seek(Number(e.target.value))}
        />
      </div>
      <button type="button" className="speed" onClick={toggleSpeed} aria-label={speed === 1 ? 'Full speed' : 'Half speed'}>
        {speed === 1 ? 'Full' : 'Slow'}
      </button>
    </div>
  )
}
