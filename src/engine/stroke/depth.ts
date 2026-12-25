import type { Play, Player, Run, Vec } from '../schema/format'
import type { Suggestion } from '../movement/ball'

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

/**
 * The index in `line` of the break: the corner whose depth is closest to `depth`. With no corner, the point
 * whose depth is closest. Never the starting point. Ties go to the earlier point.
 */
function breakOf(line: readonly Vec[], depth: number): number {
  const corners = line.map((_, i) => i).filter(i => i > 0 && turnAt(line, i) >= CORNER)
  const candidates = corners.length ? corners : line.map((_, i) => i).slice(1)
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

/** For each named route whose depth is not a whole number of yards, offer the nearest whole yard. */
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
