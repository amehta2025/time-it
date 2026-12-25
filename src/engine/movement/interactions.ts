import { DT, FIELD_BACK, FIELD_DEEP, FIELD_HALF_WIDTH, type Action, type Vec } from '../schema/format'
import type { Problem } from '../schema/parsePlay'
import type { BallPlan } from './ball'
import { distance } from './geometry'
import type { Plan, Step } from './simulation'
import { BODIES, REACTION, sample, type Body, type Knot } from './track'

export const REACH = 1.1
export const RELEASE_REACH = 1.35
export const CONTACT_SPEED = 0.35
export const PUSH_TIME = 0.2
const DELAY = Math.round(REACTION / DT)

export interface Contact { id: string; push: number }
type Schedule = (plan: Plan, first: number, origin: Vec, time: number) => void
interface Mover {
  body: Body
  plan: Plan
  rivals: Mover[]
  history: Vec[]
  here: Vec
  next?: Vec
  step: number
  action?: Action
  opponent?: Mover
  blocking?: Mover
  lastTarget?: Vec
  vx: number
  vy: number
  outside: boolean
}

function inArea(p: Vec, area: Extract<Action, { do: 'guard' }>['area']) {
  return p.x >= area.x[0] && p.x <= area.x[1] && p.y >= area.y[0] && p.y <= area.y[1]
}

function guard(me: Mover, area: Extract<Action, { do: 'guard' }>['area']): Vec {
  let nearest: Vec | undefined
  let best = Infinity
  if (inArea(me.here, area)) {
    for (const other of me.rivals) {
      if (!inArea(other.here, area)) continue
      const d = distance(me.here, other.here)
      if (d < best) {
        best = d
        nearest = other.here
      }
    }
  }
  return nearest ?? { x: (area.x[0] + area.x[1]) / 2, y: (area.y[0] + area.y[1]) / 2 }
}

// Retain existing pairs before considering new contacts. The release margin
// avoids chatter at arm's length. Each player can have one partner at a time.
function pair(blockers: Mover[], frame: number, time: number) {
  for (const me of blockers) {
    const other = me.blocking
    if (other && (me.action?.do !== 'block' ||
      (me.action.target && me.action.target !== other.plan.player.id) ||
      distance(me.here, other.here) > RELEASE_REACH)) {
      me.blocking = me.opponent = other.opponent = undefined
    }
  }
  for (const me of blockers) {
    const a = me.action
    if (a?.do !== 'block') continue
    if (!me.opponent) {
      for (const other of me.rivals) {
        if (other.opponent) continue
        if (a.target && a.target !== other.plan.player.id) continue
        if (distance(me.here, other.here) > REACH) continue
        me.blocking = me.opponent = other
        other.opponent = me
        break
      }
    }
    const other = me.blocking
    if (!other) continue
    const previous = me.plan.contacts![frame - 1]
    const push = Math.min(1, (previous?.id === other.plan.player.id ? previous.push : 0) + DT / PUSH_TIME)
    me.plan.contacts![frame] = { id: other.plan.player.id, push }
    other.plan.contacts![frame] = { id: me.plan.player.id, push }
    me.plan.firstContact ??= time
    other.plan.firstContact ??= time
  }
}

// At contact or release keep the travelled prefix intact. Re-time the same
// remaining line with a lower speed envelope, respecting braking and recovery.
function changePace(me: Mover, step: Step, t: number, slowed: boolean,
  free: WeakMap<Knot, number>, schedule: Schedule) {
  const body = me.body
  const steps = me.plan.steps
  let next = step.index
  let time = t
  let point = sample(step.knots!, t)
  let oldEnd = t
  while (next < steps.length) {
    const s = steps[next]
    if (s.do !== 'run' || (next > step.index && s.begin !== oldEnd)) break
    s.slowed = slowed
    const cut = s.cut
    const knots = s.knots!
    oldEnd = s.end
    let k = 1
    if (next === step.index) {
      while (k < knots.length && knots[k].t <= t) k++
      if (knots[k - 1].t < t) knots.splice(k++, 0, point)
    } else {
      s.begin = time
    }
    for (; k < knots.length; k++) {
      const p = knots[k]
      const limit = free.get(p) ?? p.speed
      free.set(p, limit)
      const d = distance(point, p)
      const goal = limit * (slowed ? CONTACT_SPEED : 1)
      const low = Math.sqrt(Math.max(0, point.speed ** 2 - 2 * body.brake * d))
      const high = Math.sqrt(point.speed ** 2 + 2 * body.accel * d)
      p.speed = Math.min(limit, high, Math.max(low, goal))
      time += 2 * d / (point.speed + p.speed)
      if (p.t === cut) s.cut = time
      p.t = time
      point = p
    }
    s.end = time
    next++
  }
  if (next < steps.length) schedule(me.plan, next, point, time)
}

// Track a desired velocity with bounded acceleration and braking. The
// stopping envelope prevents overshooting a stationary steering target.
function advance(me: Mover, s: Step, target: Vec, t: number, end: number) {
  const h = end - t
  const { top, accel, brake, grip } = me.body
  const dx = target.x - me.here.x, dy = target.y - me.here.y
  const d = Math.sqrt(dx * dx + dy * dy)
  const resistance = me.opponent && !me.blocking ? CONTACT_SPEED : 1
  // Only brake for closing speed. A follower matching a moving target
  // should keep pace even when the remaining gap is just one tick.
  const last = me.lastTarget
  const away = last && d ? Math.max(0, ((target.x - last.x) * dx + (target.y - last.y) * dy) / (h * d)) : 0
  me.lastTarget = target
  // Aim to make contact at arm's length, not at the opponent's center.
  const gap = s.do === 'block' ? Math.max(0, d - REACH) : d
  const speed = Math.min(top * resistance, d / h, away + Math.sqrt(2 * brake * gap), brake * (s.end - end))
  const scale = d ? speed / d : 0
  const ax = dx * scale - me.vx, ay = dy * scale - me.vy
  const delta = Math.sqrt(ax * ax + ay * ay)
  const rate = ax * me.vx + ay * me.vy < 0 ? brake : accel * resistance
  const fraction = delta ? Math.min(1, Math.min(rate, grip) * h / delta) : 0
  me.vx += ax * fraction
  me.vy += ay * fraction
  const v = Math.sqrt(me.vx * me.vx + me.vy * me.vy)
  const knots = s.knots ??= [{ x: s.origin.x, y: s.origin.y, speed: 0, dir: 0, t }]
  const prev = knots[knots.length - 1]
  const x = prev.x + h * me.vx, y = prev.y + h * me.vy
  const dir = v > 0 ? Math.atan2(me.vx, me.vy) : prev.dir
  prev.dir = dir
  const point = { x, y, speed: v, dir, t: end }
  knots.push(point)
  return point
}

function spot(me: Mover, t: number) {
  const steps = me.plan.steps
  while (me.step < steps.length && steps[me.step].end <= t) me.step++
  const step = steps[me.step]
  const prev = steps[me.step - 1]
  if (!step || step.begin > t) return prev?.knots?.at(-1) ?? prev?.origin ?? me.plan.player.start
  if (step.do === 'run') return sample(step.knots!, t)
  return step.knots ? step.knots[step.knots.length - 1] : step.origin
}

export function interact(plans: Plan[], start: number, duration: () => number, schedule: Schedule,
  ball: BallPlan | undefined, problems: Problem[]) {
  const all = plans.map((plan): Mover => {
    plan.contacts = []
    return { plan, body: BODIES[plan.player.role], next: undefined, rivals: [], action: undefined, blocking: undefined, opponent: undefined,
      history: [], here: plan.player.start, step: 0, vx: 0, vy: 0, outside: false }
  })
  for (const me of all) me.rivals = all.filter(m => m.plan.player.team !== me.plan.player.team)
  const blockers = all.filter(me => me.plan.steps.some(s => s.do === 'block'))
  const roster = new Map(all.map(m => [m.plan.player.id, m]))
  const free = new WeakMap<Knot, number>()
  let end = duration()
  for (let frame = 0; start + frame * DT < end; frame++) {
    const t = start + frame * DT
    const until = Math.min(end, start + (frame + 1) * DT)
    // Read a common snapshot before writing any player's next position.
    for (const me of all) {
      if (me.next) {
        me.here = me.next
        me.next = undefined
      } else {
        me.here = spot(me, t)
        const s = me.plan.steps[me.step]
        me.action = s && s.begin <= t ? me.plan.player.actions![s.index] : undefined
      }
      me.history[frame % DELAY] = me.here
    }
    pair(blockers, frame, t)
    for (const me of all) {
      const { steps, player } = me.plan
      const step = steps[me.step]
      if (step?.do === 'run' && step.begin <= t) {
        const slowed = !!me.opponent
        if (slowed !== !!step.slowed) {
          changePace(me, step, t, slowed, free, schedule)
          end = duration()
        }
      }
      for (let i = me.step; i < steps.length && steps[i].begin < until; i++) {
        const s = steps[i], a = player.actions![i]
        if (a.do === 'run' || a.do === 'wait') continue
        const begin = Math.max(t, s.begin)
        const finish = Math.min(until, s.end)
        if (finish <= begin) continue
        let target = me.here
        if (a.do === 'follow') {
          const past = Math.max(0, frame + 1 - DELAY)
          const p = a.target === 'ball' ? ball?.at(finish - REACTION) ?? { x: 0, y: 0 }
            : roster.get(a.target)!.history[past % DELAY]
          target = a.offset ? { x: p.x + a.offset.x, y: p.y + a.offset.y } : p
        } else if (a.do === 'guard') target = guard(me, a.area)
        else if (a.target && !me.opponent) target = roster.get(a.target)!.here
        const point = advance(me, s, target, begin, finish)
        if (finish < s.end && i === me.step && me.action === a) me.next = point
        if (!me.outside && (Math.abs(point.x) > FIELD_HALF_WIDTH || point.y < FIELD_BACK || point.y > FIELD_DEEP)) {
          me.outside = true
          problems.push({ code: 'leaves-field', level: 'warning', player: player.id,
            where: ['players', all.indexOf(me), 'actions', i],
            message: player.label + ' runs off the field at ' + finish.toFixed(1) + ' s.' })
        }
        if (finish === s.end) {
          me.lastTarget = undefined
          me.vx = me.vy = 0
          if (i + 1 < steps.length) {
            schedule(me.plan, i + 1, point, finish)
            end = duration()
          }
        }
      }
    }
  }
}
