import { interact, type Contact } from './interactions'
import { planBall, type BallPlan, type BallRow, type BallState, type Suggestion } from './ball'
import { angleTo, distance, normalize, turn } from './geometry'
import { DT, MAX_TIME, MIN_LENGTH, SETTLE, type Action, type Play, type Player, type Run, type Vec } from '../schema/format'
import type { Problem } from '../schema/parsePlay'
import { BODIES, buildTrack, NECK, sample, type Knot, type Track } from './track'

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
  backpedal?: boolean
  open?: boolean
  cut?: number
}
export interface Plan {
  player: Player
  steps: Step[]
  contacts?: (Contact | undefined)[]
  firstContact?: number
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

// Reactive traces usually have one knot per tick. Partial first or last
// ticks and off-grid queries still use the general sampler.
function trace(step: Step, t: number) {
  const knots = step.knots!
  if (step.do !== 'run') {
    const point = knots[Math.round((t - step.begin) / DT)]
    if (point?.t === t) return point
  }
  return sample(knots, t)
}

// Ball flight needs positions before the final duration and gaze are known.
function position(plan: Plan, t: number): Vec {
  const step = stepAt(plan.steps, t)
  return step?.knots ? trace(step, t) : step?.origin ?? plan.player.start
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

function orient(plan: Plan, { start, end, ball, plans }: Simulation, holders: (Vec | null)[]) {
  const n = Math.ceil((end - start) / DT) + 1
  const facing = new Float64Array(n)
  const looking = new Float64Array(n)
  plan.facing = facing
  plan.looking = looking
  const { player, steps } = plan
  const current = segmentCursor(), ahead = segmentCursor()
  const tick = DT, bodyTurn = BODY_TURN * tick, headTurn = HEAD_TURN * tick, neck = NECK
  let stepIndex = -1
  facing[0] = looking[0] = player.start.facing ?? (player.team === 'offense' ? 0 : Math.PI)
  for (let i = 1; i < n; i++) {
    const t = start + i * tick
    while (stepIndex + 1 < steps.length && steps[stepIndex + 1].begin <= t) stepIndex++
    const step = steps[stepIndex]
    let body = facing[i - 1]
    const active = step && t < step.end
    const moving = active ? step.knots : undefined
    const index = moving && moving[i]?.t !== t ? current(step, t) : i
    const knot = moving?.[index]
    const travelling = knot && (step.do === 'run' || knot.speed > 0 || moving?.[index + 1]?.speed > 0)
    if (travelling) body = approach(body, heading(step, index), bodyTurn)

    let focus = ball?.gaze(player.id, t, i)
    if (!focus && active && step.do !== 'run' && step.do !== 'wait') {
      const action = player.actions![step.index]
      if (action.do === 'guard') {
        // Guard gaze is shared even during a handoff, when the holder
        // and the visually blended ball can be in different places.
        if (holders[i] === undefined) {
          const id = ball?.at(t).holder
          holders[i] = id ? position(plans.get(id)!, t) : null
        }
        focus = holders[i] ?? undefined
      } else if (action.do === 'follow' || action.do === 'block') {
        const id = action.target ?? plan.contacts?.[i]?.id
        if (id === 'ball') focus = ball?.at(t) ?? { x: 0, y: 0 }
        else if (id) focus = position(plans.get(id)!, t)
      }
    }
    let target: number | undefined
    if (focus) {
      const here = knot && knot.t === t ? knot
        : step?.knots ? sample(step.knots, t, moving ? index : undefined) : step?.origin ?? player.start
      if (here.x !== focus.x || here.y !== focus.y) target = angleTo(here, focus)
    }
    if (target === undefined && travelling) {
      const future = stepAt(steps, t + LOOK_EARLY)
      const next = future?.knots && future.begin <= step.end && future.end > future.begin ? future : step
      target = heading(next, ahead(next, t + LOOK_EARLY))
    }
    facing[i] = body
    const gaze = approach(looking[i - 1], target ?? body, headTurn)
    looking[i] = approach(body, gaze, neck)
  }
}

function simulate(play: Play): Simulation {
  const cached = cache.get(play)
  if (cached) return cached
  const sim = solve(play)
  const holders: (Vec | null)[] = []
  for (const plan of sim.plans.values()) {
    // Preserve an out-of-range start for diagnostics, with no playable duration.
    for (const step of plan.steps) if (step.open) step.end = Math.max(step.begin, sim.end)
    orient(plan, sim, holders)
  }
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
    for (const { steps } of plans) {
      const final = steps.at(-1)
      if (final) last = Math.max(last, final.open ? final.begin : final.end)
    }
    return Math.min(MAX_TIME, Math.max(MIN_LENGTH, last + SETTLE, (sim.ball?.last ?? 0) + SETTLE))
  }
  function flight(problems: Problem[]) {
    if (!play.ball?.events.length) return
    return planBall(play, (id, t) => position(sim.plans.get(id)!, t),
      id => sim.plans.get(id)!.steps.flatMap(step => step.knots?.map(p => p.t) ?? []), problems)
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
  return simulate(play).ball?.suggestions() ?? []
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
    if (!step.knots || step.begin > sim.end) continue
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
    const point = knots ? (knots[i]?.t === t ? knots[i] : trace(step, t)) : undefined
    const { x, y } = point ?? step?.origin ?? player.start
    const j = Math.min(i + 1, facing.length - 1)
    const contact = contacts?.[Math.floor(frame + 1e-9)]
    state[id] = {
      x, y, speed: point?.speed ?? 0,
      facing: normalize(facing[i] + (facing[j] - facing[i]) * (frame - i)),
      looking: normalize(looking[i] + (looking[j] - looking[i]) * (frame - i)),
      action: step && t < step.end ? step.index : null,
      engaged: contact?.id ?? null, push: contact?.push ?? 0,
    }
  }
  return state
}
