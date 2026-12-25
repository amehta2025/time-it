import { FIELD_BACK, FIELD_DEEP, FIELD_HALF_WIDTH, type Route, type Stroke, type Team, type Vec } from '../schema/format'
import { distance, lengthOf, simplify } from './geometry'
import { recognize } from './recognize'

/** Every point of a path is this close to the stroke it came from, and every point of the stroke this close to the path. */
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

const onField = ({ x, y }: Vec): Vec => ({
  x: Math.max(-FIELD_HALF_WIDTH, Math.min(FIELD_HALF_WIDTH, x)),
  y: Math.max(FIELD_BACK, Math.min(FIELD_DEEP, y)),
})

/**
 * Turns a raw stroke into the path a player runs, and guesses which route it is.
 *
 * - A tap (a stroke under `TAP_LENGTH` long) returns `null`.
 * - A stroke that begins within `ATTACH_REACH` of the player is treated as starting from him. The path leaves out
 *   his own spot, because a run starts from wherever he is.
 * - Jitter and redundant points are removed. Every path point is within `STROKE_TOLERANCE` of the stroke and every
 *   stroke point within `STROKE_TOLERANCE` of the path, measured between the two lines with the stroke's first point
 *   moved onto the player when it attaches. The path keeps its corners where the stroke has them: it is never
 *   reshaped to match a route.
 * - Points beyond the edges of the field are brought back onto it, since a path may not leave the field.
 * - `route` is a guess for an offensive player, or `null`. A defender's stroke is never named.
 *
 * The stroke itself is not changed and is not part of the result. The caller stores it as it was drawn.
 */
export function readStroke(stroke: Stroke, from: { at: Vec; team: Team }): { path: Vec[]; route: Route | null } | null {
  const drawn = stroke.points.map(([x, y]) => ({ x, y }))
  if (lengthOf(drawn) < TAP_LENGTH) return null

  const attached = distance(drawn[0], from.at) <= ATTACH_REACH
  const line = attached ? [{ ...from.at }, ...drawn.slice(1)] : drawn
  // A scribble may need a looser fit to fit in a path, but never looser than the tolerance.
  let cleaned = simplify(line, CLEAN_TOLERANCE)
  for (const tolerance of [0.4, STROKE_TOLERANCE]) {
    if (cleaned.length - (attached ? 1 : 0) <= MOST_POINTS) break
    cleaned = simplify(line, tolerance)
  }
  const path = (attached ? cleaned.slice(1) : cleaned).map(onField)
  if (path.length === 0) return null

  const route = from.team === 'offense' ? recognize(attached ? [{ ...from.at }, ...path] : path, from.at) : null
  return { path, route }
}
