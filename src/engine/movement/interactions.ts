import { Trace } from './trace'
import { DT, FIELD_BACK, FIELD_DEEP, FIELD_HALF_WIDTH, type Action, type Vec } from '../schema/format'
import type { Problem } from '../schema/parsePlay'
import type { BallPlan } from './ball'
import { distance } from './geometry'
import type { Plan, Step } from './simulation'
import { BODIES, REACTION, sample, type Body, type Knot } from './track'

// Normal 3D scale: 1.344 yd upright shoulder span plus room for lean.
// Allow a full tick of closing at two top speeds before reaching the gap.
export const CONTACT_GAP = 1.9
export const REACH = 2.2
export const RELEASE_REACH = 2.45
export const CONTACT_SPEED = 0.35
export const PUSH_TIME = 0.2
const HALF_WIDTH = FIELD_HALF_WIDTH, BACK = FIELD_BACK, DEEP = FIELD_DEEP
const DELAY = Math.round(REACTION / DT)
const PUSH_STEP = DT / PUSH_TIME
const REACH_SQUARED = REACH * REACH
const RELEASE_SQUARED = RELEASE_REACH * RELEASE_REACH
const ORIGIN = { x: 0, y: 0 }

function squared(a: Vec, b: Vec) {
  const x = a.x - b.x, y = a.y - b.y
  return x * x + y * y
}

export interface Contact { id: string; push: number }
type Schedule = (plan: Plan, first: number, origin: Vec, time: number, remaining?: Vec[]) => void
interface Mover {
  index: number
  body: Body
  plan: Plan
  rivals: Mover[]
  history: Vec[]
  buffers: Vec[]
  output: Vec
  horizon: number
  targets: (Mover | undefined)[]
  offset: Vec
  previousOffset: Vec
  here: Vec
  next?: Vec
  step: number
  action?: Action
  opponent?: Mover
  blocking?: Mover
  run?: { step: Step; line: Knot[]; cursor: number; speed: number }
  center: Vec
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
  if (nearest) return nearest
  me.center.x = (area.x[0] + area.x[1]) / 2
  me.center.y = (area.y[0] + area.y[1]) / 2
  return me.center
}

// Retain existing pairs before considering new contacts. The release margin
// avoids chatter at arm's length. Each player can have one partner at a time.
function pair(blockers: Mover[], frame: number, time: number) {
  for (const me of blockers) {
    const other = me.blocking
    if (other && (me.action?.do !== 'block' ||
      (me.action.target && me.action.target !== other.plan.player.id) ||
      squared(me.here, other.here) > RELEASE_SQUARED)) {
      me.blocking = me.opponent = other.opponent = undefined
    }
  }
  for (const me of blockers) {
    const a = me.action
    if (a?.do !== 'block') continue
    if (!me.opponent) {
      const target = me.targets[me.step]
      const count = target ? 1 : me.rivals.length
      for (let j = 0; j < count; j++) {
        const other = target ?? me.rivals[j]
        if (other.opponent) continue
        const separation = squared(me.here, other.here)
        if (separation > REACH_SQUARED) continue
        // A play can start with the two pieces already overlapping.
        // Separate the blocker without moving the authored opponent's path.
        const d = Math.sqrt(separation)
        if (d < CONTACT_GAP) {
          const nx = d ? (me.here.x - other.here.x) / d : 0
          const ny = d ? (me.here.y - other.here.y) / d : 1
          me.here = { x: other.here.x + nx * CONTACT_GAP, y: other.here.y + ny * CONTACT_GAP }
          const step = me.plan.steps[me.step]
          if (step.trace) {
            step.trace.x[step.trace.last] = me.here.x
            step.trace.y[step.trace.last] = me.here.y
          } else step.origin = me.here
          me.history[frame % DELAY] = me.here
        }
        me.blocking = me.opponent = other
        other.opponent = me
        break
      }
    }
    const other = me.blocking
    if (!other) continue
    const previous = me.plan.contacts![frame - 1]
    if (previous?.push === 1 && previous.id === other.plan.player.id) {
      me.plan.contacts![frame] = previous
      other.plan.contacts![frame] = other.plan.contacts![frame - 1]
      continue
    }
    const push = Math.min(1, (previous?.id === other.plan.player.id ? previous.push : 0) + PUSH_STEP)
    me.plan.contacts![frame] = { id: other.plan.player.id, push }
    other.plan.contacts![frame] = { id: me.plan.player.id, push }
    me.plan.firstContact ??= time
    other.plan.firstContact ??= time
  }
}

// Clip against the tangent plane at the start of this tick. The defender
// keeps the whole sideways step. Only the blocker may spend the clearance
// between reach and the minimum gap. This works in either roster order.
function project(me: Mover, h: number) {
  const other = me.opponent!
  const x = me.here.x - other.here.x, y = me.here.y - other.here.y
  const d = Math.sqrt(x * x + y * y)
  const closing = -(me.vx * x + me.vy * y) / d
  const allowed = me.blocking ? Math.max(0, d - CONTACT_GAP) / h : 0
  if (closing > allowed) {
    me.vx += (closing - allowed) * x / d
    me.vy += (closing - allowed) * y / d
  }
}

// Keep the already travelled prefix. During a block the authored line
// supplies the heading, but only actual progress consumes that line.
function blockedRun(me: Mover, step: Step, t: number, until: number) {
  const knots = step.knots!
  if (!me.run) {
    const point = sample(knots, t)
    const next = knots.findIndex(p => p.t > t)
    const line = [point, ...knots.splice(next)]
    if (knots[knots.length - 1].t < t) knots.push(point)
    me.run = { step, line, cursor: 1, speed: point.speed }
    if (step.cut !== undefined && step.cut > t) step.cut = undefined
  }
  const run = me.run
  const h = until - t
  const from = run.line[run.cursor - 1], to = run.line[run.cursor]
  const length = distance(from, to) || 1
  const ux = (to.x - from.x) / length, uy = (to.y - from.y) / length
  const limit = (me.action?.do === 'run' ? me.action.speed : undefined) ?? me.body.top
  run.speed = Math.min(me.body.top, limit, run.speed + me.body.accel * h)
  const left = (to.x - me.here.x) * ux + (to.y - me.here.y) * uy
  const pace = Math.min(run.speed * CONTACT_SPEED, Math.max(0, left) / h)
  me.vx = ux * pace
  me.vy = uy * pace
  project(me, h)
  const speed = Math.hypot(me.vx, me.vy)
  const dir = speed ? Math.atan2(me.vx, me.vy) : from.dir
  const x = me.here.x + h * me.vx, y = me.here.y + h * me.vy
  knots[knots.length - 1].dir = dir
  knots.push({ x, y, speed, dir, t: until })
  if ((x - to.x) * ux + (y - to.y) * uy >= -1e-9) {
    if (run.cursor + 1 < run.line.length) run.cursor++
    else if (distance({ x, y }, to) < 1e-9) {
      step.end = until
      me.run = undefined
      me.vx = me.vy = 0
      return
    }
  }
  // Delay later steps too, so they cannot terminate the simulation
  // while a runner is still held. Rebuild their exact times on release.
  step.end += h
  for (let i = step.index + 1; i < me.plan.steps.length; i++) {
    const later = me.plan.steps[i]
    later.begin += h
    later.end += h
  }
}

// Reconnect to the untravelled line from the real point of release.
function resume(me: Mover, t: number, schedule: Schedule) {
  const { step, line, cursor } = me.run!
  const remaining = line.slice(cursor)
  // If the contact ends exactly on the next point, do not introduce
  // a microscopic reversal by aiming for it again.
  if (remaining.length > 1 && distance(remaining[0], me.here) < 1e-9) remaining.shift()
  schedule(me.plan, step.index, me.here, t, remaining)
  const next = me.plan.steps[step.index]
  next.begin = step.begin
  next.origin = step.origin
  next.cut = step.cut ?? next.cut
  next.knots = step.knots!.concat(next.knots!.slice(1))
  me.run = undefined
  me.vx = me.vy = 0
}

// Track a desired velocity with bounded acceleration and braking. The
// stopping envelope prevents overshooting a stationary steering target.
function advance(me: Mover, s: Step, target: Vec, t: number, end: number) {
  const h = end - t
  const { top, accel, brake, grip } = me.body
  const dx = target.x - me.here.x, dy = target.y - me.here.y
  const trace = s.trace ??= new Trace(s.origin, t, Math.min(s.end, me.horizon))
  const i = trace.last, j = i + 1
  if (j === trace.time.length) trace.grow()
  trace.time[j] = end
  trace.last = j
  const point = me.output
  if (dx === 0 && dy === 0 && me.vx === 0 && me.vy === 0 && i) {
    me.lastTarget = target
    point.x = trace.x[j] = trace.x[i]
    point.y = trace.y[j] = trace.y[i]
    trace.dir[j] = trace.dir[i]
    return point
  }
  const d = Math.sqrt(dx * dx + dy * dy)
  const resistance = me.opponent && !me.blocking ? CONTACT_SPEED : 1
  // Only brake for closing speed. A follower matching a moving target
  // should keep pace even when the remaining gap is just one tick.
  const last = me.lastTarget
  const away = last && d ? Math.max(0, ((target.x - last.x) * dx + (target.y - last.y) * dy) / (h * d)) : 0
  me.lastTarget = target
  // Aim to make contact at arm's length, not at the opponent's center.
  const gap = s.do === 'block' ? Math.max(0, d - CONTACT_GAP) : d
  const speed = Math.min(top * resistance, d / h, away + Math.sqrt(2 * brake * gap), brake * (s.end - end))
  const scale = d ? speed / d : 0
  const ax = dx * scale - me.vx, ay = dy * scale - me.vy
  const delta = Math.sqrt(ax * ax + ay * ay)
  const rate = ax * me.vx + ay * me.vy < 0 ? brake : accel * resistance
  const fraction = delta ? Math.min(1, Math.min(rate, grip) * h / delta) : 0
  me.vx += ax * fraction
  me.vy += ay * fraction
  if (me.opponent && (me.vx || me.vy)) {
    const magnitude = Math.sqrt(me.vx * me.vx + me.vy * me.vy)
    if (magnitude > top * resistance) {
      me.vx *= top * resistance / magnitude
      me.vy *= top * resistance / magnitude
    }
    project(me, h)
  }
  const v = Math.sqrt(me.vx * me.vx + me.vy * me.vy)
  point.x = trace.x[j] = trace.x[i] + h * me.vx
  point.y = trace.y[j] = trace.y[i] + h * me.vy
  trace.speed[j] = v
  trace.dir[i] = trace.dir[j] = v > 0 ? Math.atan2(me.vx, me.vy) : trace.dir[i]
  return point
}

function spot(me: Mover, t: number) {
  const steps = me.plan.steps
  while (me.step < steps.length && steps[me.step].end <= t) me.step++
  const step = steps[me.step]
  const prev = steps[me.step - 1]
  if (!step || step.begin > t) return prev?.trace?.endPoint() ?? prev?.knots?.at(-1) ?? prev?.origin ?? me.plan.player.start
  if (step.do === 'run') return sample(step.knots!, t)
  return step.trace ? step.trace.knot(step.trace.last) : step.origin
}

function steer(me: Mover, s: Step, a: Action, begin: number, finish: number,
  past: number, ball: BallPlan | undefined, problems: Problem[]) {
  let target = me.here
  if (a.do === 'follow') {
    const p = a.target === 'ball' ? ball?.at(finish - REACTION) ?? ORIGIN
      : me.targets[s.index]!.history[past]
    target = p
    if (a.offset) {
      // Keep the last target intact for the closing-speed calculation.
      target = me.offset
      me.offset = me.previousOffset
      me.previousOffset = target
      target.x = p.x + a.offset.x
      target.y = p.y + a.offset.y
    }
  } else if (a.do === 'guard') target = guard(me, a.area)
  else if (a.do === 'block' && a.target && !me.opponent) target = me.targets[s.index]!.here
  const point = advance(me, s, target, begin, finish)
  if (!me.outside && (Math.abs(point.x) > HALF_WIDTH || point.y < BACK || point.y > DEEP)) {
    me.outside = true
    problems.push({ code: 'leaves-field', level: 'warning', player: me.plan.player.id,
      where: ['players', me.index, 'actions', s.index],
      message: me.plan.player.label + ' runs off the field at ' + finish.toFixed(1) + ' s.' })
  }
  return point
}

export function interact(plans: Plan[], start: number, duration: () => number, schedule: Schedule,
  ball: BallPlan | undefined, problems: Problem[]) {
  const all = plans.map((plan, index): Mover => {
    plan.contacts = []
    return { plan, index, center: { x: 0, y: 0 }, body: BODIES[plan.player.role], next: undefined,
      rivals: [], action: undefined, blocking: undefined, opponent: undefined,
      targets: [], offset: { x: 0, y: 0 }, previousOffset: { x: 0, y: 0 },
      // Delay plus one prior steering target and the pending next sample.
      buffers: Array.from({ length: DELAY + 2 }, () => ({ x: 0, y: 0 })),
      output: { x: 0, y: 0 }, horizon: 0, history: [], here: plan.player.start, step: 0, vx: 0, vy: 0, outside: false }
  })
  for (const me of all) me.rivals = all.filter(m => m.plan.player.team !== me.plan.player.team)
  const blockers = all.filter(me => me.plan.steps.some(s => s.do === 'block'))
  const roster = new Map(all.map(m => [m.plan.player.id, m]))
  // Rebuilding a schedule changes timing, never the authored action indexes.
  for (const me of all) {
    for (const action of me.plan.player.actions ?? []) {
      me.targets.push('target' in action && action.target ? roster.get(action.target) : undefined)
    }
  }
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
      me.output = me.buffers[frame % (DELAY + 2)]
      me.horizon = end
    }
    pair(blockers, frame, t)
    const past = Math.max(0, frame + 1 - DELAY) % DELAY
    for (const me of all) {
      const { steps, player } = me.plan
      const step = steps[me.step]
      // A complete tick inside a reactive action needs no scheduling,
      // transition checks or partial-step arithmetic.
      if (me.action && step.end > until && step.do !== 'run' && step.do !== 'wait') {
        me.next = steer(me, step, me.action, t, until, past, ball, problems)
        continue
      }
      if (step?.do === 'run' && step.begin <= t && me.opponent) {
        blockedRun(me, step, t, until)
        if (!me.run) schedule(me.plan, step.index + 1, step.knots!.at(-1)!, until)
        end = duration()
        continue
      }
      if (me.run) {
        resume(me, t, schedule)
        end = duration()
      }
      for (let i = me.step; i < steps.length && steps[i].begin < until; i++) {
        const s = steps[i], a = player.actions![i]
        if (a.do === 'run' || a.do === 'wait') continue
        const begin = Math.max(t, s.begin)
        const finish = Math.min(until, s.end)
        if (finish <= begin) continue
        const point = steer(me, s, a, begin, finish, past, ball, problems)
        if (finish < s.end && i === me.step && me.action === a) me.next = point
        if (finish === s.end) {
          me.lastTarget = undefined
          me.vx = me.vy = 0
          if (i + 1 < steps.length) {
            schedule(me.plan, i + 1, { ...point }, finish)
            end = duration()
          }
        }
      }
    }
  }
  for (const me of all) {
    if (!me.run) continue
    const last = me.run.step.knots!.at(-1)!
    me.here = last
    resume(me, last.t, schedule)
  }
}
