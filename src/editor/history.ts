import { parsePlay, type Play } from '../engine'
import { EditError } from './check'

/** The most steps kept to undo. */
export const MOST_STEPS = 100

/** A play kept in history, with the label of the edit between it and the play after it, such as "Move X". */
export interface Step {
  play: Play
  label: string
}

/**
 * Undo and redo. `present` is the play now. `past` holds earlier plays, oldest first; `future` holds plays undone,
 * next first. Each step's `label` names the edit that leads from it toward `present`, so the UI can say "Undo Move X".
 *
 * Only the play is kept. Selection, camera, time and view never go in history. A gesture is one step: the UI shows
 * a draft while the finger moves and commits once on release.
 */
export interface History {
  past: readonly Step[]
  present: Play
  future: readonly Step[]
}

/** A history with nothing to undo or redo. */
export function historyOf(play: Play): History {
  return { past: [], present: play, future: [] }
}

/**
 * Makes `next` the present, as one step called `label`, and clears what was undone. Committing the play that is
 * already present changes nothing. Only the newest `MOST_STEPS` steps are kept. Throws `EditError` if `next` does not
 * pass `parsePlay`, so history never holds a broken play. Accepting a suggestion commits its `next` this way.
 */
export function commit(history: History, next: Play, label: string): History {
  if (next === history.present) return history
  const parsed = parsePlay(next)
  if (!parsed.ok) throw new EditError(parsed.problems)
  const past = [...history.past, { play: history.present, label }].slice(-MOST_STEPS)
  return { past, present: next, future: [] }
}

/** Steps back once. With nothing to undo, returns `history` itself. */
export function undo(history: History): History {
  const step = history.past.at(-1)
  if (!step) return history
  return {
    past: history.past.slice(0, -1),
    present: step.play,
    future: [{ play: history.present, label: step.label }, ...history.future],
  }
}

/** Steps forward once. With nothing to redo, returns `history` itself. */
export function redo(history: History): History {
  const step = history.future[0]
  if (!step) return history
  return {
    past: [...history.past, { play: history.present, label: step.label }],
    present: step.play,
    future: history.future.slice(1),
  }
}

/** The label of the edit `undo` would take back, or `null`. */
export const undoLabel = (history: History): string | null => history.past.at(-1)?.label ?? null

/** The label of the edit `redo` would make again, or `null`. */
export const redoLabel = (history: History): string | null => history.future[0]?.label ?? null
