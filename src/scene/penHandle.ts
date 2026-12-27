import type { Player, Vec } from '../engine'
import type { Point } from './pen'

/** The ink of a stroke being drawn: its samples, moved by `shift`. The samples themselves are stored unmoved. */
export function wetPoints(points: readonly [number, number, number][], shift: Vec): Point[] {
  return points.map(([x, y]): Point => [x + shift.x, y + shift.y])
}

/**
 * How far past the end of his line the pen handle sits, in yards: far enough from his mark that a finger can pick one
 * or the other (the nearer wins), close enough to read as the end of his line.
 */
export const HANDLE_GAP = 2.5

/** The end of his line as drawn: the last point of his last run, or where he lines up if he has no run yet. */
export function lineEnd(player: Player): Vec {
  const runs = (player.actions ?? []).filter((a) => a.do === 'run')
  const last = runs.at(-1)
  return last ? last.path[last.path.length - 1] : { x: player.start.x, y: player.start.y }
}

/**
 * Where the pen handle sits for `player`: `HANDLE_GAP` past the end of his line, the way the line was going. With no
 * line yet, in front of him: upfield for the offense, toward the offense for the defense.
 */
export function penHandle(player: Player): Vec {
  const end = lineEnd(player)
  const path = (player.actions ?? []).flatMap((a) => (a.do === 'run' ? a.path : []))
  const before = path.length >= 2 ? path[path.length - 2] : path.length === 1 ? player.start : null
  let [dx, dy] = [0, player.team === 'offense' ? 1 : -1]
  if (before) {
    const far = Math.hypot(end.x - before.x, end.y - before.y)
    if (far > 0) [dx, dy] = [(end.x - before.x) / far, (end.y - before.y) / far]
  }
  return { x: end.x + dx * HANDLE_GAP, y: end.y + dy * HANDLE_GAP }
}
