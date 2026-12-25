import { MAX_TIME, type BallEvent, type Play, type Player, type Vec } from '../schema/format'
import type { Problem } from '../schema/parsePlay'
import { distance, lerp } from './geometry'

export const HANDOFF_BLEND = 0.15
export const HANDOFF_REACH = 1.5
export const HAND_HEIGHT = 1.9
const GRAVITY = 10.7
const THROW_LOOK = 1
const ORIGIN = { x: 0, y: 0 }

export interface BallState extends Vec {
  height: number
  holder: string | null
}

export interface BallRow {
  type: BallEvent['type']
  from: string | null
  to: string
  at: number
  arrives: number
  valid: boolean
}

export interface Suggestion {
  kind: string
  player?: string
  message: string
  next: Play
}

type Boundaries = (id: string) => number[]
type Position = (id: string, time: number) => Vec
interface Transfer {
  row: BallRow
  release: Vec
  offset: Vec
  catchPoint: Vec
}

export interface BallPlan {
  rows: BallRow[]
  last: number
  moments: Map<string, number>
  at: (t: number) => BallState
  gaze: (id: string, t: number, frame: number) => Vec | undefined
  suggestions: () => Suggestion[]
}

// Both flight laws change by at most 0.046 * 8.8 seconds per second of
// receiver movement. Iterating the arrival estimate converges to the unique
// interception time, even across a cut or a stop. A stationary target is exact.
function arrival(at: number, release: Vec, to: string, snap: boolean, position: Position) {
  let time = at
  for (let i = 0; i < 48; i++) {
    const d = distance(release, position(to, Math.min(time, MAX_TIME)))
    const next = at + (snap ? 0.05 + 0.04 * d : 0.1 + 0.046 * d)
    if (next === time) break
    time = next
  }
  return time
}

function lastRelease(transfers: Transfer[], t: number) {
  let lo = -1, hi = transfers.length
  while (hi - lo > 1) {
    const mid = (hi + lo) >> 1
    if (transfers[mid].row.at <= t) lo = mid
    else hi = mid
  }
  return lo
}

function state(transfer: Transfer | undefined, t: number, position: Position): BallState {
  if (!transfer) return { ...ORIGIN, height: 0, holder: null }
  const { row, release, catchPoint } = transfer
  // Possession changes at release. During the visual exchange both hands
  // keep moving, and any offset from an interrupted exchange fades to zero.
  if (row.type === 'handoff' && row.from && t < row.at + HANDOFF_BLEND) {
    const passer = position(row.from, t)
    const from = { x: passer.x + transfer.offset.x, y: passer.y + transfer.offset.y }
    const point = lerp(from, position(row.to, t), (t - row.at) / HANDOFF_BLEND)
    return { ...point, height: HAND_HEIGHT, holder: row.to }
  }
  if (t >= row.arrives) {
    const { x, y } = position(row.to, t)
    return { x, y, height: HAND_HEIGHT, holder: row.to }
  }
  const u = (t - row.at) / (row.arrives - row.at)
  // A snap rises from the ground. A throw starts and ends at hand height.
  const baseline = row.type === 'snap' ? u * HAND_HEIGHT : HAND_HEIGHT
  const height = baseline + GRAVITY / 2 * (t - row.at) * (row.arrives - t)
  return { ...lerp(release, catchPoint, u), height, holder: null }
}

interface Handoff {
  index: number
  from: Player
  to: Player
  ready: number
}

// Between any two movement knots each runner has constant acceleration.
// The relative path is quadratic, so its maximum deviation from the chord
// is attained at the midpoint. Search left first and discard intervals
// whose entire curve lies out of reach, even for a sub-frame crossing.
function firstMeeting(begin: number, end: number, relative: (time: number) => Vec): number | undefined {
  function search(a: number, b: number, left: Vec, right: Vec): number | undefined {
    if (distance(left, ORIGIN) <= HANDOFF_REACH) return a
    const mid = (a + b) / 2
    if (mid === a || mid === b || b - a < 1e-10) {
      return distance(right, ORIGIN) <= HANDOFF_REACH ? b : undefined
    }
    const center = relative(mid)
    const dx = right.x - left.x, dy = right.y - left.y
    const square = dx * dx + dy * dy
    const u = square ? Math.max(0, Math.min(1, -(left.x * dx + left.y * dy) / square)) : 0
    const deviation = distance(center, lerp(left, right, 0.5))
    if (distance(ORIGIN, lerp(left, right, u)) > HANDOFF_REACH + deviation) return
    return search(a, mid, left, center) ?? search(mid, b, center, right)
  }
  return search(begin, end, relative(begin), relative(end))
}

function suggestHandoff(play: Play, position: Position, boundaries: Boundaries, handoff: Handoff): Suggestion | undefined {
  const { index, from, to, ready } = handoff
  const events = play.ball!.events
  const previous = events[index - 1]
  const next = events[index + 1]
  // Do not reorder or overwrite another authored transfer.
  const after = previous.type === 'snap' ? 0 : previous.at + Number.EPSILON * Math.max(1, previous.at)
  const begin = Math.max(ready, after)
  const end = next && next.type !== 'snap' ? Math.min(MAX_TIME, next.at) : MAX_TIME
  if (begin > end) return
  const relative = (t: number) => {
    const a = position(from.id, t), b = position(to.id, t)
    return { x: a.x - b.x, y: a.y - b.y }
  }
  const times = [...boundaries(from.id), ...boundaries(to.id)]
    .filter(t => t > begin && t < end).sort((a, b) => a - b)
  let low = begin
  for (const high of [...times, end]) {
    const at = firstMeeting(low, high, relative)
    low = high
    if (at === undefined) continue
    if (next && next.type !== 'snap' && at >= next.at) return
    const updated = events.slice()
    updated[index] = { type: 'handoff', to: to.id, at }
    return {
      kind: 'handoff-timing', player: from.id,
      message: 'Move the handoff to ' + at.toFixed(1) + ' s, when ' + from.label + ' and ' + to.label + ' meet.',
      next: { ...play, ball: { events: updated } },
    }
  }
}

export function planBall(play: Play, position: Position, boundaries: Boundaries, problems: Problem[]): BallPlan {
  const roster = new Map(play.players.map(p => [p.id, p]))
  const rows: BallRow[] = []
  const transfers: Transfer[] = []
  const moments = new Map<string, number>()
  const handoffs: Handoff[] = []
  let firstThrow: BallRow | undefined
  let last = 0
  let ready = 0

  for (const [index, event] of (play.ball?.events ?? []).entries()) {
    const { type, to } = event
    const at = event.type === 'snap' ? 0 : event.at
    const receiver = roster.get(to)!
    const previous = transfers.at(-1)
    const prior = previous?.row
    const passer = prior && roster.get(prior.to)
    const from = passer && at >= ready ? passer.id : null
    const row: BallRow = { type, from, to, at, arrives: at, valid: false }
    rows.push(row)
    last = Math.max(last, at)
    const actor = passer ?? receiver
    function report(code: string, message: string) {
      problems.push({ level: 'error', code, player: actor.id, where: ['ball', 'events', index], message })
    }

    // A skipped event never becomes the source of the next transfer.
    if (type !== 'snap' && passer) {
      const canHandoff = type === 'handoff' && passer.team === receiver.team && passer.id !== to
      const verb = type === 'throw' ? ' throws' : ' hands off'
      if (!from) {
        report('ball-not-held', passer.label + verb + ' at ' + at.toFixed(1) + ' s, but the ball is in the air.')
        if (canHandoff) handoffs.push({ index, from: passer, to: receiver, ready })
        continue
      }
      if (from === to) {
        report('self-pass', passer.label + verb + ' to himself at ' + at.toFixed(1) + ' s.')
        continue
      }
      if (type === 'handoff' && !canHandoff) {
        report('handoff-team', passer.label + ' hands off to ' + receiver.label + ' at ' + at.toFixed(1) +
          ' s, but ' + receiver.label + ' is on the other team.')
        continue
      }
    }

    const hand = from ? position(from, Math.min(at, MAX_TIME)) : ORIGIN
    if (type !== 'handoff') row.arrives = arrival(at, hand, to, type === 'snap', position)
    last = Math.max(last, row.arrives)
    if (row.arrives > MAX_TIME) {
      if (type === 'throw') {
        report('catch-unreachable', actor.label + ' throws to ' + receiver.label + ' at ' + at.toFixed(1) +
          ' s, but the ball cannot reach ' + receiver.label + ' before the play ends.')
      } else if (!problems.some(p => p.code === 'too-long' && p.player === actor.id)) {
        report('too-long', actor.label + ': The ball event ends after 20 s, the longest a play can last.')
      }
      continue
    }
    const catchPoint = position(to, row.arrives)
    if (type === 'handoff' && passer) {
      const gap = distance(hand, catchPoint)
      if (gap > HANDOFF_REACH) {
        report('handoff-too-far', passer.label + ' hands off to ' + receiver.label + ' at ' + at.toFixed(1) +
          ' s, but they are ' + gap.toFixed(1) + ' yards apart.')
        handoffs.push({ index, from: passer, to: receiver, ready })
        continue
      }
    }

    row.valid = true
    // A quick second transfer starts wherever the ball actually is.
    // Reach and flight time still use the holder's position per section 4.
    const release = prior?.type === 'handoff' && at < prior.at + HANDOFF_BLEND
      ? state(previous, at, position) : hand
    const offset = { x: release.x - hand.x, y: release.y - hand.y }
    transfers.push({ row, release, offset, catchPoint })
    ready = row.arrives
    if (type === 'throw') firstThrow ??= row
    if (from && !moments.has(from)) moments.set(from, at)
    if (!moments.has(to)) moments.set(to, row.arrives)
  }

  const order = new Map(play.players.map((player, i) => [player.id, i]))
  handoffs.sort((a, b) => order.get(a.from.id)! - order.get(b.from.id)! || a.index - b.index)
  // After the first throw all players track the same ball each frame.
  // Compute that position once, including any moving holder or handoff.
  const shared: Vec[] = []
  return {
    rows, last, moments,
    at: t => state(transfers[lastRelease(transfers, t)], t, position),
    gaze(id, t, frame) {
      if (firstThrow && t >= firstThrow.at) {
        return shared[frame] ??= state(transfers[lastRelease(transfers, t)], t, position)
      }
      const current = transfers[lastRelease(transfers, t)]
      if (current && current.row.to === id && t < current.row.arrives) {
        return state(current, t, position)
      }
      if (firstThrow?.from === id && t >= firstThrow.at - THROW_LOOK) {
        return position(firstThrow.to, t)
      }
    },
    suggestions: () => handoffs.flatMap(item => suggestHandoff(play, position, boundaries, item) ?? []),
  }
}
