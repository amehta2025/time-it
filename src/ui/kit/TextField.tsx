import { type ComponentProps, useRef, useState } from 'react'
import './kit.css'

export interface TextFieldProps extends Omit<ComponentProps<'input'>, 'value' | 'onChange'> {
  /** Names the field for screen readers. */
  label: string
  value: string
  /**
   * Called once the writing is finished: on Enter or when the field loses focus, and only if the text changed.
   * Escape puts the old text back.
   */
  onCommit: (value: string) => void
}

/** A short line of text written over a pen underline. It commits once, when you finish, not on every key. */
export function TextField({ label, value, onCommit, className, ...rest }: TextFieldProps) {
  // What is being written, for the value it was started from. A new value from outside starts afresh.
  const [draft, setDraft] = useState<{ from: string; text: string } | null>(null)
  const text = draft?.from === value ? draft.text : value
  const setText = (next: string) => setDraft({ from: value, text: next })
  // Escape leaves without committing, though leaving the field also blurs it.
  const cancelled = useRef(false)
  // Finished writing is never kept: once committed or cancelled, the field shows `value` again, whatever happens to
  // it next (an undo, for example).
  const finish = () => {
    if (cancelled.current) cancelled.current = false
    else if (text !== value) onCommit(text)
    setDraft(null)
  }
  return (
    <input
      className={className ? `kit-field ${className}` : 'kit-field'}
      aria-label={label}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={finish}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') {
          cancelled.current = true
          setDraft(null)
          e.currentTarget.blur()
        }
      }}
      {...rest}
    />
  )
}
