import './kit.css'

export interface Mark {
  /** Where on the line, from 0 to `max`. */
  at: number
  /** A short word above the mark. Leave it out for a bare mark. */
  text?: string
  /** Draw it taller, in the accent. */
  strong?: boolean
}

export interface ScrubberProps {
  /** Names the slider for screen readers. */
  label: string
  value: number
  max: number
  step: number
  /** What a screen reader says for the current value. */
  valueText: string
  marks: readonly Mark[]
  onScrub: (value: number) => void
}

/** A hand-drawn line with marks and a thumb you drag. The value runs from 0 to `max`. */
export function Scrubber({ label, value, max, step, valueText, marks, onScrub }: ScrubberProps) {
  return (
    <div className="kit-scrubber">
      <svg viewBox="0 0 300 8" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 4.3C31 3.2 66 4.9 104 4.1s78-1.2 112 .1 58 .7 84-.4" />
      </svg>
      {marks.map((mark, i) => (
        <span key={mark.text ?? `mark ${i}`} className={mark.strong ? 'kit-mark kit-strong' : 'kit-mark'} style={{ left: `${(mark.at / max) * 100}%` }}>
          {mark.text}
        </span>
      ))}
      <input
        type="range"
        min={0}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        aria-valuetext={valueText}
        onChange={(e) => onScrub(Number(e.target.value))}
      />
    </div>
  )
}
