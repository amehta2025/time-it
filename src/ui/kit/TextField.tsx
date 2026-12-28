import { type ComponentProps, type KeyboardEvent, useLayoutEffect, useRef, useState } from 'react'
import './kit.css'

export interface TextFieldProps extends Omit<ComponentProps<'input'>, 'value' | 'onChange'> {
  /** Names the field for screen readers. */
  label: string
  value: string
  /**
   * Called once the writing is finished: on Enter or when the field loses focus, and only if the text changed.
   * Escape puts the old text back (and calls `onRevert`). Returning `false` says the text was not taken: it stays in the field as written,
   * so nothing the user wrote is lost.
   */
  onCommit: (value: string) => void | boolean
  /** Called when Escape puts the old text back, so anything kept of the text being written can be dropped too. */
  onRevert?: () => void
  /**
   * The longest the text should be. Nothing is cut: near and past the limit a quiet count shows how long it is, and
   * the caller decides what to do with a longer text.
   */
  limit?: number
  /** Wraps onto as many lines as the text needs, growing with it, instead of one line. Enter still finishes. */
  wrap?: boolean
}

/** How close to the limit, in characters, the count starts to show. */
const NEAR = 15

/** Text written over a pen underline. It commits once, when you finish, not on every key. */
export function TextField({ label, value, onCommit, onRevert, limit, wrap = false, className, ...rest }: TextFieldProps) {
  // What is being written, for the value it was started from. A new value from outside starts afresh.
  const [draft, setDraft] = useState<{ from: string; text: string } | null>(null)
  const text = draft?.from === value ? draft.text : value
  const setText = (next: string) => setDraft({ from: value, text: next })
  // Escape leaves without committing, though leaving the field also blurs it.
  const cancelled = useRef(false)
  // Finished writing is not kept once it is taken: the field shows `value` again, whatever happens to it next (an
  // undo, for example). Writing that was not taken stays as it was written.
  const finish = () => {
    if (cancelled.current) {
      cancelled.current = false
      setDraft(null)
    } else if (text === value || onCommit(text) !== false) setDraft(null)
  }
  const keys = (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      e.currentTarget.blur()
    }
    if (e.key === 'Escape') {
      cancelled.current = true
      setDraft(null)
      onRevert?.()
      e.currentTarget.blur()
    }
  }
  // A wrapping field is as tall as its text.
  const area = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const el = area.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [text, wrap])

  const classes = className ? `kit-field ${className}` : 'kit-field'
  const field = wrap ? (
    <textarea
      ref={area}
      className={`${classes} kit-field-wrap`}
      aria-label={label}
      value={text}
      rows={1}
      onChange={(e) => setText(e.target.value)}
      onBlur={finish}
      onKeyDown={keys}
      {...(rest as ComponentProps<'textarea'>)}
    />
  ) : (
    <input
      className={classes}
      aria-label={label}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={finish}
      onKeyDown={keys}
      {...rest}
    />
  )
  if (limit === undefined) return field
  return (
    <span className="kit-field-counted">
      {field}
      {text.length > limit - NEAR && (
        <span className={text.length > limit ? 'kit-count kit-count-over' : 'kit-count'} aria-live="polite">
          {`${text.length} of ${limit}`}
        </span>
      )}
    </span>
  )
}
