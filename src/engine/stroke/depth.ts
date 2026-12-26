import type { Play, Player, Run, Vec } from '../schema/format'
import type { Suggestion } from '../movement/ball'
import { parsePlay } from '../schema/parsePlay'
import { stemEnd } from './recognize'

/** A turn of at least this much, in degrees, marks a corner of the path. */
const CORNER = 20

/** Where a run starts: the end of his last earlier run, or else where he lines up. */
function origin(player: Player, action: number): Vec {
  for (let i = action - 1; i >= 0; i--) {
    const earlier = player.actions?.[i]
    if (earlier?.do === 'run') return earlier.path[earlier.path.length - 1]
  }
  return player.start
}

/** Degrees the line turns at point `i`. */
function turnAt(line: readonly Vec[], i: number): number {
  if (i <= 0 || i >= line.length - 1) return 0
  const a = Math.atan2(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y)
  const b = Math.atan2(line[i + 1].x - line[i].x, line[i + 1].y - line[i].y)
  const d = Math.abs(b - a) % (2 * Math.PI)
  return ((d > Math.PI ? 2 * Math.PI - d : d) * 180) / Math.PI
}

/** Recognition measures depths to the tenth of a yard, so the break is within half of that of the stored depth. */
const MEASURED = 0.05 + 1e-9

/**
 * The index in `line` of the break, never the starting point.
 *
 * The break is the point the stored depth was measured at: a point at that depth. If several points are, the
 * one recognition chose as the end of the stem wins (read with or without the start, since a stroke drawn away
 * from the player is recognised from its own first point). This keeps the break recognition named even when
 * another bend in the path is sharper. A depth typed by hand, with no point at it, falls back to the corner
 * nearest that depth, or to the nearest point if the path has no corner. Ties go to the earlier point.
 */
function breakOf(line: readonly Vec[], depth: number): number {
  const points = line.map((_, i) => i).slice(1)
  const level = points.filter(i => Math.abs(line[i].y - depth) <= MEASURED)
  if (level.length > 1) {
    for (const shape of [line, line.slice(1)]) {
      const end = stemEnd(shape, line[0])
      const chosen = end && level.find(i => line[i].x === end.x && line[i].y === end.y)
      if (chosen) return chosen
    }
  }
  if (level.length) return level[0]
  const corners = points.filter(i => turnAt(line, i) >= CORNER)
  const candidates = corners.length ? corners : points
  return candidates.reduce((best, i) => (Math.abs(line[i].y - depth) < Math.abs(line[best].y - depth) ? i : best))
}

/**
 * Moves the break of a named route to `depth` yards past the line of scrimmage. The stem stretches or shrinks
 * upfield, and everything after the break moves by the same amount, so that part keeps its exact shape.
 *
 * The stem's own points keep their place along it: each one's height above where the run starts is scaled by
 * the same factor as the break's. The raw `stroke` is left alone. Throws `RangeError` if the action is not a
 * `run` with a `route.depth`, or if `depth` is not a finite number.
 */
export function setDepth(play: Play, playerId: string, action: number, depth: number): Play {
  const index = play.players.findIndex(p => p.id === playerId)
  const player = play.players[index]
  const run = player?.actions?.[action]
  if (!player || run?.do !== 'run' || run.route?.depth === undefined) {
    throw new RangeError(`${playerId}: step ${action + 1} is not a run with a route depth.`)
  }
  if (!Number.isFinite(depth)) throw new RangeError(`${player.label}: a route depth must be a number of yards.`)

  const start = origin(player, action)
  const line = [start, ...run.path]
  const corner = breakOf(line, run.route.depth)
  const shift = depth - line[corner].y
  const rise = line[corner].y - start.y
  // How much the stem's height grows. A stem with no height has nothing to stretch.
  const stretch = rise === 0 ? 1 : (rise + shift) / rise

  const path = run.path.map((p, i): Vec => {
    if (i + 1 >= corner) return { x: p.x, y: p.y + shift }
    return { x: p.x, y: start.y + (p.y - start.y) * stretch }
  })
  const moved: Run = { ...run, path, route: { ...run.route, depth } }
  const actions = player.actions!.map((a, i) => (i === action ? moved : a))
  const players = play.players.map((p, i) => (i === index ? { ...p, actions } : p))
  return { ...play, players }
}

/** A suggestion with the step it belongs to, for ordering. */
type Placed = Suggestion & { action?: number }

/**
 * For each named route whose depth is not a whole number of yards, offer the nearest whole yard. An offer whose
 * result would not be a valid play, for example because the end of the route would cross the back of the end
 * zone, is not made. The geometry is never clamped to make it fit.
 */
function routeDepths(play: Play): Placed[] {
  const out: Placed[] = []
  for (const player of play.players) {
    for (const [action, run] of (player.actions ?? []).entries()) {
      if (run.do !== 'run' || run.route?.depth === undefined) continue
      const { name, depth } = run.route
      const whole = Math.round(depth)
      if (Math.abs(whole - depth) < 1e-9) continue
      let next: Play
      try {
        next = setDepth(play, player.id, action, whole)
      } catch {
        continue
      }
      // Moving the break moves everything after it. If that would leave the field, there is nothing to offer.
      if (!parsePlay(next).ok) continue
      out.push({
        kind: 'route-depth', player: player.id, action, next,
        message: `${player.label}: break the ${name} at ${whole} yards, not ${depth}.`,
      })
    }
  }
  return out
}

/** The public shape of a suggestion, without the step kept for ordering. */
const outward = ({ kind, player, message, next }: Placed): Suggestion =>
  player === undefined ? { kind, message, next } : { kind, player, message, next }

/** Plain code-point order, the same everywhere. */
const byKind = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/**
 * Adds the stroke suggestions to `others` and puts them all in the documented order: by player, then by step,
 * then by kind. Suggestions without a step, such as ball timing, come before a player's step suggestions.
 */
export function withRouteDepths(play: Play, others: Suggestion[]): Suggestion[] {
  const order = new Map(play.players.map((p, i) => [p.id, i]))
  const rank = (s: Placed) => order.get(s.player ?? '') ?? -1
  return [...others, ...routeDepths(play)]
    .map((s, i) => ({ s: s as Placed, i }))
    .sort((a, b) => rank(a.s) - rank(b.s) || (a.s.action ?? -1) - (b.s.action ?? -1) || byKind(a.s.kind, b.s.kind) || a.i - b.i)
    .map(({ s }) => outward(s))
}
