import type { Route, Stroke, Team, Vec } from '../schema/format'
import { distance, lengthOf, reach, simplify } from './geometry'
import { recognize } from './recognize'

/** Walked from start to end, a path stays this close to the stroke it came from, walked the same way. */
export const STROKE_TOLERANCE = 0.5
/** A stroke that begins this close to the player starts from the player. */
export const ATTACH_REACH = 1.5
/** A pen handle can sit farther from the line than an ordinary touch. */
export const ALWAYS_REACH = 4
export type Attach = 'auto' | 'always' | 'never'
/** A stroke shorter than this is a tap. */
export const TAP_LENGTH = 1
/**
 * Jitter is removed to this tolerance, which leaves room inside `STROKE_TOLERANCE`. A near-straight stroke with
 * finger wobble of a few hundredths of a yard becomes one straight line, so he runs it at full speed.
 */
export const CLEAN_TOLERANCE = 0.3
/** The most points a run's path may have. */
const MOST_POINTS = 200

/**
 * Turns a raw stroke into the path a player runs, and guesses which route it is.
 *
 * - A stroke under TAP_LENGTH returns null. The raw samples never change.
 * - Auto replaces only the first sample within ATTACH_REACH unless that would collapse the stroke.
 * - Always moves the entire line by the origin offset within reach (default ALWAYS_REACH). Farther away, it keeps
 *   the drawn start, just like never. Only this translation yields a nonzero shift.
 * - reached means the path attached and omits its implicit origin. Cleanup preserves the order
 *   and shape of the resulting line within STROKE_TOLERANCE, including backtracks.
 * - A path that cannot be valid, such as one that leaves the field or needs more than 200 points to stay within
 *   the tolerance, still comes back within the tolerance and is never cut short. `parsePlay` is the gate, and names
 *   the player and the problem.
 * - `route` is a guess for an offensive player, or `null`. A defender's stroke is never named.
 *
 * The stroke itself is not changed and is not part of the result. The caller stores it as it was drawn.
 */
export function readStroke(stroke: Stroke, from: { at: Vec; team: Team; attach?: Attach; reach?: number }): {
  path: Vec[]; route: Route | null; shift: Vec; reached: boolean
} | null {
  const { at, team, attach = 'auto', reach = ALWAYS_REACH } = from
  if (attach !== 'auto' && attach !== 'always' && attach !== 'never') throw new RangeError('Unknown stroke attachment.')
  if (attach === 'always' && (!Number.isFinite(reach) || reach <= 0)) {
    throw new RangeError('Stroke reach must be a positive finite number of yards.')
  }
  const drawn = stroke.points.map(([x, y]) => ({ x, y }))
  if (lengthOf(drawn) < TAP_LENGTH) return null

  let line = drawn
  let reached = false
  const shift = { x: 0, y: 0 }
  const gap = distance(drawn[0], at)
  if (attach === 'always' && gap <= reach) {
    shift.x = at.x - drawn[0].x
    shift.y = at.y - drawn[0].y
    line = drawn.map(({ x, y }) => ({ x: x + shift.x, y: y + shift.y }))
    line[0] = { ...at }
    if (lengthOf(line) < TAP_LENGTH) return null
    reached = true
  } else if (attach === 'auto' && gap <= ATTACH_REACH) {
    const joined = [{ ...at }, ...drawn.slice(1)]
    if (lengthOf(joined) >= TAP_LENGTH) {
      line = joined
      reached = true
    }
  }
  const cleaned = fit(line, MOST_POINTS + (reached ? 1 : 0))
  const path = reached ? cleaned.slice(1) : cleaned
  if (!path.length) return null
  const route = team === 'offense' ? recognize(reached ? [{ ...at }, ...path] : path, at) : null
  return { path, route, shift, reached }
}

/**
 * The cleaned line, in at most `room` points if that is possible within `STROKE_TOLERANCE`.
 *
 * First, simplification at `CLEAN_TOLERANCE`, which keeps only drawn points, in order. If that needs more than
 * `room`, a looser fit at `STROKE_TOLERANCE` that may also run down the middle of a dense back-and-forth stroke
 * (see `reach`). Both are within their tolerance of the drawing in the Fréchet sense by construction. If even the
 * looser fit needs more than `room`, it comes back as it is, too long, for `parsePlay` to report. Nothing is ever
 * cut off.
 */
function fit(line: Vec[], room: number): Vec[] {
  return simplify(line, CLEAN_TOLERANCE, room) ?? reach(line, STROKE_TOLERANCE)
}
