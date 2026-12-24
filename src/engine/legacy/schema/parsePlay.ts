import type { z } from 'zod'
import { playSchema, type Play } from './play'

export class PlayError extends Error {
  readonly problems: string[]
  constructor(name: string, problems: string[]) {
    super(`"${name}" is not a valid play:\n${problems.map((p) => `- ${p}`).join('\n')}`)
    this.name = 'PlayError'
    this.problems = problems
  }
}

/** Reads the value at a path, so messages can show what was actually written. */
function valueAt(input: unknown, path: PropertyKey[]): unknown {
  return path.reduce<unknown>((v, key) => (v as Record<PropertyKey, unknown> | undefined)?.[key], input)
}

function describe(issue: z.core.$ZodIssue, input: unknown): string {
  const path = issue.path
  const onPlayer = path[0] === 'assignments' && path.length > 1
  const rest = onPlayer ? path.slice(2) : path
  const place = rest.map((p) => (typeof p === 'number' ? `${p + 1}` : String(p))).join(' ').replace(/^steps (\d+)/, 'step $1')
  const where = [onPlayer ? String(path[1]) : 'Play', place].filter(Boolean).join(', ')
  const value = valueAt(input, path)

  if (value === undefined) return onPlayer && rest.length === 0 ? `${where}: this player is missing` : `${where}: this is missing`
  if (issue.code === 'unrecognized_keys') return `${where}: does not belong here: ${issue.keys.join(', ')}`
  if (issue.code === 'invalid_union' || issue.code === 'invalid_value') return `${where}: ${JSON.stringify(value)} is not an option`
  return `${where}: ${issue.message}`
}

/** Checks a play. Throws a PlayError that names each player and problem. */
export function parsePlay(input: unknown): Play {
  const result = playSchema.safeParse(input)
  if (result.success) return result.data
  const id = (input as { id?: unknown } | null)?.id
  throw new PlayError(typeof id === 'string' ? id : 'unnamed', result.error.issues.map((i) => describe(i, input)))
}
