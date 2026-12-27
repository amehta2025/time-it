import { eventsOf, type Action, type Play, type Problem } from '../engine'

/**
 * A number of seconds or yards as the panel says it: to at most two decimals, without trailing zeros. The panel takes
 * no more than two decimals, so a value set there shows exactly as written: 1.25 stays 1.25, and 0.04 s is not "0 s".
 */
export const num = (n: number) => String(Math.round(n * 100) / 100)

/**
 * Reads a number of seconds or yards from a field. Empty means "none" (`undefined`); anything that is not a number is
 * `null`, so the caller can say so instead of guessing.
 */
export function reading(text: string): number | undefined | null {
  const t = text.trim()
  if (t === '') return undefined
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

/** Why a number written by hand is not taken: more than two decimals, which the panel could not show as written. */
export const twoPlaces = (n: number) => (Math.abs(n * 100 - Math.round(n * 100)) < 1e-9 ? null : 'Use at most two decimals.')

const ROUTE_NAMES: Record<string, string> = {
  go: 'a go', flat: 'a flat', drag: 'a drag', slant: 'a slant', out: 'an out', in: 'an in', curl: 'a curl',
  comeback: 'a comeback', corner: 'a corner', post: 'a post', wheel: 'a wheel',
}

/** How long a follow, block or guard lasts, in words. */
const lasting = (action: { for?: number }) => (action.for === undefined ? ' to the end' : ` for ${num(action.for)} s`)

/**
 * One step of a player's job as one plain line (spec §10): "Run an in, breaking at 15 yards", "Block LB for 1 s",
 * "Wait 0.5 s", "At 0.3 s, follow X to the end".
 */
export function stepLine(play: Play, action: Action): string {
  const label = (id: string | undefined) => (id === 'ball' ? 'the ball' : play.players.find((p) => p.id === id)?.label ?? id)
  let line: string
  switch (action.do) {
    case 'run': {
      const turns = action.path.length - 1
      const shape = action.route
        ? `${ROUTE_NAMES[action.route.name]}${action.route.depth === undefined ? '' : `, breaking at ${num(action.route.depth)} yards`}`
        : turns === 0 ? 'straight' : `with ${turns} ${turns === 1 ? 'turn' : 'turns'}`
      line = `Run ${shape}${action.backpedal ? ', backpedalling' : ''}`
      break
    }
    case 'wait':
      line = `Wait ${num(action.for)} s`
      break
    case 'follow':
      line = `Follow ${label(action.target)}${lasting(action)}`
      break
    case 'block':
      line = `${action.target ? `Block ${label(action.target)}` : 'Block whoever comes'}${lasting(action)}`
      break
    case 'guard':
      line = `Guard an area${lasting(action)}`
      break
  }
  return action.at === undefined ? line : `At ${num(action.at)} s, ${line[0].toLowerCase()}${line.slice(1)}`
}

/** The plain message of a problem, without the "X: " the engine puts in front, since the panel is already his. */
export const problemText = (p: Problem, label: string) => (p.message.startsWith(`${label}: `) ? p.message.slice(label.length + 2) : p.message)

/**
 * When step `index` of player `id` runs, as the engine plays it, kept within the play's timeline: a step that would
 * begin after the play ends (past `MAX_TIME`) shows as beginning and ending at the end, never beyond it (T3 review).
 */
export function stepTimes(play: Play, id: string, index: number): { begin: number; end: number } | null {
  const timeline = eventsOf(play)
  const step = timeline.actions[id]?.[index]
  if (!step) return null
  const inside = (t: number) => Math.min(timeline.end, Math.max(timeline.start, t))
  return { begin: inside(step.begin), end: inside(step.end) }
}
