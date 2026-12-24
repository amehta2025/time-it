import { PLAYER_IDS, type Play, type PlayerId } from '../schema/play'
import { BODIES, DEFENDER_IDS, DEFENSE, OFFENSE, type AnyPlayerId, type DefenderId } from './alignment'
import { wants, type Seen } from './coverage'
import { angleTo, at, distance, lerp, turn, type Sample, type Vec } from './path'
import { trackFor, type Track } from './routes'
import { fight, FOUR_MAN_RUSH, REACH } from './trenches'

export interface PlayerState extends Vec {
  /** Body direction in radians. 0 is downfield, positive turns toward +x. */
  facing: number
  /** Head direction, same convention. */
  looking: number
  /** Yards per second. */
  speed: number
  /** How hard he is blocking or being blocked, from 0 to 1. */
  push: number
}
export type Everyone = Record<AnyPlayerId, PlayerState>

export interface Events {
  snap: number
  /** The target's main cut. */
  cut: number
  throw: number
  catch: number
  end: number
  /** Who the quarterback throws to. */
  target: PlayerId
}
export interface BallState extends Vec { height: number; heldBy: AnyPlayerId | null }

type Rush = Partial<Record<DefenderId, Sample[]>>
interface Simulation { frames: Everyone[]; events: Events; tracks: Record<PlayerId, Track> }

const DT = 1 / 60
/** Seconds before a defender reacts to what he sees. */
const REACTION = 0.2
/** A receiver this far from every defender counts as open. */
const OPEN = 3.5
/** How fast bodies and heads can turn, in radians per second. */
const BODY_TURN = 8
const HEAD_TURN = 11
/** A head can turn about 80 degrees past the shoulders. */
const NECK = 1.4
/** A receiver starts looking for the ball this long before his cut. */
const LOOK_EARLY = 0.3
const GRAVITY = 10.7
const HAND_HEIGHT = 1.9

/** Seconds a pass spends in the air. Fitted to 50 throws from a real NFL game. */
export const airTime = (yards: number) => 0.1 + 0.046 * yards

const toward = (from: number, to: number, most: number) => from + Math.max(-most, Math.min(most, turn(from, to)))
const isDefender = (id: AnyPlayerId): id is DefenderId => (DEFENDER_IDS as readonly string[]).includes(id)

/** Everyone whose path doesn't depend on the coverage: the offense and the four rushers. */
function tracksFor(play: Play) {
  const tracks = Object.fromEntries(PLAYER_IDS.map((id) => [id, trackFor(play, id)])) as Record<PlayerId, Track>
  const spots = { ...OFFENSE[play.formation], ...DEFENSE[play.defense] }
  const rush: Rush = {}
  for (const [id, samples] of Object.entries(fight(FOUR_MAN_RUSH, spots, (t) => at(tracks.QB.samples, t))) as [AnyPlayerId, Sample[]][]) {
    if (isDefender(id)) rush[id] = samples
    else if (play.assignments[id].steps[0].do === 'pass-block') tracks[id].samples = samples
  }
  return { tracks, rush }
}

/** Who a lineman or rusher is fighting. */
function opponent(id: AnyPlayerId): AnyPlayerId | undefined {
  const battle = FOUR_MAN_RUSH.find((b) => b.rusher === id || (b.blockers as AnyPlayerId[]).includes(id))
  return battle && (battle.rusher === id ? battle.blockers[0] : battle.rusher)
}

/** When each receiver would catch it: 7 yards past his cut, or 20 yards into a route with no cut. */
function catchTime({ samples, line, cut, start }: Track): number {
  if (!line.length) return Infinity
  const after = cut ?? start
  let travelled = 0
  for (let i = 1; i < samples.length; i++) {
    if (samples[i].t <= after) continue
    travelled += distance(samples[i - 1], samples[i])
    if (travelled >= (cut === undefined ? 20 : 7)) return samples[i].t
  }
  return samples[samples.length - 1].t
}

/** Moves the defenders one small step at a time, because they react to what the offense does. */
function defend(play: Play, tracks: Record<PlayerId, Track>, rush: Rush, until: number, events?: Events) {
  const spots = DEFENSE[play.defense]
  const now = Object.fromEntries(DEFENDER_IDS.map((id) => [id, { ...spots[id], vx: 0, vy: 0 }])) as Record<DefenderId, Vec & { vx: number; vy: number }>
  const frames: Record<DefenderId, Vec & { vx: number; vy: number }>[] = []
  const landing = events && at(tracks[events.target].samples, events.catch)

  for (let f = 0; f * DT <= until + DT; f++) {
    const t = f * DT
    frames.push(structuredClone(now))
    const seen = Object.fromEntries(
      PLAYER_IDS.map((id) => {
        const s = at(tracks[id].samples, t - REACTION)
        return [id, { x: s.x, y: s.y, vx: Math.sin(s.dir) * s.speed, vy: Math.cos(s.dir) * s.speed }]
      }),
    ) as Seen
    for (const id of DEFENDER_IDS) {
      const me = now[id]
      const path = rush[id]
      if (path) {
        const s = at(path, t + DT)
        Object.assign(me, { x: s.x, y: s.y, vx: Math.sin(s.dir) * s.speed, vy: Math.cos(s.dir) * s.speed })
        continue
      }
      const body = BODIES[id]
      let goal = wants(id, me, seen)
      if (events && landing && t > events.throw + 0.35 && distance(me, landing) < 16) {
        goal = t < events.catch ? landing : at(tracks[events.target].samples, t)
      }
      if (t < REACTION) goal = me
      // Aim for the goal at a speed he can still stop from, and change velocity only as fast as his legs allow.
      const d = distance(me, goal)
      const pace = Math.min(body.top, Math.sqrt(2 * body.brake * 0.6 * d))
      const [wx, wy] = d < 0.05 ? [0, 0] : [((goal.x - me.x) / d) * pace, ((goal.y - me.y) / d) * pace]
      const change = Math.hypot(wx - me.vx, wy - me.vy)
      const most = body.accel * 1.4 * DT
      const k = change > most ? most / change : 1
      me.vx += (wx - me.vx) * k
      me.vy += (wy - me.vy) * k
      me.x += me.vx * DT
      me.y += me.vy * DT
    }
  }
  return frames
}

function plan(play: Play, tracks: Record<PlayerId, Track>, rush: Rush): Events {
  const read = play.assignments.QB.steps.find((s) => s.do === 'read')
  if (!read || read.do !== 'read') throw new Error(`${play.name}: the quarterback has nobody to throw to`)
  const times = read.order.map((id) => ({ id, t: catchTime(tracks[id]) }))
  const defenders = defend(play, tracks, rush, Math.max(...times.map((x) => x.t)))
  const room = ({ id, t }: { id: PlayerId; t: number }) => {
    const spot = at(tracks[id].samples, t)
    const straight = tracks[id].cut === undefined
    return Math.min(
      ...DEFENDER_IDS.map((d) => {
        const man = defenders[Math.round(t / DT)][d]
        // A deep pass hangs long enough for a defender above the receiver to close half the gap.
        return distance(spot, man) * (straight && man.y > spot.y ? 0.5 : 1)
      }),
    )
  }
  // He goes through his reads in order and throws to the first open man, or the most open one.
  const pick = times.find((x) => room(x) >= OPEN) ?? times.reduce((a, b) => (room(a) > room(b) ? a : b))
  const landing = at(tracks[pick.id].samples, pick.t)
  const release = pick.t - airTime(distance(at(tracks.QB.samples, pick.t), landing))
  return { snap: 0, cut: tracks[pick.id].cut ?? tracks[pick.id].start, throw: release, catch: pick.t, end: pick.t + 1.3, target: pick.id }
}

function simulate(play: Play): Simulation {
  const { tracks, rush } = tracksFor(play)
  const events = plan(play, tracks, rush)
  const defenders = defend(play, tracks, rush, events.end, events)
  const read = play.assignments.QB.steps.find((s) => s.do === 'read')
  const order = read?.do === 'read' ? read.order : []
  const frames: Everyone[] = []

  for (let f = 0; f * DT <= events.end + DT; f++) {
    const t = f * DT
    const spot = (id: AnyPlayerId): Vec => (isDefender(id) ? defenders[f][id] : at(tracks[id].samples, t))
    const ball = ballFrom(events, tracks, t, spot)
    const frame = {} as Everyone
    for (const id of [...PLAYER_IDS, ...DEFENDER_IDS]) {
      const before = frames[f - 1]?.[id]
      const here = spot(id)
      const v = isDefender(id) ? defenders[f][id] : null
      const moving = v ? { speed: Math.hypot(v.vx, v.vy), dir: Math.atan2(v.vx, v.vy) } : at(tracks[id as PlayerId].samples, t)
      const { body, head } = aim(id, t, here, moving, { events, ball, spot, track: isDefender(id) ? undefined : tracks[id], order })
      const facing = before ? toward(before.facing, body, BODY_TURN * DT) : body
      const wanted = facing + Math.max(-NECK, Math.min(NECK, turn(facing, head)))
      const looking = before ? toward(before.looking, wanted, HEAD_TURN * DT) : wanted
      const foe = opponent(id)
      const fighting = foe && (isDefender(id) || !tracks[id].line.length)
      // Full strength at arm's length, nothing once they are a yard further apart.
      const push = fighting ? Math.max(0, Math.min(1, (REACH + 1 - distance(here, spot(foe))) / 0.8)) : 0
      frame[id] = { x: here.x, y: here.y, facing, looking, speed: moving.speed, push }
    }
    frames.push(frame)
  }
  return { frames, events, tracks }
}

interface Scene { events: Events; ball: BallState; spot: (id: AnyPlayerId) => Vec; track?: Track; order: PlayerId[] }

/** Which way a player's body and head want to point. */
function aim(id: AnyPlayerId, t: number, here: Vec, moving: { speed: number; dir: number }, scene: Scene): { body: number; head: number } {
  const { events, ball, spot, track, order } = scene
  if (isDefender(id)) {
    const foe = opponent(id)
    // A rusher squares up to his blocker but keeps his eyes on the quarterback.
    if (foe) return { body: angleTo(here, spot(foe)), head: angleTo(here, spot('QB')) }
    const watching = angleTo(here, ball)
    // Backpedal while drifting back slowly. Turn and run when he has to go.
    const backing = Math.cos(moving.dir) > 0.2 && moving.speed < 5.5
    return { body: moving.speed < 1 || backing ? watching : moving.dir, head: watching }
  }
  if (id === 'QB') {
    if (t >= events.throw) return { body: angleTo(here, spot(events.target)), head: angleTo(here, ball) }
    // Look at each receiver in turn, reaching the target just before the throw.
    const last = order.indexOf(events.target)
    const slice = Math.max(0.01, events.throw - 0.35) / Math.max(1, last)
    const now = order[Math.min(last, Math.floor(t / slice))] ?? events.target
    const at = angleTo(here, spot(now))
    return { body: at * 0.6, head: at }
  }
  if (!track?.line.length) {
    const foe = opponent(id)
    const look = foe ? angleTo(here, spot(foe)) : 0
    return { body: look, head: look }
  }
  const body = t < track.start || moving.speed < 0.4 ? 0 : moving.dir
  const wantsBall = track.cut === undefined ? t > events.throw : t > track.cut - LOOK_EARLY
  const caught = id === events.target && t >= events.catch
  return { body, head: wantsBall && !caught ? angleTo(here, ball) : body }
}

const SNAP_TIME = 0.3

function ballFrom(events: Events, tracks: Record<PlayerId, Track>, t: number, spot: (id: AnyPlayerId) => Vec): BallState {
  if (t <= 0) return { x: 0, y: 0, height: 0.15, heldBy: 'C' }
  if (t < SNAP_TIME) {
    const u = t / SNAP_TIME
    return { ...lerp({ x: 0, y: 0 }, spot('QB'), u), height: 0.4 + u, heldBy: null }
  }
  if (t < events.throw) return { ...spot('QB'), height: 1.4, heldBy: 'QB' }
  if (t >= events.catch) return { ...spot(events.target), height: 1.4, heldBy: events.target }
  const from = at(tracks.QB.samples, events.throw)
  const to = at(tracks[events.target].samples, events.catch)
  const air = events.catch - events.throw
  const since = t - events.throw
  // Thrown and caught at the same height, so gravity alone gives the arc.
  return { ...lerp(from, to, since / air), height: HAND_HEIGHT + (GRAVITY / 2) * since * (air - since), heldBy: null }
}

const cache = new WeakMap<Play, Simulation>()
function simulationOf(play: Play): Simulation {
  let s = cache.get(play)
  if (!s) cache.set(play, (s = simulate(play)))
  return s
}

/** Where everyone is, and where they face and look, t seconds after the snap. */
export function stateAt(play: Play, t: number): Everyone {
  const { frames, events } = simulationOf(play)
  const f = Math.max(0, Math.min(events.end, t)) / DT
  const [a, b] = [frames[Math.floor(f)], frames[Math.min(frames.length - 1, Math.floor(f) + 1)]]
  const u = f - Math.floor(f)
  const out = {} as Everyone
  for (const id of [...PLAYER_IDS, ...DEFENDER_IDS]) {
    const [p, q] = [a[id], b[id]]
    out[id] = {
      ...lerp(p, q, u),
      facing: p.facing + turn(p.facing, q.facing) * u,
      looking: p.looking + turn(p.looking, q.looking) * u,
      speed: p.speed + (q.speed - p.speed) * u,
      push: p.push + (q.push - p.push) * u,
    }
  }
  return out
}

/** The ball's spot and height, and who is holding it. */
export function ballAt(play: Play, t: number): BallState {
  const { events, tracks } = simulationOf(play)
  const everyone = stateAt(play, t)
  return ballFrom(events, tracks, t, (id) => everyone[id])
}

/** The moments that matter: snap, cut, throw, catch and end. */
export const eventsOf = (play: Play): Events => simulationOf(play).events
/** The line a player runs, for drawing. Empty if he doesn't run a route. */
export const pathOf = (play: Play, id: PlayerId): Vec[] => simulationOf(play).tracks[id].line

/**
 * The moment a player's job starts to matter: his cut, the throw for the quarterback,
 * or when a back leaves his block. Everyone else gets the middle of the build-up.
 */
export function momentOf(play: Play, id: PlayerId): number {
  const { events, tracks } = simulationOf(play)
  if (id === 'QB') return events.throw
  return tracks[id].cut ?? (tracks[id].start || events.throw * 0.6)
}
