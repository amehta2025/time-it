import type { Route, Stroke, Team, Vec } from '../schema/format'
import { distance, lengthOf, reach, simplify } from './geometry'
import { recognize } from './recognize'

/** Walked from start to end, a path stays this close to the stroke it came from, walked the same way. */
export const STROKE_TOLERANCE = 0.5
/** A stroke that begins this close to the player starts from the player. */
export const ATTACH_REACH = 1.5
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
 * - A tap (a stroke under `TAP_LENGTH` long) returns `null`. A forced connection that collapses to one point also returns null.
 * - With 'always', replace the first sample with the origin even outside reach. With 'never', keep the drawn start.
 * - By default, a stroke that begins within `ATTACH_REACH` of the player is treated as starting from him, unless that would
 *   shrink the gesture below `TAP_LENGTH` (a short stroke drawn back to him keeps its drawn start). An attached
 *   path leaves out his own spot, because a run starts from wherever he is.
 * - Jitter and redundant points are removed. Walked from start to end, the path stays within `STROKE_TOLERANCE` of
 *   the stroke walked the same way (a Fréchet distance), with the stroke's first point moved onto the player when it
 *   attaches. So a stroke that doubles back keeps its way back. Nothing moves further than that: the path is never
 *   clamped, trimmed or reshaped to match a route.
 * - A path that cannot be valid, such as one that leaves the field or needs more than 200 points to stay within
 *   the tolerance, still comes back within the tolerance and is never cut short. `parsePlay` is the gate, and names
 *   the player and the problem.
 * - `route` is a guess for an offensive player, or `null`. A defender's stroke is never named.
 *
 * The stroke itself is not changed and is not part of the result. The caller stores it as it was drawn.
 */
export function readStroke(stroke: Stroke, from: { at: Vec; team: Team; attach?: 'auto' | 'always' | 'never' }): { path: Vec[]; route: Route | null } | null {
  const drawn = stroke.points.map(([x, y]) => ({ x, y }))
  if (lengthOf(drawn) < TAP_LENGTH) return null

  const joined = [{ ...from.at }, ...drawn.slice(1)]
  const attached = from.attach === 'always' || (from.attach !== 'never' &&
    distance(drawn[0], from.at) <= ATTACH_REACH && lengthOf(joined) >= TAP_LENGTH)
  const line = attached ? joined : drawn
  const cleaned = fit(line, MOST_POINTS + (attached ? 1 : 0))
  const path = attached ? cleaned.slice(1) : cleaned

  if (!path.length) return null
  const route = from.team === 'offense' ? recognize(attached ? [{ ...from.at }, ...path] : path, from.at) : null
  return { path, route }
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
