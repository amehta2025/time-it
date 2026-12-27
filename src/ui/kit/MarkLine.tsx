import { type KeyboardEvent, type PointerEvent, useLayoutEffect, useRef, useState } from 'react'
import './kit.css'
import { quietLabels } from './quietLabels'

export interface LineMark {
  /** Where on the line, from 0 to `max`. */
  at: number
  /** A short word above the mark. */
  text: string
  /** What a screen reader says for it. */
  label: string
  /** A finger can drag it along the line. */
  movable?: boolean
  /** Marked as having a problem: its word underlined by hand, in ink. */
  flagged?: boolean
  /** The one whose options are open: its ring filled in and its word underlined. */
  open?: boolean
  /** Its word gives way to any other word it would overlap. */
  yields?: boolean
}

export interface MarkLineProps {
  /** Names the line for screen readers. */
  label: string
  max: number
  /** Where a moved mark lands, to the nearest `step`. */
  step: number
  /** The lowest and highest a movable mark may go, by its index, so marks keep their order. */
  range: (index: number) => [number, number]
  marks: readonly LineMark[]
  /** A tap on a mark, or Enter on it. */
  onPick: (index: number) => void
  /** While a finger drags mark `index`, where it is now. */
  onDrag: (index: number, at: number) => void
  /** Where the finger let mark `index` go, or where an arrow key moved it. */
  onDrop: (index: number, at: number) => void
}

/** A finger that moves less than this, in pixels, is a tap, not a drag. */
const STILL = 8

/**
 * A hand-drawn line of marks, each a 44 px target: tap one to pick it, drag a movable one along the line. Each mark is
 * a slider for screen readers and keyboards: the arrow keys move it a `step`, Enter picks it. When two words would
 * overlap, the later one, or one that yields, is left out and only its tick shows.
 */
export function MarkLine({ label, max, step, range, marks, onPick, onDrag, onDrop }: MarkLineProps) {
  const box = useRef<HTMLDivElement>(null)
  const [quiet, setQuiet] = useState<boolean[]>([])
  const held = useRef<{ index: number; pointer: number; x: number; moved: boolean; at: number } | null>(null)

  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => {
      const spans = [...el.querySelectorAll<HTMLElement>('.kit-line-word')].map((span, i) => {
        const r = span.getBoundingClientRect()
        return { left: r.left, right: r.right, text: Boolean(span.textContent), yields: marks[i]?.yields }
      })
      const next = quietLabels(spans)
      setQuiet((old) => (old.length === next.length && old.every((q, i) => q === next[i]) ? old : next))
    }
    measure()
    let live = true
    void document.fonts.ready.then(() => live && measure())
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => {
      live = false
      watch.disconnect()
    }
  }, [marks, max])

  const place = (index: number, at: number) => {
    const [low, high] = range(index)
    return Math.min(high, Math.max(low, Math.round(at / step) * step))
  }
  const at = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect()
    return ((e.clientX - r.left) / r.width) * max
  }

  const down = (index: number) => (e: PointerEvent<HTMLSpanElement>) => {
    if (held.current) return
    held.current = { index, pointer: e.pointerId, x: e.clientX, moved: false, at: marks[index].at }
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  const move = (e: PointerEvent<HTMLSpanElement>) => {
    const h = held.current
    if (!h || h.pointer !== e.pointerId || !marks[h.index]?.movable) return
    if (!h.moved && Math.abs(e.clientX - h.x) < STILL) return
    h.moved = true
    h.at = place(h.index, at(e))
    onDrag(h.index, h.at)
  }
  const up = (e: PointerEvent<HTMLSpanElement>) => {
    const h = held.current
    if (!h || h.pointer !== e.pointerId) return
    held.current = null
    if (h.moved) onDrop(h.index, place(h.index, at(e)))
    else onPick(h.index)
  }
  const cancel = (e: PointerEvent<HTMLSpanElement>) => {
    const h = held.current
    if (!h || h.pointer !== e.pointerId) return
    held.current = null
    // Put it back where it was.
    if (h.moved) onDrop(h.index, marks[h.index].at)
  }
  const keys = (index: number) => (e: KeyboardEvent<HTMLSpanElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onPick(index)
      return
    }
    const by = { ArrowRight: step, ArrowUp: step, ArrowLeft: -step, ArrowDown: -step }[e.key]
    if (by === undefined || !marks[index].movable) return
    e.preventDefault()
    onDrop(index, place(index, marks[index].at + by))
  }

  return (
    <div className="kit-markline" ref={box} role="group" aria-label={label}>
      <svg viewBox="0 0 300 8" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 4.3C31 3.2 66 4.9 104 4.1s78-1.2 112 .1 58 .7 84-.4" />
      </svg>
      {marks.map((mark, i) => (
        <span
          key={i}
          role="slider"
          tabIndex={0}
          aria-label={mark.label}
          aria-valuemin={0}
          aria-valuemax={max}
          aria-valuenow={mark.at}
          aria-valuetext={`${mark.text}, ${Math.round(mark.at * 100) / 100} seconds`}
          aria-readonly={!mark.movable}
          className={['kit-line-mark', mark.movable && 'kit-movable', mark.flagged && 'kit-flagged', mark.open && 'kit-open'].filter(Boolean).join(' ')}
          style={{ left: `${(mark.at / max) * 100}%` }}
          onPointerDown={down(i)}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={cancel}
          onKeyDown={keys(i)}
        >
          <span className={quiet[i] ? 'kit-line-word kit-quiet' : 'kit-line-word'}>{mark.text}</span>
        </span>
      ))}
    </div>
  )
}
