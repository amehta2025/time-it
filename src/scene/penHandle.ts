import { type Camera, Vector3 } from 'three'
import type { Player, Vec } from '../engine'
import { useStore } from '../store'
import type { Point } from './pen'

/** The ink of a stroke being drawn: its samples, moved by `shift`. The samples themselves are stored unmoved. */
export function wetPoints(points: readonly [number, number, number][], shift: Vec): Point[] {
  return points.map(([x, y]): Point => [x + shift.x, y + shift.y])
}

/** The least distance, in yards, from where his run begins to the pen handle. */
export const HANDLE_GAP = 2.5
/** The least distance on screen, in pixels, from his mark to the pen handle: a whole touch target apart (spec §10). */
export const HANDLE_PIXELS = 44
/** How far a player's mark reaches, in yards: a touch inside it always takes the player, never the pen. */
export const MARK_REACH = 1.2

/** How many screen pixels a yard of the page takes near `at`, for a canvas `width` × `height` pixels. */
export function pixelsPerYard(camera: Camera, width: number, height: number, at: Vec): number {
  const a = new Vector3(at.x, 0, -at.y).project(camera)
  const b = new Vector3(at.x + 1, 0, -at.y).project(camera)
  return Math.hypot(((b.x - a.x) / 2) * width, ((b.y - a.y) / 2) * height) || 1
}

/**
 * Where the chosen player's pen handle is on the page now, or `null` when there is none: nobody chosen, a pen
 * already drawing, or a player whose last action has no end (an open-ended follow, block or guard), after which no
 * run can go, so the handle is not offered (spec §8).
 */
export function handleNow(camera: Camera, width: number, height: number): { player: Player; at: Vec } | null {
  const { mode, chosen, play, pen, originOf } = useStore.getState()
  const player = mode === 'draw' && chosen && !pen ? play.players.find((p) => p.id === chosen) : undefined
  if (!player) return null
  const origin = originOf(player.id)
  if (!origin) return null
  return { player, at: penHandle(player, origin, handleGap(pixelsPerYard(camera, width, height, origin))) }
}

/** Finger slack, in pixels: how far from the pen handle a touch may land and still start from his line. */
export const PEN_SLACK = 12

/**
 * How far from where his run begins, in yards, a stroke begun on the pen may start and still be drawn on from there:
 * the handle's gap plus `PEN_SLACK`, at `perYard` pixels a yard. Passed to the engine as `attach: 'always'`'s reach.
 */
export function penReach(perYard: number): number {
  return handleGap(perYard) + PEN_SLACK / perYard
}

/** How far past the start of his run the handle sits, in yards, when the page shows `perYard` pixels a yard. */
export function handleGap(perYard: number): number {
  return Math.max(HANDLE_GAP, HANDLE_PIXELS / perYard)
}

/**
 * Where the pen handle sits for `player`: `gap` yards on from `origin`, where his next run will begin (the store's
 * `originOf`), the way his line was going. With no line yet, in front of him: upfield for the offense, toward the
 * offense for the defense. The scene does not work out where he is; `origin` comes from the editor.
 */
export function penHandle(player: Player, origin: Vec, gap: number): Vec {
  const path = (player.actions ?? []).flatMap((a) => (a.do === 'run' ? a.path : []))
  const end = path.at(-1)
  const before = path.length >= 2 ? path[path.length - 2] : path.length === 1 ? player.start : null
  let [dx, dy] = [0, player.team === 'offense' ? 1 : -1]
  if (end && before) {
    const far = Math.hypot(end.x - before.x, end.y - before.y)
    if (far > 0) [dx, dy] = [(end.x - before.x) / far, (end.y - before.y) / far]
  }
  return { x: origin.x + dx * gap, y: origin.y + dy * gap }
}
