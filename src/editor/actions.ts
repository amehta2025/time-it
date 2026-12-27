import {
  eventsOf, parsePlay, readStroke, stateAt,
  type Action, type Attach, type BallEvent, type Play, type Player, type Problem, type Route, type Run, type Stroke, type Vec,
} from '../engine'
import { same, settle } from './check'
import { withPlayer } from './players'

/** Player `id`'s actions as a list to edit. `null`, not decided yet, edits as an empty list. */
function listOf(player: Player): Action[] {
  return player.actions ?? []
}

function checkIndex(player: Player, index: number, length = listOf(player).length) {
  if (!Number.isInteger(index) || index < 0 || index >= length) {
    throw new RangeError(`${player.label} has no step ${index + 1}.`)
  }
}

/** Replaces all of player `id`'s actions. `null` means his job is not decided yet; `[]` means he stays put on purpose. */
export function setActions(play: Play, id: string, actions: Action[] | null): Play {
  return withPlayer(play, id, p => ({ ...p, actions }))
}

/** Adds `action` to player `id` at `index`, or at the end. */
export function addAction(play: Play, id: string, action: Action, index?: number): Play {
  return withPlayer(play, id, p => {
    const list = listOf(p)
    const at = index ?? list.length
    checkIndex(p, at, list.length + 1)
    return { ...p, actions: [...list.slice(0, at), action, ...list.slice(at)] }
  })
}

/** Replaces player `id`'s action at `index` with `action`. */
export function changeAction(play: Play, id: string, index: number, action: Action): Play {
  return withPlayer(play, id, p => {
    checkIndex(p, index)
    return { ...p, actions: listOf(p).map((a, i) => (i === index ? action : a)) }
  })
}

/** Moves player `id`'s action at `from` so that it is at `to`, keeping the others in order. */
export function moveAction(play: Play, id: string, from: number, to: number): Play {
  return withPlayer(play, id, p => {
    checkIndex(p, from)
    checkIndex(p, to)
    const list = [...listOf(p)]
    const [moved] = list.splice(from, 1)
    list.splice(to, 0, moved)
    return { ...p, actions: list }
  })
}

/** Removes player `id`'s action at `index`. Removing his last one leaves `[]`: he stays put. */
export function removeAction(play: Play, id: string, index: number): Play {
  return withPlayer(play, id, p => {
    checkIndex(p, index)
    return { ...p, actions: listOf(p).filter((_, i) => i !== index) }
  })
}

/** The run at `index` of player `id`, or a `RangeError`. */
function runAt(player: Player, index: number): Run {
  checkIndex(player, index)
  const action = listOf(player)[index]
  if (action.do !== 'run') throw new RangeError(`${player.label}: step ${index + 1} is not a run.`)
  return action
}

/**
 * Replaces the path of player `id`'s run at `index`, for example after dragging one of its points. The raw
 * `stroke` is kept exactly as drawn: the path is an edit of it, and the drawing stays the record of what was drawn.
 */
export function setPath(play: Play, id: string, index: number, path: Vec[]): Play {
  return withPlayer(play, id, p => {
    const run = runAt(p, index)
    return { ...p, actions: listOf(p).map((a, i) => (i === index ? { ...run, path: path.map(({ x, y }) => ({ x, y })) } : a)) }
  })
}

/**
 * Sets the ball's events, in time order. `null` removes the ball, so it rests at the spot all play.
 * Throws `EditError` if the events break the play's structure, such as a throw before the snap.
 */
export function setBallEvents(play: Play, events: BallEvent[] | null): Play {
  if (events === null) {
    if (!play.ball) return play
    const { ball: _ball, ...rest } = play
    return settle(play, rest)
  }
  return settle(play, { ...play, ball: { events } })
}

/**
 * Where player `id` is when the run at `index` of `draft` begins. `null` if the engine cannot say, for example
 * because `draft` is not a valid play.
 *
 * - If the run carries straight on from an earlier run, with no gap between them, it is the last point of that run
 *   as drawn. The user drew on from the end of the line they drew; how the engine rounds the corner is its own detail.
 * - Otherwise it is where the engine has him when the run begins, so an earlier follow, block, guard or wait counts.
 *
 * Exported for its tests only; the editor's own index does not export it.
 */
export function origin(draft: Play, id: string, index: number): Vec | null {
  if (!parsePlay(draft).ok) return null
  const steps = eventsOf(draft).actions[id]
  const begin = steps?.[index]?.begin
  if (begin === undefined || !Number.isFinite(begin)) return null
  const before = draft.players.find(p => p.id === id)?.actions?.[index - 1]
  if (before?.do === 'run' && steps[index - 1]?.end === begin) return before.path[before.path.length - 1]
  const here = stateAt(draft, begin)[id]
  return here ? { x: here.x, y: here.y } : null
}

/**
 * `play` with a run of `path` for `player`: in place of his run at `index`, keeping its other fields but not its
 * route name, or after his last action.
 */
function withRun(play: Play, player: Player, index: number | undefined, path: Vec[], stroke?: Stroke): Play {
  const list = listOf(player)
  const existing = index === undefined ? undefined : runAt(player, index)
  const { route: _route, ...kept } = existing ?? { do: 'run' as const }
  const run: Run = stroke ? { ...kept, path, stroke } : { ...kept, path }
  const actions = index === undefined ? [...list, run] : list.map((a, i) => (i === index ? run : a))
  return { ...play, players: play.players.map(p => (p === player ? { ...p, actions } : p)) }
}

/**
 * Where player `id` will be when a run drawn for him begins: in place of his run at `index`, or after his last
 * action. The same place `drawRun` starts the run from, so a drawing can be shown from there while it is drawn.
 * `null` when the engine cannot say, for example after an open-ended action, where no run can go.
 */
export function runOrigin(play: Play, id: string, index?: number): Vec | null {
  const player = play.players.find(p => p.id === id)
  if (!player) throw new RangeError(`There is no player "${id}" in this play.`)
  // When the run begins does not depend on its path, so a stand-in path finds where he is then.
  const draft = withRun(play, player, index, [{ x: player.start.x, y: player.start.y }])
  return origin(draft, id, index ?? listOf(player).length)
}

/** What `drawRun` gives back: the edited play and the route it looks like, or the problems that stop the edit. */
export type Drawn = { ok: true; play: Play; route: Route | null; shift: Vec; reached: boolean } | { ok: false; problems: Problem[] }

/**
 * Turns a stroke drawn for player `id` into a run, through `readStroke`. With `index`, the stroke replaces the path
 * and stroke of his run there, keeping its start time, speed and backpedal but not its route name, which described
 * the old shape. Otherwise the run is added after his last action.
 *
 * - The stroke starts from him if it begins near where he will be when the run begins, as the engine plays it, after
 *   any earlier follow, block, guard or wait. If that cannot be worked out, the drawn start is kept.
 * - A pen handle can shift the line within reach with 'always'. Use 'never' to retain the drawn starting point.
 * - A tap returns `null`: there is nothing to draw.
 * - Drawing exactly the run that is already there returns `play` itself.
 * - `route` is only a guess. It is returned for the UI to offer and is never stored here.
 * - The path is what `readStroke` gave, never clamped or trimmed. If the play would not pass `parsePlay` (a line
 *   off the field, more than 200 points, a run after an open-ended action), nothing changes: the edit is refused
 *   and the problems come back, naming the player.
 */
export function drawRun(
  play: Play, id: string, stroke: Stroke, index?: number,
  options: { attach?: Attach; reach?: number } = {},
): Drawn | null {
  const player = play.players.find(p => p.id === id)
  if (!player) throw new RangeError(`There is no player "${id}" in this play.`)
  const from = runOrigin(play, id, index)
  const [x, y] = stroke.points[0] ?? []
  const read = readStroke(stroke, {
    at: from ?? { x, y }, team: player.team, attach: from ? options.attach : 'never', reach: options.reach,
  })
  if (!read) return null
  const { path, ...details } = read
  const next = withRun(play, player, index, path, stroke)
  // Drawing the same run again changes nothing, and must not add a step to undo.
  if (same(play, next)) return { ok: true, play, ...details }
  const parsed = parsePlay(next)
  if (!parsed.ok) return { ok: false, problems: parsed.problems }
  return { ok: true, play: next, ...details }
}
