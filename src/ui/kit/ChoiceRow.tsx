import { Button } from './Button'
import './kit.css'

export interface Choice<T extends string> {
  value: T
  /** What the button shows. */
  text: string
  /** What a screen reader says. */
  label: string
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
}

/** A row of short toggle buttons. The chosen one is pressed and drawn in the accent. */
export function ChoiceRow<T extends string>({ label, choices, chosen, onChoose, keyboardOnly = false }: ChoiceRowProps<T>) {
  return (
    <div className={keyboardOnly ? 'kit-choices kit-keyboard-only' : 'kit-choices'} role="group" aria-label={label}>
      {choices.map((choice) => (
        <Button key={choice.value} aria-label={choice.label} aria-pressed={choice.value === chosen} onClick={() => onChoose(choice.value)}>
          {choice.text}
        </Button>
      ))}
    </div>
  )
}
