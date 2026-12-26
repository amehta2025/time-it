import type { Route, RouteName, Vec } from '../schema/format'
import { distance, simplify } from './geometry'

/**
 * How far the shape may wander from the run and still count as one straight leg, in yards. Coarse on purpose:
 * a rounded break, or a leg drawn with a slight bow, still reads as one corner between two legs.
 */
export const SHAPE_TOLERANCE = 1
/** Legs shorter than this are part of a corner, not a leg of their own. */
const SHORTEST_LEG = 0.75
/** A route has at most a stem, a rounded corner and a final leg. */
const MOST_LEGS = 3
/** More turning than this in total is a loop or a scribble, not a route. */
const MOST_TURNING = 200
/** A coarse shape with more points than this is a scribble, not a route, so there is no need to finish it. */
const MOST_SHAPE = 16

/** One straight leg of the shape. `angle` is in degrees: 0 upfield, +90 toward his sideline, -90 toward the ball. */
interface Leg { angle: number; length: number; from: Vec; to: Vec }

const degrees = (radians: number) => (radians * 180) / Math.PI
const between = (value: number, low: number, high: number) => value >= low && value <= high
/** Depths are measured to the tenth of a yard, which is finer than anyone draws. */
const tenth = (value: number) => Math.round(value * 10) / 10

/**
 * The straight legs of the run's coarse shape, with angles mirrored so that +90° is toward his sideline, or `null`
 * for a shape too busy to be a route.
 */
function legsOf(line: readonly Vec[], at: Vec): Leg[] | null {
  const outside = at.x >= 0 ? 1 : -1
  const shape = simplify(line, SHAPE_TOLERANCE, MOST_SHAPE)
  if (!shape) return null
  const legs: Leg[] = []
  for (let i = 1; i < shape.length; i++) {
    const [from, to] = [shape[i - 1], shape[i]]
    const length = distance(from, to)
    if (length < SHORTEST_LEG && legs.length && i < shape.length - 1) continue
    legs.push({ angle: degrees(Math.atan2((to.x - from.x) * outside, to.y - from.y)), length, from, to })
  }
  return legs
}

/**
 * The point where recognition says the stem ends and the route breaks, or `null` for a one-leg shape. It is
 * always one of the points of `line`, so `setDepth` can find the same break the depth was measured at.
 */
export function stemEnd(line: readonly Vec[], at: Vec): Vec | null {
  const legs = legsOf(line, at)
  return legs && legs.length >= 2 ? legs[0].to : null
}

/**
 * Names the shape of an offensive run, or returns `null` when it is not clearly one route. A guess only: the
 * caller shows it as a suggestion and stores it only if the user accepts it.
 *
 * `line` is the run as the player travels it, from where he starts. `at` is where he lines up, which decides
 * which way is "outside": toward the sideline on his side of the ball. A player lined up on the ball counts as
 * being on the right.
 *
 * The rules, with angles measured from straight upfield toward his sideline:
 *
 * | Shape | Route |
 * |---|---|
 * | One leg within 15° of upfield, 8 yards or more | `go` |
 * | One leg 50–120° outside, never more than 4 yards upfield | `flat` |
 * | One leg 60–120° inside, never more than 6 yards past the line | `drag` |
 * | One leg 20–60° inside, 4 yards or more | `slant` |
 * | A stem within 25° of upfield, then a leg 60–120° outside | `out`, or `flat` if the stem is under 2.5 yards and breaks within 3 yards of the line |
 * | A stem, then a leg 60–120° inside | `in`, or `drag` if the stem is under 2.5 yards and breaks within 4 yards of the line |
 * | A stem of 5 yards or more, then a leg 20–60° outside | `corner` |
 * | A stem, then a leg 20–60° inside | `post` if the stem is 5 yards or more, otherwise `slant` |
 * | A stem, then a leg 120–165° outside, no longer than the stem | `comeback` |
 * | A stem, then a leg turning back more than 165°, or 120° or more inside, no longer than the stem | `curl` |
 * | A first leg 40–120° outside, then a leg of 4 yards or more within 30° of upfield | `wheel` |
 *
 * Anything else, including more than three legs, turns in both directions or a loop, gets no name.
 */
export function recognize(line: readonly Vec[], at: Vec): Route | null {
  const legs = legsOf(line, at)
  if (!legs || legs.length === 0 || legs.length > MOST_LEGS) return null

  // Every turn goes the same way, and not too far in total.
  const turns = legs.slice(1).map((leg, i) => {
    const d = leg.angle - legs[i].angle
    return d > 180 ? d - 360 : d < -180 ? d + 360 : d
  })
  if (turns.some(t => Math.sign(t) !== Math.sign(turns[0]))) return null
  if (Math.abs(turns.reduce((sum, t) => sum + t, 0)) > MOST_TURNING) return null

  const deepest = Math.max(...line.map(p => p.y))
  const named = (name: RouteName, depth?: number): Route => (depth === undefined ? { name } : { name, depth: tenth(depth) })

  if (legs.length === 1) {
    const [{ angle, length }] = legs
    if (Math.abs(angle) <= 15 && length >= 8) return named('go')
    if (between(angle, 50, 120) && deepest - line[0].y <= 4) return named('flat')
    if (between(angle, -120, -60) && deepest <= 6) return named('drag')
    if (between(angle, -60, -20) && length >= 4) return named('slant')
    return null
  }

  const [stem, last] = [legs[0], legs[legs.length - 1]]
  const turn = last.angle
  // The break is where the stem ends. It is a point of the run, so its height is a depth the editor can move.
  const depth = stem.to.y
  if (Math.abs(stem.angle) <= 25) {
    const short = stem.length < 2.5
    if (between(turn, 60, 120)) return short && depth <= 3 ? named('flat') : named('out', depth)
    if (between(turn, -120, -60)) return short && depth <= 4 ? named('drag', depth) : named('in', depth)
    if (between(turn, 20, 60) && stem.length >= 5) return named('corner', depth)
    if (between(turn, -60, -20)) return stem.length >= 5 ? named('post', depth) : named('slant', depth)
    if (last.length <= stem.length) {
      if (between(turn, 120, 165)) return named('comeback', depth)
      if (Math.abs(turn) > 165 || between(turn, -180, -120)) return named('curl', depth)
    }
    return null
  }
  if (between(stem.angle, 40, 120) && Math.abs(turn) <= 30 && last.length >= 4) return named('wheel')
  return null
}
