import type { Action, BallEvent, Play, Player, Role, Team, Vec } from '../engine'
import { settle } from './check'

/** The index of player `id`. Throws `RangeError` if he is not in the play: a caller bug, not a user's edit. */
export function indexOf(play: Play, id: string): number {
  const index = play.players.findIndex(p => p.id === id)
  if (index < 0) throw new RangeError(`There is no player "${id}" in this play.`)
  return index
}

/** `play` with player `id` replaced by `change(player)`. */
export function withPlayer(play: Play, id: string, change: (player: Player) => Player): Play {
  const index = indexOf(play, id)
  const players = play.players.map((p, i) => (i === index ? change(p) : p))
  return settle(play, { ...play, players })
}

/** A player id not used in `play`, made from `label`: "X", then "X-2", "X-3" and so on. */
export function freshId(play: Play, label: string): string {
  const used = new Set(play.players.map(p => p.id))
  const base = label.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 12) || 'P'
  if (!used.has(base) && base !== 'ball') return base
  for (let n = 2; ; n++) if (!used.has(`${base}-${n}`)) return `${base}-${n}`
}

/** Renames the play. */
export function renamePlay(play: Play, name: string): Play {
  return settle(play, { ...play, name })
}

export interface NewPlayer {
  team: Team
  label: string
  role: Role
  start: Vec & { facing?: number }
}

/**
 * Adds a player at the end of the list, with his job not decided yet (`actions: null`). Returns the play and his
 * new id, which is made from his label and is unique in the play.
 */
export function addPlayer(play: Play, player: NewPlayer): { play: Play; id: string } {
  const id = freshId(play, player.label)
  const added: Player = { id, team: player.team, label: player.label, role: player.role, start: { ...player.start }, actions: null }
  return { play: settle(play, { ...play, players: [...play.players, added] }), id }
}

/**
 * `player` lined up at `to`, keeping the way he faces. His run paths move with him by the same amount, so the
 * routes he was drawn keep their shape and their place relative to him, and a named route's depth moves with its
 * break. His raw strokes stay as drawn, the record of the drawing. Guard areas stay put, since they are places on
 * the field, and follow offsets are already relative to the target. Nothing is clamped.
 */
function placed(player: Player, to: Vec): Player {
  const dx = to.x - player.start.x, dy = to.y - player.start.y
  if (dx === 0 && dy === 0) return player
  const actions = player.actions?.map(a => {
    if (a.do !== 'run') return a
    const run = { ...a, path: a.path.map(q => ({ x: q.x + dx, y: q.y + dy })) }
    // A route's depth is the height of its break, which moved with the path.
    return a.route?.depth === undefined ? run : { ...run, route: { ...a.route, depth: a.route.depth + dy } }
  }) ?? null
  return { ...player, start: { ...player.start, x: to.x, y: to.y }, actions }
}

/**
 * Moves where player `id` lines up, and his routes with him (see `placed`). If a moved route would leave the field,
 * the move is refused: `EditError` names him.
 */
export function movePlayer(play: Play, id: string, to: Vec): Play {
  return withPlayer(play, id, p => placed(p, to))
}

/** Changes the label drawn for player `id`. Labels may repeat; the id does not change. */
export function relabelPlayer(play: Play, id: string, label: string): Play {
  return withPlayer(play, id, p => ({ ...p, label }))
}

/** Changes player `id`'s role, which sets his body. It must be a role on his team. */
export function setRole(play: Play, id: string, role: Role): Play {
  return withPlayer(play, id, p => ({ ...p, role }))
}

/** Sets or, with `undefined`, clears one of player `id`'s sentences. */
function setSentence(play: Play, id: string, key: 'job' | 'why', text: string | undefined): Play {
  return withPlayer(play, id, p => {
    const { [key]: _old, ...rest } = p
    return text === undefined ? rest : { ...rest, [key]: text }
  })
}

/** Sets player `id`'s job, one short sentence, or clears it with `undefined`. */
export const setJob = (play: Play, id: string, job: string | undefined) => setSentence(play, id, 'job', job)

/** Sets why player `id` has his job, one short sentence, or clears it with `undefined`. */
export const setWhy = (play: Play, id: string, why: string | undefined) => setSentence(play, id, 'why', why)

/** Something removed along with a player, because it depended on him. */
export type Removal =
  | { kind: 'action'; player: string; index: number; action: Action; message: string }
  | { kind: 'event'; index: number; event: BallEvent; message: string }

const EVENT_NAMES: Record<BallEvent['type'], string> = { snap: 'snap', handoff: 'handoff', throw: 'throw' }

/**
 * Removes player `id`, and in the same step everything that depended on him, and says what that was:
 *
 * - every other player's `follow` or `block` aimed at him;
 * - the first ball event to him and every event after it, because who holds the ball from then on depended on him.
 *
 * Each removal has a message for the UI, such as "Removing H also removed the throw to H." Removing the only player
 * throws, since a play needs at least one.
 */
export function removePlayer(play: Play, id: string): { play: Play; removed: Removal[] } {
  const index = indexOf(play, id)
  const gone = play.players[index]
  const label = (target: string) => play.players.find(p => p.id === target)?.label ?? target
  const removed: Removal[] = []

  const players = play.players.filter((_, i) => i !== index).map(p => {
    if (!p.actions?.some(a => (a.do === 'follow' || a.do === 'block') && a.target === id)) return p
    const actions = p.actions.filter((a, i) => {
      if ((a.do !== 'follow' && a.do !== 'block') || a.target !== id) return true
      const doing = a.do === 'follow' ? 'following' : 'blocking'
      removed.push({ kind: 'action', player: p.id, index: i, action: a, message: `Removing ${gone.label} also removed ${p.label} ${doing} ${gone.label}.` })
      return false
    })
    return { ...p, actions }
  })

  let next: Play = { ...play, players }
  if (play.ball) {
    const first = play.ball.events.findIndex(e => e.to === id)
    if (first >= 0) {
      play.ball.events.slice(first).forEach((event, i) => removed.push({
        kind: 'event', index: first + i, event,
        message: `Removing ${gone.label} also removed the ${EVENT_NAMES[event.type]} to ${label(event.to)}.`,
      }))
      next = { ...next, ball: { events: play.ball.events.slice(0, first) } }
    }
  }
  return { play: settle(play, next), removed }
}

/** One place in a formation: who stands there, by label and role, and where. */
export interface Spot {
  label: string
  role: Role
  x: number
  y: number
}

/** Where one team lines up. `src/plays/formations.ts` holds the built-in ones. */
export interface Formation {
  team: Team
  spots: readonly Spot[]
}

/**
 * Lines one team up in `formation`. Each spot is filled, in order, by a player on that team with the same label,
 * or else the same role, who has not been placed yet; among those, one already standing on the spot comes first. He moves there with his routes, exactly as `movePlayer` moves
 * him; his label, role and everything else stay. If any moved route would leave the field, the whole formation is
 * refused, with `EditError` naming every player affected: nothing is clamped or applied in part.
 * Spots nobody fills get a new player whose job is not decided yet. Players the formation has no spot for stay
 * where they are. Says who moved, who was added and who was left in place.
 */
export function applyFormation(play: Play, formation: Formation): { play: Play; moved: string[]; added: string[]; unplaced: string[] } {
  const team = play.players.filter(p => p.team === formation.team)
  const filled = new Map<number, Player>()
  const taken = new Set<string>()
  // Label before role. Within each, a player already standing on the spot keeps it, so applying the same formation
  // again changes nothing, even with repeated labels such as two "CB"s.
  const on = (p: Player, s: Spot) => p.start.x === s.x && p.start.y === s.y
  const matches = [
    (p: Player, s: Spot) => p.label === s.label && on(p, s),
    (p: Player, s: Spot) => p.label === s.label,
    (p: Player, s: Spot) => p.role === s.role && on(p, s),
    (p: Player, s: Spot) => p.role === s.role,
  ]
  for (const match of matches) {
    formation.spots.forEach((spot, i) => {
      if (filled.has(i)) return
      const player = team.find(p => !taken.has(p.id) && match(p, spot))
      if (!player) return
      filled.set(i, player)
      taken.add(player.id)
    })
  }

  const starts = new Map<string, Vec>()
  filled.forEach((player, i) => starts.set(player.id, { x: formation.spots[i].x, y: formation.spots[i].y }))
  let next: Play = {
    ...play,
    players: play.players.map(p => {
      const to = starts.get(p.id)
      return to ? placed(p, to) : p
    }),
  }
  const added: string[] = []
  formation.spots.forEach((spot, i) => {
    if (filled.has(i)) return
    const id = freshId(next, spot.label)
    added.push(id)
    next = { ...next, players: [...next.players, { id, team: formation.team, label: spot.label, role: spot.role, start: { x: spot.x, y: spot.y }, actions: null }] }
  })
  const moved = team.filter(p => starts.has(p.id) && (starts.get(p.id)!.x !== p.start.x || starts.get(p.id)!.y !== p.start.y)).map(p => p.id)
  const unplaced = team.filter(p => !taken.has(p.id)).map(p => p.id)
  return { play: settle(play, next), moved, added, unplaced }
}
