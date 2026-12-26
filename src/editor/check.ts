import { parsePlay, type Play, type Problem } from '../engine'

/** An edit that would leave the play broken. The UI must not offer it; `problems` says why, naming the player. */
export class EditError extends Error {
  readonly problems: Problem[]
  constructor(problems: Problem[]) {
    super(problems.map(p => p.message).join(' '))
    this.name = 'EditError'
    this.problems = problems
  }
}

/** Whether two plays, or parts of plays, hold the same data. Plays are plain JSON, so this is a structural compare. */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const keys = Object.keys(a).filter(k => (a as Record<string, unknown>)[k] !== undefined)
  const other = Object.keys(b).filter(k => (b as Record<string, unknown>)[k] !== undefined)
  if (keys.length !== other.length) return false
  return keys.every(k => same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
}

/**
 * The end of every operation: `before` itself if nothing changed, otherwise `next` once it passes `parsePlay`.
 * Throws `EditError` if it does not. Returns `next`, not the parsed copy, so unchanged parts keep their identity.
 */
export function settle(before: Play, next: Play): Play {
  if (same(before, next)) return before
  const parsed = parsePlay(next)
  if (!parsed.ok) throw new EditError(parsed.problems)
  return next
}
