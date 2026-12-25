import { expect, it } from 'vitest'
import {
  BODIES, CUT_RADIUS, DT, MAX_TIME, NECK, checkPlay, eventsOf, momentOf, pathOf, stateAt,
  type Action, type Play, type Run, type Vec,
} from '..'

const point = (x: number, y: number) => ({ x, y })
const run = (...path: Vec[]): Run => ({ do: 'run', path })
const wait = (seconds: number): Action => ({ do: 'wait', for: seconds })
const stem = run(point(0, 15))
const inside = run(point(15, 15))
const dig = run(...stem.path, ...inside.path)

function play(...actions: Action[]): Play {
  return { version: 1, id: 'test', name: 'Drill', players: [
    { id: 'x', team: 'offense', label: 'X', role: 'WR', start: point(0, 0), actions },
  ] }
}
const at = (p: Play, t: number) => stateAt(p, t).x
const steps = (p: Play) => eventsOf(p).actions.x
const finish = (p: Play) => steps(p).at(-1)!.end

it('sequences an early request, a hold and an immediate step from before the snap', () => {
  const p = play({ ...wait(2), at: -3 }, { ...wait(1), at: -2 }, { ...stem, at: 1 }, wait(1))
  const timeline = eventsOf(p)
  expect(timeline.start).toBe(-3)
  expect(steps(p).map(s => s.begin)).toEqual([-3, -1, 1, steps(p)[2].end])
  expect(at(p, -99)).toEqual(at(p, -3))
  expect(at(p, 0)).toMatchObject({ action: null, speed: 0 })
  expect(at(p, finish(p) - 0.1)).toMatchObject({ action: 3, y: 15, speed: 0 })
  expect(timeline.end).toBe(finish(p) + 1)
  expect(at(p, 99)).toEqual(at(p, timeline.end))
  expect(checkPlay(p)).toEqual([{
    player: 'x', level: 'warning', code: 'starts-late', where: ['players', 0, 'actions', 1, 'at'],
    message: 'X: step 2 starts at -1.0 s, not -2.0 s, because step 1 takes until then.',
  }])
})

it('crosses the snap in motion and uses first action as the fallback moment', () => {
  const p = play({ ...stem, at: -1 })
  expect(at(p, 0).speed).toBeGreaterThan(0)
  expect(momentOf(p, 'x')).toBe(-1)
  expect(eventsOf(play(wait(1)))).toMatchObject({ start: 0, end: 3, ball: [] })
})

it('rounds a dig across actions without stopping and preserves the single-run timing', () => {
  const p = play(stem, inside)
  const join = steps(p)[0].end
  expect(join).toBe(steps(p)[1].begin)
  expect(momentOf(p, 'x')).toBe(join)
  expect(finish(p)).toBe(finish(play(dig)))
  const [left, right] = pathOf(p, 'x')
  expect(left.points.at(-1)).toEqual(right.points[0])
  expect(at(p, join)).toMatchObject({ action: 1 })
  expect(at(p, join).speed).toBeGreaterThan(0)
  expect(at(p, join).speed).toBeLessThan(at(p, join - 0.6).speed)
  expect(at(p, join).speed).toBeLessThan(at(p, join + 0.6).speed)
  expect(at(p, 0.6).speed).toBeGreaterThan(at(p, 0.2).speed)
  expect(at(p, finish(p))).toMatchObject({ x: 15, y: 15, speed: 0, action: null })
})

it('honors an earliest time even when removing the stop would make a join early', () => {
  const stop = finish(play(stem))
  const crossing = steps(play(stem, inside))[0].end
  const requested = (crossing + stop) / 2
  const p = play(stem, { ...inside, at: requested })
  expect(steps(p)[1].begin).toBeCloseTo(requested)
  expect(at(p, requested).speed).toBeGreaterThan(0)
  expect(checkPlay(p)).toEqual([])
  const late = play(stem, { ...inside, at: 0.1 })
  expect(checkPlay(late)[0].code).toBe('starts-late')
  expect(steps(late)[1].begin).toBe(crossing)
})

it('stops exactly at the vertex across a gap or wait', () => {
  for (const p of [play(stem, { ...inside, at: 6 }), play(stem, wait(1), inside)]) {
    const first = steps(p)[0]
    expect(at(p, first.end + 0.4)).toMatchObject({ speed: 0, x: 0, y: 15, facing: 0 })
    expect(pathOf(p, 'x').at(-1)?.points[0]).toMatchObject({ x: 0, y: 15 })
  }
})

it('obeys geometry, acceleration, braking and neck limits throughout a cut', () => {
  const p = play(dig)
  let previous = at(p, 0)
  let head = Infinity, body = Infinity
  for (let t = DT; t <= finish(p); t += DT) {
    const s = at(p, t)
    expect(Math.min(Math.abs(s.x), Math.abs(15 - s.y))).toBeLessThanOrEqual(CUT_RADIUS)
    expect(Math.abs(s.looking - s.facing)).toBeLessThanOrEqual(NECK + 1e-9)
    expect(s.speed - previous.speed).toBeLessThanOrEqual(BODIES.WR.accel * DT + 1e-9)
    expect(previous.speed - s.speed).toBeLessThanOrEqual(BODIES.WR.brake * DT + 1e-9)
    expect(Math.hypot(s.x - previous.x, s.y - previous.y)).toBeLessThanOrEqual(BODIES.WR.top * DT + 1e-9)
    if (s.looking >= Math.PI / 2 - 0.01) head = Math.min(head, t)
    if (s.facing >= Math.PI / 2 - 0.01) body = Math.min(body, t)
    previous = s
  }
  expect(body).toBeLessThan(finish(p))
  expect(head).toBeLessThan(body)
  for (const { x, y, t } of pathOf(p, 'x')[0].points) {
    expect(at(p, t)).toMatchObject({ x, y })
  }
})

function peak(p: Play, index: number) {
  const piece = pathOf(p, 'x').find(piece => piece.action === index)!
  return Math.max(...piece.points.map(q => at(p, q.t).speed))
}

it.each([
  ['dig', dig],
  ['90-degree out', run(point(0, 10), point(-12, 10))],
  ['45-degree break', run(point(0, 15), point(12, 27))],
  ['60-yard go', run(point(0, 60))],
] as const)('accelerates and stops on a %s, losing at least 1 yd/s at a cut', (_, route) => {
  const p = play(route)
  expect(at(p, 0).speed).toBe(0)
  expect(at(p, 0.5).speed).toBeGreaterThan(1)
  expect(peak(p, 0)).toBeLessThanOrEqual(BODIES.WR.top)
  if (route.path.length > 1) {
    const cut = momentOf(p, 'x')
    const speed = at(p, cut).speed
    expect(at(p, cut - 0.6).speed - speed).toBeGreaterThanOrEqual(1)
    expect(at(p, cut + 0.6).speed - speed).toBeGreaterThanOrEqual(1)
  } else {
    expect(at(p, 3).speed).toBeCloseTo(BODIES.WR.top)
    expect(at(p, 5).speed).toBeCloseTo(BODIES.WR.top)
  }
  expect(at(p, finish(p) - 0.5).speed).toBeGreaterThan(1)
  expect(at(p, finish(p)).speed).toBe(0)
})

it('respects both role and pace on a long straight', () => {
  const long = run(point(0, 60))
  const p = play(long)
  const slow = play({ ...long, speed: 4 })
  expect(finish(slow)).toBeGreaterThan(finish(p))
  expect(at(slow, 4).speed).toBeLessThanOrEqual(4)
  const line = play({ ...long, speed: 11 })
  line.players[0].role = 'OL'
  expect(at(line, 3).speed).toBeLessThanOrEqual(BODIES.OL.top)
  expect(finish(line)).toBeGreaterThan(finish(p))
})

it('traces loops, repeats, tiny paths and full reversals without nonfinite states', () => {
  const o = point(0, 0), a = point(0, 3), b = point(2, 3)
  for (const path of [[o, o], [point(0, 0.001)], [a, a, o], [a, b, o, a], [a, point(0.001, 0)]]) {
    const p = play(run(...path))
    expect(at(p, finish(p))).toMatchObject({ ...path.at(-1), speed: 0 })
    for (const { t } of pathOf(p, 'x')[0].points) {
      const { x, y, facing, looking, speed } = at(p, t)
      expect([t, x, y, facing, looking, speed].every(Number.isFinite)).toBe(true)
    }
  }
})

it('holds the final direction, including on a backpedal and defense', () => {
  const p = play({ ...run(point(0, -5)), backpedal: true })
  expect(at(p, 3).facing).toBeCloseTo(0)
  const d = play()
  Object.assign(d.players[0], { team: 'defense', role: 'CB' })
  expect(at(d, 0).facing).toBe(Math.PI)
  expect(momentOf(d, 'x')).toBe(0)
  expect(checkPlay(d)).toEqual([])
  expect(at(play(inside), 10).facing).toBeCloseTo(Math.PI / 4)
})

it('clamps overlong movement and reports the responsible step', () => {
  const p = play({ ...run(point(0, 70)), speed: 1 })
  expect(eventsOf(p).end).toBe(MAX_TIME)
  expect(checkPlay(p)).toMatchObject([{ code: 'too-long', player: 'x', where: ['players', 0, 'actions', 0] }])
  const { x, y } = at(p, 99)
  expect(y).toBeLessThan(21)
  expect(pathOf(p, 'x')[0].points.at(-1)).toEqual({ x, y, t: MAX_TIME })
})

it('distinguishes a missing job from an intentional hold and supports reserved JS property names', () => {
  const p = play()
  p.players.push({ ...p.players[0], id: '__proto__', label: 'Z', actions: null })
  expect(checkPlay(p).map(problem => problem.code).sort()).toEqual(['no-actions', 'overlap-start'])
  expect(stateAt(p, 1).__proto__).toEqual(at(p, 1))
  expect(eventsOf(p).actions.__proto__).toEqual([])
})

function roster(count: number) {
  const p = play(dig, { do: 'wait', at: 6, for: 1 })
  p.players = Array.from({ length: count }, (_, i) => ({
    ...p.players[0], id: String(i), start: point(-i / 2, 0),
    actions: [run(point(-i / 2, 15), point(10 - i / 2, 15)), { do: 'wait', at: 6, for: 1 }],
  }))
  return p
}

it.each([1, 10, 22, 30])('is deterministic for %i players, fresh copies and out-of-order seeks', count => {
  const p = roster(count)
  const state = stateAt(p, 2.2)
  expect(Object.keys(state)).toHaveLength(count)
  stateAt(p, 7)
  eventsOf(p).actions['0'].length = 0
  pathOf(p, '0')[0].points[0].x = 99
  expect(stateAt(p, 2.2)).toStrictEqual(state)
  expect(stateAt(structuredClone(p), 2.2)).toStrictEqual(state)
  expect(eventsOf(p)).toStrictEqual(eventsOf(structuredClone(p)))
})


it('brakes into a slower joined run and stops at the end', () => {
  const p = play(stem, { ...run(point(0, 35)), speed: 3 })
  const join = steps(p)[1].begin
  expect(at(p, join - 1).speed).toBeGreaterThan(3)
  expect(at(p, join).speed).toBeGreaterThan(0)
  for (let t = join; t + 0.5 < finish(p); t += 0.1) {
    expect(at(p, t).speed).toBeLessThanOrEqual(3)
  }
  expect(at(p, join).speed).toBeCloseTo(3)
  expect(at(p, finish(p)).speed).toBe(0)
})

it('clips settling and reports only the first overrun per player', () => {
  for (const duration of [19, 19.5, 20]) {
    const p = play(wait(duration))
    expect(checkPlay(p)).toEqual([])
    expect(eventsOf(p).end).toBe(MAX_TIME)
  }
  const p = play(wait(20), stem, wait(1), inside)
  expect(checkPlay(p)).toEqual([{
    level: 'error', player: 'x', where: ['players', 0, 'actions', 1], code: 'too-long',
    message: 'X is still running at 20 s, the longest a play can last.',
  }])
})

it('counts a 45 degree cut but preserves a shallower authored vertex', () => {
  const p = play(run(point(0, 5), point(5, 10)))
  expect(momentOf(p, 'x')).toBeGreaterThan(0)
  const shallow = play(run(point(0, 5), point(1, 10)))
  expect(momentOf(shallow, 'x')).toBe(0)
  expect(pathOf(shallow, 'x')[0].points.some(q => q.x === 0 && q.y === 5)).toBe(true)
})

it('does not use route labels or raw strokes to choose movement', () => {
  const p = play({ ...dig, route: { name: 'go' }, stroke: { points: [[0, 0, 0], [12, 0, 1]] } })
  expect(pathOf(p, 'x')).toStrictEqual(pathOf(play(dig), 'x'))
})

it('keeps the first pace and direction through a repeated join point', () => {
  const p = play(stem, run(point(0, 15)), run(point(0, 15), point(0, 25)))
  const join = steps(p)[0].end
  expect(steps(p)[1].end).toBe(join)
  expect(at(p, join)).toMatchObject({ action: 2, y: 15, facing: 0 })
  expect(at(p, join).speed).toBeGreaterThan(0)
})

it('keeps cached results independent of output edits and immutable body limits', () => {
  const p = play(dig)
  const result = at(p, 1)
  const expected = { ...result }
  result.y = 100
  expect(at(p, 1)).toEqual(expected)
  expect(Object.isFrozen(BODIES)).toBe(true)
  expect(Object.values(BODIES).every(Object.isFrozen)).toBe(true)
})


it('does not slow an unconstrained third run after a timed join', () => {
  const far = run(point(15, 40))
  const free = play(stem, inside, far)
  const requested = (steps(free)[0].end + finish(play(stem))) / 2
  const timed = play(stem, { ...inside, at: requested }, far)
  expect(steps(timed)[1].begin).toBeCloseTo(requested)
  expect(peak(timed, 2)).toBeCloseTo(peak(free, 2), 6)
  expect(peak(timed, 2)).toBeCloseTo(BODIES.WR.top)
  expect(at(timed, requested).speed).toBeCloseTo(at(timed, requested - 1e-6).speed, 4)
})

function arc(radius: number, count: number, sweep: number, y = 0) {
  return Array.from({ length: count }, (_, i) => {
    const theta = sweep * (i + 1) / count
    return point(radius * (1 - Math.cos(theta)), y + radius * Math.sin(theta))
  })
}

it('uses the authored radius for sparse and dense semicircles', () => {
  const expected = Math.min(BODIES.WR.top, Math.sqrt(BODIES.WR.grip * 5))
  const speeds = [10, 160].map(n => peak(play(run(...arc(5, n, Math.PI))), 0))
  for (const speed of speeds) expect(Math.abs(speed / expected - 1)).toBeLessThan(0.05)
  expect(Math.abs(speeds[0] / speeds[1] - 1)).toBeLessThan(0.05)
})

it('finds a sharp cut spread across a dense two-yard bend but ignores wide arcs', () => {
  const p = play(run(point(0, 12), ...arc(1, 80, Math.PI / 2, 12), point(12, 13)))
  const cut = momentOf(p, 'x')
  expect(cut).toBeGreaterThan(0)
  expect(at(p, cut).y).toBeGreaterThan(12)
  expect(at(p, cut).x).toBeLessThan(1)
  expect(at(p, cut - 0.8).speed - at(p, cut).speed).toBeGreaterThanOrEqual(1)
  expect(momentOf(play(run(...arc(5, 160, Math.PI))), 'x')).toBe(0)
})

it.each([NaN, Infinity, -Infinity])('maps non-finite time %s to the pre-snap start', t => {
  const p = play({ ...stem, at: -2 })
  expect(stateAt(p, t)).toStrictEqual(stateAt(p, -2))
})

it('normalizes both angles after interpolation across the negative pi boundary', () => {
  const p = play(run(point(0, -10), point(-10, -10)))
  p.players[0].start.facing = -Math.PI
  expect(at(p, 0)).toMatchObject({ facing: Math.PI, looking: Math.PI })
  for (let t = 0; t < finish(p); t += DT / 2) {
    const { facing, looking } = at(p, t)
    for (const a of [facing, looking]) {
      expect(a).toBeGreaterThan(-Math.PI)
      expect(a).toBeLessThanOrEqual(Math.PI)
    }
  }
  expect(at(p, finish(p)).facing).toBeCloseTo(-Math.PI / 2)
})

it.each([1, 2, 4])('slows through a cut even when pace is below the grip limit at %i yd/s', speed => {
  const p = play({ ...run(point(0, 5), point(5, 5)), speed })
  const cut = momentOf(p, 'x')
  expect(at(p, cut - 1).speed - at(p, cut).speed).toBeGreaterThanOrEqual(1)
  expect(at(p, cut + 1).speed - at(p, cut).speed).toBeGreaterThanOrEqual(1)
  expect(at(p, finish(p))).toMatchObject({ x: 5, y: 5, speed: 0 })
})

it('extends playback to include an open action starting after the minimum duration', () => {
  const p = play({ do: 'block', at: 5 })
  expect(eventsOf(p).end).toBe(6)
  expect(steps(p)).toEqual([{ index: 0, do: 'block', begin: 5, end: 6 }])
  expect(at(p, 4).action).toBeNull()
  expect(at(p, 5).action).toBe(0)
  expect(checkPlay(p)).toEqual([])
})

it('preserves an invalid open start without giving it negative duration', () => {
  const p = play({ do: 'block', at: 30 })
  expect(eventsOf(p).end).toBe(MAX_TIME)
  expect(steps(p)).toEqual([{ index: 0, do: 'block', begin: 30, end: 30 }])
  expect(at(p, 30).action).toBeNull()
  expect(checkPlay(p)).toEqual([{
    code: 'too-long', level: 'error', player: 'x', where: ['players', 0, 'actions', 0],
    message: 'X starts after 20 s, the longest a play can last.',
  }])
})

it('uses the actual open start after sequencing and settles only up to the limit', () => {
  const p = play(wait(20), { do: 'follow', target: 'ball' })
  expect(steps(p)[1]).toMatchObject({ begin: 20, end: 20 })
  expect(eventsOf(p).end).toBe(20)
  expect(checkPlay(p)).toEqual([])
})

it.each([0.5, 1])('brakes below the actual peak on a %i yard approach', length => {
  const p = play(run(point(0, length), point(10, length)))
  const cut = momentOf(p, 'x')
  const approach = pathOf(p, 'x')[0].points.filter(q => q.t < cut)
  const fastest = Math.max(...approach.map(q => at(p, q.t).speed))
  expect(at(p, cut).speed).toBeLessThan(fastest)
})

it('briefly stops at every sharp cut at one yard per second', () => {
  const p = play(...[run(point(0, 3)), run(point(3, 6)), run(point(6, 3))]
    .map(action => ({ ...action, speed: 1 })))
  for (const { end } of steps(p).slice(0, 2)) {
    expect(at(p, end - DT).speed).toBeGreaterThan(0)
    expect(at(p, end).speed).toBe(0)
    expect(at(p, end + DT).speed).toBeGreaterThan(0)
  }
})
