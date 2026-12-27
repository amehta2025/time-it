import type { Trace } from './trace'
import { interact, type Contact } from './interactions'
import { planBall, type BallPlan, type BallRow, type BallState, type Suggestion } from './ball'
import { angleTo, distance, normalize, turn } from './geometry'
import { DT, MAX_TIME, MIN_LENGTH, SETTLE, type Action, type Play, type Player, type Run, type Vec } from '../schema/format'
import type { Problem } from '../schema/parsePlay'
import { BODIES, buildTrack, NECK, sample, type Knot, type Track } from './track'
import { withRouteDepths } from '../stroke'

export interface PlayerState extends Vec {
  facing: number
  looking: number
  speed: number
  action: number | null
  engaged: string | null
  push: number
}

interface Interval { index: number; do: Action['do']; begin: number; end: number }
export interface Timeline {
  start: number
  end: number
  actions: Record<string, Interval[]>
  ball: BallRow[]
}
export interface PathPiece { action: number; do: Action['do']; points: (Vec & { t: number })[] }

export interface Step extends Interval {
  origin: Vec
  knots?: Knot[]
  trace?: Trace
  backpedal?: boolean
  open?: boolean
  cut?: number
}
export interface Plan {
  player: Player
  steps: Step[]
  contacts?: (Contact | undefined)[]
  firstContact?: number
  heldUntil?: number
  facing: Float64Array
  looking: Float64Array
}
interface Simulation {
  start: number
  end: number
  ball?: BallPlan
  plans: Map<string, Plan>
  problems: Problem[]
}

const cache = new WeakMap<Play, Simulation>()
const BODY_TURN = 8
const SETTLED_SPEED = 0.2
const BACKPEDAL_SPEED = 5.5
const RESUME_BACKPEDAL = 4.5
const MIN_RUN = 0.4
const MODE_HOLD = Math.ceil(0.5 / DT)
const SHUFFLE_AHEAD = Math.round(0.2 / DT)
const HEAD_TURN = 11
const LOOK_EARLY = 0.3

// Test a timed join against an actual stop. If the runner would have to wait,
// finish the first path at rest. Otherwise preserve momentum across the join.
function continuousRuns(actions: Action[], first: number, origin: Vec, begin: number, player: Player) {
  const runs: Run[] = []
  const body = BODIES[player.role]
  let track: Track | undefined
  for (let j = first; j < actions.length; j++) {
    const a = actions[j]
    if (a.do !== 'run') break
    if (j > first && a.at !== undefined && a.at > begin) {
      track = buildTrack(origin, runs, body, begin)
      if (track.knots[track.knots.length - 1].t < a.at) break
    }
    runs.push(a)
    track = undefined
  }
  return track ?? buildTrack(origin, runs, body, begin)
}

// Rebuild the remaining actions when a reactive endpoint or a block
// changes the origin or time at which the next run starts.
function schedule(plan: Plan, first: number, origin: Vec, time: number, remaining?: Vec[]) {
  const { player, steps } = plan
  let actions = player.actions ?? []
  if (remaining) {
    actions = actions.slice()
    actions[first] = { ...actions[first] as Run, path: remaining }
  }
  steps.length = first
  while (steps.length < actions.length) {
    const i = steps.length, a = actions[i]
    const begin = Math.max(time, a.at ?? time)
    if (a.do !== 'run') {
      const end = a.for === undefined ? MAX_TIME : begin + a.for
      steps.push({ index: i, do: a.do, begin, end, open: a.for === undefined, origin })
      time = end
      continue
    }
    const track = continuousRuns(actions, i, origin, begin, player)
    let cut = track.cut
    let from = 0
    for (const end of track.ends) {
      const knots = track.knots.slice(from, end + 1)
      const run = actions[steps.length] as Run
      const last = knots[knots.length - 1]
      steps.push({ index: steps.length, do: 'run', begin: knots[0].t, end: last.t, origin,
        knots, backpedal: run.backpedal, cut: cut !== undefined && cut <= last.t ? cut : undefined })
      if (cut !== undefined && cut <= last.t) cut = undefined
      time = last.t
      origin = last
      from = end
    }
  }
}

function checkSteps({ player, steps }: Plan, index: number, sim: Simulation) {
  const where = ['players', index]
  const { id, label } = player
  if (player.actions === null) sim.problems.push({
    code: 'no-actions', level: 'warning', player: id, where: [...where, 'actions'], message: label + ' has no job yet.',
  })
  let overTime = false
  for (const { index: i, begin, end, open } of steps) {
    const at = player.actions?.[i].at
    if (at !== undefined && at < begin - 1e-9) sim.problems.push({
      code: 'starts-late', level: 'warning', player: id, where: [...where, 'actions', i, 'at'],
      message: label + ': step ' + (i + 1) + ' starts at ' + begin.toFixed(1) + ' s, not ' +
        at.toFixed(1) + ' s, because step ' + i + ' takes until then.',
    })
    if (!overTime && (open ? begin : end) > MAX_TIME) {
      overTime = true
      sim.problems.push({
        code: 'too-long', level: 'error', player: id, where: [...where, 'actions', i],
        message: open ? label + ' starts after 20 s, the longest a play can last.'
          : label + ' is still running at 20 s, the longest a play can last.',
      })
    }
  }
}

// Find the last started action. In gaps its endpoint is the standing position.
function stepAt(steps: Step[], t: number) {
  let lo = -1, hi = steps.length
  while (hi - lo > 1) {
    const mid = (hi + lo) >> 1
    if (steps[mid].begin <= t) lo = mid
    else hi = mid
  }
  return steps[lo]
}

// Ball flight needs positions before the final duration and gaze are known.
function position(plan: Plan, t: number): Vec {
  const step = stepAt(plan.steps, t)
  return step?.trace?.sample(t) ?? (step?.knots ? sample(step.knots, t) : step?.origin ?? plan.player.start)
}

// Frame times advance monotonically. Body and gaze can walk the knots
// independently instead of searching the entire path twice per frame.
function segmentCursor() {
  let last: Step | undefined
  let index = 0
  return (step: Step, t: number) => {
    if (step !== last) {
      index = 0
      last = step
    }
    const knots = step.knots!
    while (index + 2 < knots.length && knots[index + 1].t <= t) index++
    return index
  }
}

function heading(step: Step, index: number) {
  return step.knots![index].dir + (step.backpedal ? Math.PI : 0)
}

function approach(current: number, target: number, max: number) {
  const delta = turn(current, target)
  if (delta > max) return current + max
  if (delta < -max) return current - max
  return current + delta
}

// A coverage player needs enough runway to finish turning his hips and
// still sprint for MIN_RUN. A peak on the way to a stop is not a sprint.
function sustainedRun(trace: Trace, index: number, body: number) {
  if (trace.speed[index] < BACKPEDAL_SPEED) return false
  const turning = Math.abs(turn(body, trace.dir[index])) / BODY_TURN
  const until = trace.time[index] + turning + MIN_RUN
  for (let i = index + 1; i <= trace.last; i++) {
    if (trace.speed[i] < BACKPEDAL_SPEED) return false
    if (trace.time[i] >= until) return true
  }
  return false
}

// One instance per continuous stretch of coverage, including guard-to-follow
// transitions. Use the watched point before head-turn and neck limits.
export class CoverageFacing {
  private backing = false
  private changeAfter = 0

  backpedal(frame: number, trace: Trace, index: number, body: number, target: number) {
    if (frame < this.changeAfter) return this.backing
    const speed = trace.speed[index]

    const cosine = Math.cos(trace.dir[index] - target)
    const upcoming = trace.dir[Math.min(trace.last, index + SHUFFLE_AHEAD)]
    let next = this.backing
    if (this.backing) {
      // Require both bearings to agree before turning toward the play.
      const closing = cosine > -0.1 && Math.cos(upcoming - target) > -0.1
      next = !closing && !sustainedRun(trace, index, body)
    } else if (speed < RESUME_BACKPEDAL) {
      // Start square on a drop. Re-enter across a wider angle band, anticipating
      // a lateral shuffle before turning all the way toward a short-lived heading.
      next = this.changeAfter === 0 ? cosine < -0.1 : cosine < 0.1 && Math.cos(upcoming - target) < -0.25
    }
    if (!this.changeAfter || next !== this.backing) {
      this.backing = next
      this.changeAfter = frame + MODE_HOLD
    }
    return this.backing
  }
}

// Share ball positions across the roster, then walk each action in time order.
// The same trace and gaze rules apply for the whole span of an action.
function orient({ start, end, ball, plans }: Simulation) {
  const tick = DT, bodyTurn = BODY_TURN * tick, headTurn = HEAD_TURN * tick, neck = NECK
  const n = Math.ceil((end - start) / tick) + 1
  for (const { steps } of plans.values()) {
    for (const step of steps) if (step.open) step.end = Math.max(step.begin, end)
  }
  const gazes = ball && Array.from({ length: n }, (_, i) => ball.gaze(start + i * tick))
  const holders = new Array<Vec | null | undefined>(n)
  for (const plan of plans.values()) {
    const { player, steps, contacts } = plan
    const facing = plan.facing = new Float64Array(n)
    const looking = plan.looking = new Float64Array(n)
    facing[0] = looking[0] = player.start.facing ?? (player.team === 'offense' ? 0 : Math.PI)
    const current = segmentCursor(), ahead = segmentCursor()
    let mode: CoverageFacing | undefined
    let i = 1
    // The span before the first step also covers a stationary player.
    for (let j = -1; j < steps.length; j++) {
      const step = steps[j]
      const until = steps[j + 1]?.begin ?? Infinity
      const trace = step?.trace
      const knots = step?.knots
      const action = step && player.actions![step.index]
      const coverage = step?.do === 'guard' || step?.do === 'follow'
      if (coverage) mode ??= new CoverageFacing()
      else mode = undefined
      for (; i < n; i++) {
        const t = start + i * tick
        if (t >= until) break
        const gaze = gazes?.[i]
        const active = step && t < step.end
        let body = facing[i - 1]
        let travelling = false
        let index = 0
        if (trace) {
          index = trace.time[i] === t ? i : trace.index(t)
          travelling = active && (trace.speed[index] > 0 || trace.speed[index + 1] > 0)
        } else if (active && knots) {
          index = current(step, t)
          travelling = true
          body = approach(body, heading(step, index), bodyTurn)
        }
        let focus = gaze?.all
        if (!focus && gaze) {
          if (gaze.receiver === player.id) focus = gaze.air
          else if (gaze.passer === player.id) focus = gaze.target
        }
        if (!focus && active && trace) {
          if (action.do === 'guard') {
            let holder = holders[i]
            if (holder === undefined) {
              const id = ball?.at(t).holder
              holders[i] = holder = id ? position(plans.get(id)!, t) : null
            }
            // During the snap there is no holder yet. Track the ball until it arrives.
            focus = holder ?? gaze?.air
          } else if (action.do === 'follow' || action.do === 'block') {
            const id = action.target ?? contacts?.[i]?.id
            if (id === 'ball') focus = ball?.at(t) ?? { x: 0, y: 0 }
            else if (id) focus = position(plans.get(id)!, t)
          }
        }
        let target: number | undefined
        if (focus) {
          if (trace && (trace.time[index] === t || index === trace.last)) {
            const dx = focus.x - trace.x[index], dy = focus.y - trace.y[index]
            if (dx || dy) target = Math.atan2(dx, dy)
          } else {
            const here = trace?.sample(t) ?? (knots ? sample(knots, t, active ? index : undefined)
              : step?.origin ?? player.start)
            if (here.x !== focus.x || here.y !== focus.y) target = angleTo(here, focus)
          }
        }
        // Tiny corrections at a stop can reverse travel for a single tick.
        if (trace && travelling && (!mode || trace.speed[index] >= SETTLED_SPEED)) {
          const travel = trace.dir[index]
          const desired = mode && target !== undefined && mode.backpedal(i, trace, index, body, target)
            ? target : travel
          body = approach(body, desired, bodyTurn)
        }
        if (target === undefined && travelling) {
          const later = t + LOOK_EARLY
          const future = stepAt(steps, later)
          const next = (future?.knots || future?.trace) && future.begin <= step.end && future.end > future.begin ? future : step
          target = next.trace ? next.trace.dir[Math.min(next.trace.last - 1, next.trace.index(later))]
            : heading(next, ahead(next, later))
        }
        facing[i] = body
        looking[i] = approach(body, approach(looking[i - 1], target ?? body, headTurn), neck)
      }
    }
  }
}

function simulate(play: Play): Simulation {
  const cached = cache.get(play)
  if (cached) return cached
  const sim = solve(play)
  orient(sim)
  cache.set(play, sim)
  return sim
}

function solve(play: Play, prior?: BallPlan): Simulation {
  const sim: Simulation = { start: 0, end: MIN_LENGTH, plans: new Map(), problems: [] }
  play.players.forEach((player, i) => {
    for (const other of play.players.slice(0, i)) {
      if (distance(player.start, other.start) === 0) sim.problems.push({
        code: 'overlap-start', level: 'warning', player: player.id, where: ['players', i, 'start'],
        message: other.label + ' and ' + player.label + ' start on top of each other.',
      })
    }
    const plan: Plan = { player, steps: [], facing: new Float64Array(), looking: new Float64Array() }
    const first = player.actions?.[0]?.at ?? 0
    sim.start = Math.min(sim.start, first)
    schedule(plan, 0, player.start, first)
    sim.plans.set(player.id, plan)
  })
  const plans = Array.from(sim.plans.values())
  function duration() {
    let last = 0
    for (const { steps, heldUntil } of plans) {
      const final = steps.at(-1)
      if (final) last = Math.max(last, heldUntil ?? (final.open ? final.begin : final.end))
    }
    return Math.min(MAX_TIME, Math.max(MIN_LENGTH, last + SETTLE, (sim.ball?.last ?? 0) + SETTLE))
  }
  function flight(problems: Problem[]) {
    if (!play.ball?.events.length) return
    return planBall(play, (id, t) => position(sim.plans.get(id)!, t),
      id => sim.plans.get(id)!.steps.flatMap(step => step.trace
        ? Array.from(step.trace.time.subarray(0, step.trace.last + 1)) : step.knots?.map(p => p.t) ?? []), problems)
  }
  const reactive = plans.some(p => p.steps.some(s => s.do !== 'run' && s.do !== 'wait'))
  if (reactive) {
    sim.ball = prior ?? flight([])
    interact(plans, sim.start, duration, schedule, sim.ball, sim.problems)
  }
  plans.forEach((plan, i) => checkSteps(plan, i, sim))
  const projectedEnd = duration()
  sim.ball = flight(sim.problems)
  sim.end = duration()
  // A receiver's reactive trace can alter both the intercept and the
  // duration. Replay against the resolved flight for ball pursuit, or if
  // open actions need a different horizon. Bound feedback to one replay
  // even if the receiver himself is following the ball.
  if (reactive && sim.ball && !prior && (projectedEnd !== sim.end ||
      plans.some(p => p.player.actions?.some(a => a.do === 'follow' && a.target === 'ball')))) {
    return solve(play, sim.ball)
  }
  return sim
}

export function ballAt(play: Play, time: number): BallState {
  const { start, end, ball } = simulate(play)
  const t = Number.isFinite(time) ? Math.max(start, Math.min(end, time)) : start
  return ball?.at(t) ?? { x: 0, y: 0, height: 0, holder: null }
}

export function suggested(play: Play): Suggestion[] {
  return withRouteDepths(play, simulate(play).ball?.suggestions() ?? [])
}

export function checkPlay(play: Play): Problem[] {
  return simulate(play).problems.map(p => ({ ...p, where: [...p.where] }))
}

export function eventsOf(play: Play): Timeline {
  const { start, end, plans, ball } = simulate(play)
  const actions: Timeline['actions'] = Object.create(null)
  for (const [id, { steps }] of plans) {
    actions[id] = steps.map(({ index, do: kind, begin, end }) => ({ index, do: kind, begin, end }))
  }
  return { start, end, actions, ball: ball?.rows.map(row => ({ ...row })) ?? [] }
}

export function momentOf(play: Play, playerId: string): number {
  const sim = simulate(play)
  const plan = sim.plans.get(playerId)
  return sim.ball?.moments.get(playerId) ?? plan?.steps.find(s => s.cut !== undefined)?.cut ?? plan?.firstContact ?? plan?.steps[0]?.begin ?? 0
}

export function pathOf(play: Play, playerId: string): PathPiece[] {
  const sim = simulate(play)
  const pieces: PathPiece[] = []
  for (const step of sim.plans.get(playerId)?.steps ?? []) {
    if (step.begin > sim.end) continue
    if (step.trace) {
      const { x, y, time, last } = step.trace
      const points = []
      for (let i = 0; i <= last && time[i] <= sim.end; i++) points.push({ x: x[i], y: y[i], t: time[i] })
      if (step.end > sim.end) {
        const p = step.trace.sample(sim.end)
        points.push({ x: p.x, y: p.y, t: sim.end })
      }
      pieces.push({ action: step.index, do: step.do, points })
      continue
    }
    if (!step.knots) continue
    const points = step.knots.filter(p => p.t <= sim.end).map(({ x, y, t }) => ({ x, y, t }))
    if (step.end > sim.end) {
      const { x, y } = sample(step.knots, sim.end)
      points.push({ x, y, t: sim.end })
    }
    pieces.push({ action: step.index, do: step.do, points })
  }
  return pieces
}

export function stateAt(play: Play, time: number): Record<string, PlayerState> {
  const { start, end, plans } = simulate(play)
  const t = Number.isFinite(time) ? Math.max(start, Math.min(end, time)) : start
  const frame = (t - start) / DT
  const i = Math.floor(frame)
  const state: Record<string, PlayerState> = Object.create(null)
  for (const [id, { player, steps, facing, looking, contacts }] of plans) {
    const step = stepAt(steps, t)
    const knots = step?.knots
    const trace = step?.trace
    const row = trace?.time[i] === t ? i : -1
    const point = knots ? sample(knots, t) : row < 0 ? trace?.sample(t) : undefined
    const { x, y } = point ?? step?.origin ?? player.start
    const j = Math.min(i + 1, facing.length - 1)
    const contact = contacts?.[Math.floor(frame + 1e-9)]
    state[id] = {
      x: row >= 0 ? trace!.x[row] : x, y: row >= 0 ? trace!.y[row] : y,
      speed: row >= 0 ? trace!.speed[row] : point?.speed ?? 0,
      facing: normalize(facing[i] + (facing[j] - facing[i]) * (frame - i)),
      looking: normalize(looking[i] + (looking[j] - looking[i]) * (frame - i)),
      action: step && t < step.end ? step.index : null,
      engaged: contact?.id ?? null, push: contact?.push ?? 0,
    }
  }
  return state
}
