import { expect, it, vi } from 'vitest'
import { angleTo, turn } from './geometry'
import * as interactions from './interactions'
import {
  BODIES, CONTACT_GAP, DT, NECK, REACTION, REACH, ballAt, checkPlay, eventsOf, momentOf, pathOf, stateAt,
  type Action, type Play, type Player,
} from '..'

function player(id: string, x: number, y: number, ...actions: Action[]): Player {
  const defense = id.startsWith('d')
  return { id, label: id, team: defense ? 'defense' : 'offense', role: defense ? 'CB' : 'OL',
    start: { x, y, facing: 0 }, actions }
}

const play = (...players: Player[]): Play => ({ version: 1, id: 'test', name: 'Drill', players })
const guard: Action = { do: 'guard', area: { x: [-4, 4], y: [-3, 3] } }
const rush = (id: string, y: number) => player(id, 0, y, { do: 'run', path: [{ x: 0, y: -10 }] })

it('trails by twelve ticks per link regardless of roster or query order', () => {
  const p = play(player('a', 0, 0, { do: 'run', path: [{ x: 0, y: 20 }] }),
    player('d', 1, 0, { do: 'follow', target: 'a', offset: { x: 1, y: 0 } }),
    player('dd', 2, 0, { do: 'follow', target: 'd', offset: { x: 1, y: 0 } }))
  const q = play(...structuredClone(p.players).reverse())
  expect(REACTION).toBe(0.2)
  expect(stateAt(p, REACTION).d.y).toBe(0)
  expect(stateAt(p, REACTION + DT).d.y).toBeGreaterThan(0)
  for (const t of [2.5, 0.5, 1.3]) {
    const states = stateAt(p, t)
    expect(states).toEqual(stateAt(q, t))
    expect(states.d.x).toBe(1)
    expect(states.d.y).toBeCloseTo(stateAt(p, t - REACTION).a.y, 2)
    expect(states.dd.y).toBeCloseTo(stateAt(p, t - 2 * REACTION).a.y, 2)
  }
})

it('reacts to the snap after the delay and pursues the moving holder', () => {
  const p = play(player('a', 0, -5, { do: 'run', path: [{ x: 15, y: -5 }] }),
    player('d', 0, 0, { do: 'follow', target: 'ball' }))
  p.ball = { events: [{ type: 'snap', to: 'a' }] }
  expect(stateAt(p, 0.2).d.y).toBe(0)
  expect(stateAt(p, 0.3).d.y).toBeLessThan(0)
  expect(stateAt(p, 2).d.x).toBeGreaterThan(2)
})

it('holds until the first arrival, records reciprocal contact, then releases and recovers', () => {
  const p = play(player('a', 0, 0, { do: 'block', for: 1 }), rush('d1', 6), rush('d2', REACH + 0.9))
  const free = play(rush('d2', REACH + 0.9))
  const t = momentOf(p, 'a')
  expect(t).toBeGreaterThan(0.4)
  expect(t).toBe(momentOf(p, 'd2'))
  expect(stateAt(p, t - DT).a).toMatchObject({ x: 0, y: 0, engaged: null, push: 0 })
  expect(stateAt(p, t - DT).d2.y).toBeGreaterThan(REACH)
  const { a, d2 } = stateAt(p, t)
  expect(d2.y).toBeLessThanOrEqual(REACH)
  expect(a.engaged).toBe('d2')
  expect(d2.engaged).toBe('a')
  expect(a.push).toBeGreaterThan(0)
  expect(a.push).toBe(d2.push)
  expect(stateAt(p, 0.9).a.push).toBeCloseTo(1)
  expect(stateAt(p, 0.9).d2.speed).toBeLessThan(stateAt(free, 0.9).d2.speed)
  expect(stateAt(p, 1).d2).toMatchObject({ engaged: null, push: 0 })
  expect(stateAt(p, 1.5).d2.speed).toBeGreaterThan(stateAt(p, 1).d2.speed)
  expect(eventsOf(p).actions.d2[0].end).toBeGreaterThan(eventsOf(free).actions.d2[0].end)
  expect(stateAt(p, 20).d2).toMatchObject({ x: 0, y: -10, speed: 0 })
})

it('targets only the named opponent and releases when separated', () => {
  const p = play(player('a', 0, 0, { do: 'block', target: 'd2' }), player('d1', 0, 2),
    player('d2', 3, 0, { do: 'run', at: 1.5, path: [{ x: 12, y: 0 }] }))
  expect(stateAt(p, 0).a.engaged).toBeNull()
  expect(stateAt(p, 0.5).a.x).toBeGreaterThan(0)
  expect(stateAt(p, 1.4).a.engaged).toBe('d2')
  const released = Array.from({ length: 120 }, (_, i) => stateAt(p, 1.5 + i * DT))
    .find(s => !s.d2.engaged)
  expect(released).toBeDefined()
  expect(released!.d2.x - released!.a.x).toBeGreaterThan(REACH)
})

it('guards the center until inside, ignores teammates and outsiders, and breaks ties by array order', () => {
  const d = player('d', 0, 0, guard)
  const l = player('l', -2, 0), r = player('r', 2, 0)
  expect(stateAt(play(d, player('d2', 1, 0), l, r), 0.5).d.x).toBeLessThan(0)
  expect(stateAt(play(d, r, l), 0.5).d.x).toBeGreaterThan(0)
  expect(stateAt(play(d, l, player('n', 0, 1)), 0.5).d.y).toBeGreaterThan(0)
  const p = play(player('d', 0, -6, guard), player('a', 4.1, 1))
  expect(stateAt(p, 0.5).d.x).toBe(0)
  expect(stateAt(p, 2.9).d.y).toBeCloseTo(0, 2)
})

it('looks at the holder while guarding and the target while following or blocking', () => {
  const p = play(player('d', 0, 0, guard), player('a', 5, 5),
    player('d2', 2, 2, { do: 'follow', target: 'a', offset: { x: -3, y: -3 } }),
    player('d3', 3.1, 4.24, { do: 'block', target: 'a' }))
  p.ball = { events: [{ type: 'snap', to: 'a' }] }
  const { d, d2, d3 } = stateAt(p, 1)
  expect(d.looking).toBeCloseTo(Math.PI / 4)
  expect(d2.looking).toBeCloseTo(Math.PI / 4)
  expect(d3.looking).toBeCloseTo(Math.atan2(1, 0.4))
  expect(d.facing).toBe(0)
})

it('backpedals into a deep third facing the snap and QB, then turns to run at 5.5 yd/s', () => {
  const corner = player('d', -18, 8, { do: 'guard', area: { x: [-26, -10], y: [12, 30] } })
  corner.start.facing = Math.PI
  const p = play(player('qb', 0, -6), corner)
  p.ball = { events: [{ type: 'snap', to: 'qb' }] }
  const snap = stateAt(p, 0.2).d
  expect(snap.facing).toBeCloseTo(angleTo(snap, ballAt(p, 0.2)))
  const slow = stateAt(p, 50 * DT)
  expect(slow.d.y).toBeGreaterThan(corner.start.y)
  expect(slow.d.speed).toBeLessThan(5.5)
  expect(slow.d.facing).toBeCloseTo(angleTo(slow.d, slow.qb))
  const fast = stateAt(p, 51 * DT).d
  expect(fast.speed).toBeGreaterThan(5.5)
  expect(turn(slow.d.facing, fast.facing)).toBeCloseTo(-8 * DT)
  expect(stateAt(p, 1.3).d.facing).toBeCloseTo(0)

  const copy = structuredClone(p)
  let previous = stateAt(p, 0).d
  for (let frame = 1; frame <= 180; frame++) {
    const d = stateAt(p, frame * DT).d
    expect(Math.abs(turn(previous.facing, d.facing))).toBeLessThanOrEqual(8 * DT + 1e-10)
    expect(Math.abs(turn(d.facing, d.looking))).toBeLessThanOrEqual(NECK + 1e-10)
    expect(stateAt(copy, frame * DT).d).toEqual(d)
    previous = d
  }
})

it('keeps a slow coverage drop square to the receiver, then tracks the airborne pass', () => {
  const corner = player('d', 3, 4, { do: 'follow', target: 'x', offset: { x: 3, y: 12 } })
  corner.start.facing = Math.PI
  const p = play(player('qb', 6, -4), player('x', 0, 0, { do: 'run', path: [{ x: 0, y: 20 }] }), corner)
  const { d, x } = stateAt(p, 0.6)
  expect(d.y).toBeGreaterThan(corner.start.y)
  expect(d.speed).toBeLessThan(5.5)
  expect(turn(d.facing, angleTo(d, x))).toBeCloseTo(0)

  const pass: Play = { ...p, ball: { events: [{ type: 'snap', to: 'qb' }, { type: 'throw', to: 'x', at: 0.4 }] } }
  const ball = ballAt(pass, 0.65)
  const cover = stateAt(pass, 0.65).d
  expect(ball.holder).toBeNull()
  expect(turn(cover.facing, angleTo(cover, ball))).toBeCloseTo(0)
})

it('uses the angle to the target for a lateral shuffle and runs toward a target ahead', () => {
  const p = play(player('x', 0, 0),
    player('d', 2, 6, { do: 'follow', target: 'x', offset: { x: 10, y: 6 } }),
    player('d2', 0, -6, { do: 'follow', target: 'x', offset: { x: 8, y: -6 } }),
    player('d3', -4, -6, { do: 'follow', target: 'x', offset: { x: 4, y: -6 } }))
  const { x, d, d2, d3 } = stateAt(p, 0.55)
  expect(d.facing).toBeCloseTo(angleTo(d, x))
  expect(d2.facing).toBeCloseTo(Math.PI / 2)
  expect(d3.facing).toBeCloseTo(Math.PI / 2)
})

it('stays square through a brief burst above backpedal speed', () => {
  const corner = player('d', 0, 2, { do: 'guard', area: { x: [-2, 2], y: [5, 10] } })
  corner.start.facing = Math.PI
  const p = play(player('qb', 0, -3), corner)
  p.ball = { events: [{ type: 'snap', to: 'qb' }] }
  let fast = 0
  for (let i = 1; i <= 120; i++) {
    const d = stateAt(p, i * DT).d
    if (d.speed >= 5.5) fast++
    expect(Math.abs(d.facing)).toBeCloseTo(Math.PI)
  }
  expect(fast).toBeGreaterThan(0)
  expect(fast * DT).toBeLessThan(0.4)
})

it('faces travel when a targeted blocker backs out of a close start', () => {
  const p = play(player('LG', 0, 0, { do: 'block', target: 'd' }), player('d', 0, 1))
  const { LG } = stateAt(p, 0.45)
  expect(LG.y).toBeLessThan(0)
  expect(LG.speed).toBeGreaterThan(0)
  expect(LG.speed).toBeLessThan(5.5)
  expect(Math.abs(LG.facing)).toBeCloseTo(Math.PI)
})

it('builds the next run from the actual off-grid endpoint and reports a late start', () => {
  const p = play(player('d', 0, 0, { do: 'follow', target: 'a', for: 1.009 },
    { do: 'run', at: 1, path: [{ x: 10, y: 0 }] }), player('a', 8, 0))
  const [follow, run] = pathOf(p, 'd')
  expect(follow.points.at(-1)).toEqual(run.points[0])
  expect(run.points[0].x).toBeGreaterThan(1)
  expect(stateAt(p, 1.009).d.speed).toBe(0)
  expect(checkPlay(p)).toMatchObject([{ code: 'starts-late', player: 'd' }])
})

it('reports leaving the field once with a player and time', () => {
  const p = play(player('d', 26, 0, { do: 'follow', target: 'a', offset: { x: 5, y: 0 } }),
    player('a', 25, 0))
  expect(checkPlay(p)).toMatchObject([{ code: 'leaves-field', player: 'd', message: 'd runs off the field at 0.5 s.' }])
})

it('brakes at arm length and gives one partner the block on a tie', () => {
  const p = play(player('a', 0, 0, { do: 'block', target: 'd' }), player('d', 5, 0))
  const { a, d } = stateAt(p, 2.8)
  expect(a.engaged).toBe('d')
  expect(d.x - a.x).toBeCloseTo(CONTACT_GAP, 2)
  expect(d.x - a.x).toBeLessThanOrEqual(REACH)
  const tied = play(player('a', 0, 0, { do: 'block' }), player('d1', 1, 0), player('d2', -1, 0))
  expect(stateAt(tied, 0).a.engaged).toBe('d1')
  expect(stateAt(tied, 0).d2.engaged).toBeNull()
})

it('keeps an engaged defender steering toward his own target at reduced pace', () => {
  const d = player('d', 0, 0, { do: 'follow', target: 'x' })
  const x = player('x', 10, 0)
  const p = play(d, x, player('a', -CONTACT_GAP, 0, { do: 'block' }))
  const state = stateAt(p, 0.4).d
  expect(state.engaged).toBe('a')
  expect(state.x).toBeGreaterThan(0)
  expect(state.x).toBeLessThan(stateAt(play(d, x), 0.4).d.x)
  expect(state.y).toBe(0)
})

it('extends pursuit through the actual catch and gives throw gaze priority over a follow target', () => {
  const p = play(player('q', 0, -2), player('a', 0, 10, { do: 'follow', target: 'x' }),
    player('x', 15, 10), player('d', 0, -3, { do: 'follow', target: 'ball' }),
    player('d2', 5, 0, { do: 'follow', target: 'x', offset: { x: -10, y: -10 } }))
  p.ball = { events: [{ type: 'snap', to: 'q' }, { type: 'throw', to: 'a', at: 2.5 }] }
  const { end, ball } = eventsOf(p)
  expect(end).toBeCloseTo(ball[1].arrives + 1)
  expect(pathOf(p, 'd')[0].points.at(-1)!.t).toBeCloseTo(end)
  expect(stateAt(p, 2).d2.looking).toBeCloseTo(Math.PI / 4)
  const { a, d2 } = stateAt(p, end - DT)
  expect(d2.looking).toBeCloseTo(Math.atan2(a.x - d2.x, a.y - d2.y))
})

it.each(['head-on', 'offset', 'targeted'])('maintains separation through %s contact', kind => {
  const targeted = kind === 'targeted'
  const x = kind === 'offset' ? 0.8 : 0
  const blocker = player('a', 0, 0, { do: 'block', target: targeted ? 'd' : undefined, for: 5 })
  const defender = targeted ? player('d', 0, 7) :
    player('d', x, 6, { do: 'run', path: [{ x, y: -10 }] })
  const p = play(blocker, defender)
  let count = 0, closest = Infinity, sideways = 0
  for (let i = 0; i < 600; i++) {
    const { a, d } = stateAt(p, i * DT / 2)
    if (!a.engaged) continue
    count++
    closest = Math.min(closest, Math.hypot(d.x - a.x, d.y - a.y))
    sideways = Math.max(sideways, d.x - x)
    if (kind === 'head-on') expect(d.y).toBeGreaterThan(a.y)
  }
  expect(count).toBeGreaterThan(50)
  expect(closest).toBeGreaterThanOrEqual(CONTACT_GAP - 1e-9)
  if (kind === 'offset') expect(sideways).toBeGreaterThan(0.5)
})

it('runs exactly one pursuit replay when the receiver follows his own incoming ball', () => {
  const p = play(player('q', 0, -2), player('a', 4, 12, { do: 'follow', target: 'ball' }))
  p.ball = { events: [{ type: 'snap', to: 'q' }, { type: 'throw', to: 'a', at: 1 }] }
  const passes = vi.spyOn(interactions, 'interact')
  try {
    const { ball } = eventsOf(p)
    expect(ball[1].valid).toBe(true)
    expect(Number.isFinite(stateAt(p, ball[1].arrives).a.y)).toBe(true)
    expect(passes).toHaveBeenCalledTimes(2)
  } finally {
    passes.mockRestore()
  }
})

it('separates an initially overlapping pair without mutating either authored start', () => {
  const p = play(player('a', 0, 0, { do: 'block' }), player('d', 0, 0))
  const before = structuredClone(p)
  const { a, d } = stateAt(p, 0)
  expect(a.engaged).toBe('d')
  expect(Math.hypot(a.x - d.x, a.y - d.y)).toBe(0)
  expect(Math.abs(stateAt(p, 2).a.y)).toBeCloseTo(CONTACT_GAP)
  expect(p).toEqual(before)
})

it('delays the next action until the rusher is released and finishes the run', () => {
  const d = rush('d', 6)
  d.actions!.push({ do: 'wait', for: 1 })
  const p = play(d, player('a', 0, 0, { do: 'block', for: 6 }))
  const [run, wait] = eventsOf(p).actions.d
  expect(run.end).toBeGreaterThan(6)
  expect(wait.begin).toBe(run.end)
  expect(stateAt(p, 5).d.y).toBeGreaterThanOrEqual(CONTACT_GAP)
  expect(stateAt(p, wait.begin).d.y).toBe(-10)
})

it('keeps a close line disengaged before its block and repeats the same trace after the snap', () => {
  const p = play(player('a', 0, -1, { do: 'block', target: 'd', at: 0 }),
    player('d', 0, 1, { do: 'wait', at: -1, for: 1 }, { do: 'follow', target: 'a' }),
    player('b', 2.2, -1))
  const copy = structuredClone(p)
  for (const t of [1, 0.3, 0, -DT, -1]) {
    const state = stateAt(p, t)
    expect(state.a.engaged).toBe(t < 0 ? null : 'd')
    expect(state.d.engaged).toBe(t < 0 ? null : 'a')
    expect(state.b.engaged).toBeNull()
    expect(state).toEqual(stateAt(copy, t))
  }
  expect(pathOf(p, 'd')).toEqual(pathOf(copy, 'd'))
})

it('retains every follow sample when a block extends the original play length', () => {
  const p = play(player('a', 0, 0, { do: 'block', for: 5 }), rush('d', 6),
    player('b', 10, 6, { do: 'follow', target: 'd', offset: { x: 10, y: 0 } }))
  const { end } = eventsOf(p)
  const [{ points }] = pathOf(p, 'b')
  expect(end).toBeGreaterThan(6)
  expect(points.at(-1)!.t).toBe(end)
  for (const i of [1, 120, 360, points.length - 1]) {
    const point = points[i]
    const { b } = stateAt(p, point.t)
    expect(point.x).toBe(10)
    expect(point.y).toBe(b.y)
    expect(Number.isFinite(b.speed + b.facing + b.looking)).toBe(true)
  }
  expect(points[360].y).toBeLessThan(points[120].y)
})

it('keeps every rusher outside every opposing block across a full line', () => {
  const line = [-4.4, -2.2, 0, 2.2, 4.4].map((x, i) =>
    player('o' + i, x, [-1.6, -1.4, -1.2, -1.4, -1.6][i], { do: 'block' }))
  const rushers = [-5.4, -1.2, 1.8, 5].map((x, i) => ({
    ...player('d' + i, x, 1.4, { do: 'run', path: [{ x: x / 2, y: -6 }] }), role: 'DL' as const,
  }))
  const p = play(...line, ...rushers)
  const end = eventsOf(p).end
  let min = Infinity
  for (let i = 0; i * DT <= end; i++) {
    const state = stateAt(p, i * DT)
    for (const ol of line) for (const dl of rushers) {
      const a = state[ol.id], d = state[dl.id]
      min = Math.min(min, Math.hypot(a.x - d.x, a.y - d.y))
    }
  }
  expect(min).toBeLessThanOrEqual(REACH)
  expect(min).toBeGreaterThanOrEqual(CONTACT_GAP - 1e-9)
})

it('sets before the snap and backs off smoothly from a close start with one warning', () => {
  const p = play(player('LG', 0, 0, { do: 'block', at: -1 }), player('d', 0, 1))
  p.players[1].label = 'DT'
  expect(stateAt(p, -DT).LG).toMatchObject({ action: 0, engaged: null, push: 0, y: 0 })
  expect(stateAt(p, 0).LG).toMatchObject({ engaged: 'd', y: 0 })
  let previous = stateAt(p, 0).LG
  for (let i = 1; i <= 120; i++) {
    const current = stateAt(p, i * DT).LG
    expect(Math.hypot(current.x - previous.x, current.y - previous.y)).toBeLessThanOrEqual(BODIES.OL.top * DT + 1e-9)
    expect(current.speed - previous.speed).toBeLessThanOrEqual(BODIES.OL.accel * DT + 1e-9)
    expect(previous.speed - current.speed).toBeLessThanOrEqual(BODIES.OL.brake * DT + 1e-9)
    previous = current
  }
  expect(previous.y).toBeCloseTo(1 - CONTACT_GAP, 3)
  expect(checkPlay(p)).toMatchObject([{ code: 'contact-start', player: 'LG', level: 'warning',
    message: 'LG starts his block too close to DT and backs off.' }])
})

it('shows the nearest member of a double team and leaves non-blocking crossings alone', () => {
  const p = play(player('a', -2.1, 0, { do: 'block' }), player('b', 2, 0, { do: 'block' }), player('d', 0, 0))
  const state = stateAt(p, 0.5)
  expect(state.a.engaged).toBe('d')
  expect(state.b.engaged).toBe('d')
  expect(state.d.engaged).toBe('b')
  const runner = rush('d', 4)
  const crossing = play(runner, player('a', 0, 0), player('b', 10, 0, { do: 'block' }))
  expect(pathOf(crossing, 'd')).toEqual(pathOf(play(runner), 'd'))
})
