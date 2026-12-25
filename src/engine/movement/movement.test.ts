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

it('keeps accelerating gently on long straights and respects both role and pace', () => {
  const long = run(point(0, 60))
  const p = play(long)
  for (let t = 0; t + 0.5 < finish(p); t += DT) {
    const speeds = [0, 0.25, 0.5].map(offset => at(p, t + offset).speed)
    expect(Math.max(...speeds)).toBeLessThanOrEqual(BODIES.WR.top)
    expect(new Set(speeds).size).toBeGreaterThan(1)
  }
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

it('simulates 22 players for eight seconds under 16 ms on a warm runtime with fresh plays', () => {
  const times: number[] = []
  for (let i = 0; i < 11; i++) {
    const p = roster(22)
    const before = performance.now()
    const end = eventsOf(p).end
    for (let frame = 0; frame < 480; frame++) stateAt(p, frame * DT)
    times.push(performance.now() - before)
    expect(end).toBe(8)
  }
  const median = times.sort((a, b) => a - b)[5]
  console.info('22 players / 8 seconds, median ms', median)
  expect(median).toBeLessThan(16)
})

it('brakes into a slower joined run without cruising at its speed limit', () => {
  const p = play(stem, { ...run(point(0, 35)), speed: 3 })
  const join = steps(p)[1].begin
  expect(at(p, join - 1).speed).toBeGreaterThan(3)
  expect(at(p, join).speed).toBeGreaterThan(0)
  for (let t = join; t + 0.5 < finish(p); t += 0.1) {
    expect(at(p, t).speed).toBeLessThanOrEqual(3)
    expect(at(p, t).speed).not.toBe(at(p, t + 0.5).speed)
  }
})

it('includes settling time in the play budget', () => {
  expect(checkPlay(play(wait(19)))).toEqual([])
  expect(checkPlay(play(wait(19.5)))[0].code).toBe('too-long')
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
