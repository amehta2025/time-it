import { useLayoutEffect, useRef, useState } from 'react'
import './kit.css'
import { quietLabels } from './quietLabels'

export interface Mark {
  /** Where on the line, from 0 to `max`. */
  at: number
  /** A short word above the mark. Leave it out for a bare mark. */
  text?: string
  /** Draw it taller, in the accent. */
  strong?: boolean
  /** Its label gives way to any other label it would overlap. */
  yields?: boolean
  /** Marked as having a problem: its word underlined by hand and its tick broken, in ink. */
  flagged?: boolean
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

/**
 * A hand-drawn line with marks and a thumb you drag. The value runs from 0 to `max`. When two labels would overlap,
 * the later one, or one that yields, is left out and only its tick shows. Pass the same `marks` array while nothing
 * changes: a new array measures the labels again.
 */
export function Scrubber({ label, value, max, step, valueText, marks, onScrub }: ScrubberProps) {
  const box = useRef<HTMLDivElement>(null)
  const [quiet, setQuiet] = useState<boolean[]>([])

  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => {
      const spans = [...el.querySelectorAll<HTMLElement>('.kit-mark')].map((span, i) => {
        const r = span.getBoundingClientRect()
        return { left: r.left, right: r.right, text: Boolean(span.textContent), yields: marks[i]?.yields }
      })
      const next = quietLabels(spans)
      setQuiet((old) => (old.length === next.length && old.every((q, i) => q === next[i]) ? old : next))
    }
    measure()
    // Labels are measured in the notebook font, which may still be loading the first time.
    let live = true
    void document.fonts.ready.then(() => live && measure())
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => {
      live = false
      watch.disconnect()
    }
  }, [marks, max])

  return (
    <div className="kit-scrubber" ref={box}>
      <svg viewBox="0 0 300 8" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 4.3C31 3.2 66 4.9 104 4.1s78-1.2 112 .1 58 .7 84-.4" />
      </svg>
      {marks.map((mark, i) => (
        <span
          key={i}
          className={['kit-mark', mark.strong && 'kit-strong', mark.flagged && 'kit-flagged', quiet[i] && 'kit-quiet'].filter(Boolean).join(' ')}
          style={{ left: `${(mark.at / max) * 100}%` }}
        >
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
