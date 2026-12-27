import { type CSSProperties, type KeyboardEvent, useLayoutEffect, useRef, useState } from 'react'
import { Button } from './Button'
import { choiceWidth, TARGET } from './choiceWidth'
import './kit.css'

export interface Choice<T extends string> {
  value: T
  /** What the button shows. */
  text: string
  /** What a screen reader says. */
  label: string
  /** Choices are shown in runs by group, with a drawn mark where a new group starts. */
  group?: string
}

export interface ChoiceRowProps<T extends string> {
  /** Names the group for screen readers. */
  label: string
  choices: readonly Choice<T>[]
  /** The chosen value, or nothing when none is chosen. */
  chosen?: T
  onChoose: (value: T) => void
  /** Hide the row unless a keyboard is moving through it. */
  keyboardOnly?: boolean
  /** Draw the chosen one in ink, underlined, instead of the accent, for a row that is not choosing whose view it is. */
  ink?: boolean
}

/**
 * A row of short toggle buttons, every one at least 44 px each way. The chosen one is pressed and underlined, drawn in
 * the accent, or in ink with `ink`. A row with more than fits scrolls sideways and keeps the chosen one in view. The row is one stop for the
 * Tab key; the arrow keys, Home and End move along it.
 */
export function ChoiceRow<T extends string>({ label, choices, chosen, onChoose, keyboardOnly = false, ink = false }: ChoiceRowProps<T>) {
  const row = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(TARGET)
  const [focus, setFocus] = useState<T | undefined>(undefined)
  const current = focus ?? chosen ?? choices[0]?.value

  useLayoutEffect(() => {
    const el = row.current
    if (!el) return
    const measure = () => setWidth(choiceWidth(el.clientWidth, choices.length))
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [choices.length])

  // Keep the chosen one in view, centred where the row allows.
  useLayoutEffect(() => {
    const el = row.current
    const index = choices.findIndex((c) => c.value === chosen)
    if (!el || index < 0) return
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollTo({ left: index * width + width / 2 - el.clientWidth / 2, behavior: smooth ? 'smooth' : 'instant' })
  }, [chosen, choices, width])

  const move = (e: KeyboardEvent) => {
    const at = choices.findIndex((c) => c.value === current)
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: choices.length - 1 }[e.key]
    if (to === undefined || to < 0 || to >= choices.length) return
    e.preventDefault()
    setFocus(choices[to].value)
    row.current?.querySelectorAll('button')[to]?.focus()
  }

  return (
    <div
      ref={row}
      className={['kit-choices', keyboardOnly && 'kit-keyboard-only', ink && 'kit-ink'].filter(Boolean).join(' ')}
      role="group"
      aria-label={label}
      onKeyDown={move}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setFocus(undefined)}
      style={{ '--kit-choice': `${width}px` } as CSSProperties}
    >
      {choices.map((choice, i) => (
        <Button
          key={choice.value}
          className={i > 0 && choice.group !== choices[i - 1].group ? 'kit-group-start' : undefined}
          aria-label={choice.label}
          aria-pressed={choice.value === chosen}
          tabIndex={choice.value === current ? 0 : -1}
          onFocus={() => setFocus(choice.value)}
          onClick={() => onChoose(choice.value)}
        >
          {choice.text}
        </Button>
      ))}
    </div>
  )
}
