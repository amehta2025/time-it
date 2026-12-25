import type { Route, Stroke, Team, Vec } from '../schema/format'
import { distance, lengthOf, simplify, within } from './geometry'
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

/**
 * Turns a raw stroke into the path a player runs, and guesses which route it is.
 *
 * - A tap (a stroke under `TAP_LENGTH` long) returns `null`. Nothing else does.
 * - A stroke that begins within `ATTACH_REACH` of the player is treated as starting from him, unless that would
 *   shrink the gesture below `TAP_LENGTH` (a short stroke drawn back to him keeps its drawn start). An attached
 *   path leaves out his own spot, because a run starts from wherever he is.
 * - Jitter and redundant points are removed. Every path point is within `STROKE_TOLERANCE` of the stroke and every
 *   stroke point within `STROKE_TOLERANCE` of the path, measured between the two lines with the stroke's first point
 *   moved onto the player when it attaches. Nothing moves further than that: the path is never clamped, trimmed or
 *   reshaped to match a route.
 * - A path that cannot be valid, such as one that leaves the field or needs more than 200 points to stay within
 *   the tolerance, is still returned as drawn. `parsePlay` is the gate, and names the player and the problem.
 * - `route` is a guess for an offensive player, or `null`. A defender's stroke is never named.
 *
 * The stroke itself is not changed and is not part of the result. The caller stores it as it was drawn.
 */
export function readStroke(stroke: Stroke, from: { at: Vec; team: Team }): { path: Vec[]; route: Route | null } | null {
  const drawn = stroke.points.map(([x, y]) => ({ x, y }))
  if (lengthOf(drawn) < TAP_LENGTH) return null

  const joined = [{ ...from.at }, ...drawn.slice(1)]
  const attached = distance(drawn[0], from.at) <= ATTACH_REACH && lengthOf(joined) >= TAP_LENGTH
  const line = attached ? joined : drawn
  const cleaned = fit(line, MOST_POINTS + (attached ? 1 : 0))
  const path = attached ? cleaned.slice(1) : cleaned

  const route = from.team === 'offense' ? recognize(attached ? [{ ...from.at }, ...path] : path, from.at) : null
  return { path, route }
}

/**
 * The cleaned line, in at most `room` points if that is possible within `STROKE_TOLERANCE`.
 *
 * First, simplification at rising tolerances, which keeps only drawn points and is within its tolerance by
 * construction. A dense back-and-forth scribble can still need too many drawn points, although a line through
 * the middle of it would fit. So next, the middle is found by averaging every `width` consecutive samples, for
 * widening windows: a wobble that repeats every `width` samples cancels out exactly. That middle line is joined to
 * the exact drawn start and end, simplified, and accepted only after checking the tolerance both ways against the
 * drawing, sampled finely enough to prove it (see `within`). If nothing fits, the faithful line comes back as it
 * is, too long, for `parsePlay` to report. Nothing is ever cut off.
 */
function fit(line: Vec[], room: number): Vec[] {
  let faithful = simplify(line, CLEAN_TOLERANCE)
  for (const tolerance of [0.4, STROKE_TOLERANCE]) {
    if (faithful.length <= room) return faithful
    faithful = simplify(line, tolerance)
  }
  if (faithful.length <= room) return faithful
  for (let width = 2; width < line.length; width = Math.ceil(width * 1.5)) {
    const middle = [line[0], ...means(line, width), line[line.length - 1]]
    for (const tolerance of [0.05, 0.1, 0.2, 0.3]) {
      const candidate = simplify(middle, tolerance)
      if (candidate.length <= room && within(line, candidate, STROKE_TOLERANCE)) return candidate
    }
  }
  return faithful
}

/** The mean of every run of `width` consecutive points, in order. */
function means(line: readonly Vec[], width: number): Vec[] {
  const sumX = [0], sumY = [0]
  for (const p of line) {
    sumX.push(sumX[sumX.length - 1] + p.x)
    sumY.push(sumY[sumY.length - 1] + p.y)
  }
  return Array.from({ length: line.length - width + 1 }, (_, i) => ({
    x: (sumX[i + width] - sumX[i]) / width,
    y: (sumY[i + width] - sumY[i]) / width,
  }))
}
