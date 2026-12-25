import { describe, expect, it } from 'vitest'
import {
  BODIES, eventsOf, parsePlay, readStroke, setDepth, stateAt, STROKE_TOLERANCE, suggested,
  type Play, type Route, type RouteName, type Stroke, type Team, type Vec,
} from '..'
import { toLine } from './geometry'

// Every stroke in this file is SYNTHETIC: drawn by code along a template, with seeded finger wobble.
// None of them were drawn by a person. T19 measures readStroke on real strokes.

/** A small deterministic generator, so the same wobble every run. */
function wobble(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 2 ** 32 - 0.5
  }
}

/** Draws along `corners` every `spacing` yards with up to ±`noise` yards of wobble, 100 samples a second. */
function draw(corners: Vec[], { spacing = 0.15, noise = 0.05, seed = 7 } = {}): Stroke {
  const shake = wobble(seed)
  const points: [number, number, number][] = []
  for (let i = 1; i < corners.length; i++) {
    const [a, b] = [corners[i - 1], corners[i]]
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / spacing))
    for (let k = i === 1 ? 0 : 1; k <= steps; k++) {
      const u = k / steps
      points.push([a.x + (b.x - a.x) * u + shake() * 2 * noise, a.y + (b.y - a.y) * u + shake() * 2 * noise, points.length / 100])
    }
  }
  return { points }
}

const left = { x: -18, y: -1 }
const right = { x: 18, y: -1 }
const p = (x: number, y: number): Vec => ({ x, y })

/** A route template in (outside, upfield) yards from where he lines up, placed on one side of the ball. */
function place(template: [number, number][], at: Vec): Vec[] {
  const outside = at.x >= 0 ? 1 : -1
  return template.map(([u, v]) => p(at.x + u * outside, at.y + v))
}

/** One template per RouteName, with the depth each should report (yards past the line, which is at y = 0). */
const ROUTES: Record<RouteName, { shape: [number, number][]; depth?: number }> = {
  go: { shape: [[0, 0], [0, 20]] },
  flat: { shape: [[0, 0], [6, 1.5]] },
  drag: { shape: [[0, 0], [-12, 2]] },
  slant: { shape: [[0, 0], [0, 2], [-5, 7]], depth: 1 },
  out: { shape: [[0, 0], [0, 10], [6, 10]], depth: 9 },
  in: { shape: [[0, 0], [0, 12], [-10, 12]], depth: 11 },
  curl: { shape: [[0, 0], [0, 12], [-1, 10]], depth: 11 },
  comeback: { shape: [[0, 0], [0, 15], [2, 12.5]], depth: 14 },
  corner: { shape: [[0, 0], [0, 10], [7, 17]], depth: 9 },
  post: { shape: [[0, 0], [0, 10], [-7, 17]], depth: 9 },
  wheel: { shape: [[0, 0], [4, 2], [5, 4], [5, 18]] },
}

/**
 * The two-way tolerance from spec §7, checked between the two lines. When the stroke attaches, its first point
 * is moved onto the player and the path is read as starting from him, as the spec allows.
 */
function deviation(stroke: Stroke, path: Vec[], at: Vec, attached: boolean): number {
  const drawn = stroke.points.map(([x, y]) => p(x, y))
  const from = attached ? [at, ...drawn.slice(1)] : drawn
  const to = attached ? [at, ...path] : path
  // Dense samples along each line, so the check covers the segments, not only their ends.
  const dense = (line: Vec[]) => line.flatMap((a, i) => {
    if (i === 0) return [a]
    const b = line[i - 1]
    return Array.from({ length: 20 }, (_, k) => p(b.x + (a.x - b.x) * ((k + 1) / 20), b.y + (a.y - b.y) * ((k + 1) / 20)))
  })
  return Math.max(...dense(to).map(q => toLine(q, from)), ...dense(from).map(q => toLine(q, to)))
}

function read(stroke: Stroke, at: Vec, team: Team = 'offense') {
  const result = readStroke(stroke, { at, team })
  expect(result).not.toBeNull()
  const attached = Math.hypot(stroke.points[0][0] - at.x, stroke.points[0][1] - at.y) <= 1.5
  expect(deviation(stroke, result!.path, at, attached)).toBeLessThanOrEqual(STROKE_TOLERANCE)
  return result!
}

describe('readStroke (synthetic strokes)', () => {
  for (const [name, { shape, depth }] of Object.entries(ROUTES) as [RouteName, (typeof ROUTES)[RouteName]][]) {
    for (const [side, at] of [['left', left], ['right', right]] as const) {
      it(`names a ${name} drawn on the ${side}, within tolerance`, () => {
        const { route } = read(draw(place(shape, at)), at)
        const expected: Route = depth === undefined ? { name } : { name, depth }
        expect(route).toEqual(expected)
      })
    }
  }

  it('names routes for a slot receiver close to the ball and a player lined up on it', () => {
    expect(read(draw(place(ROUTES.out.shape, p(-6, -1))), p(-6, -1)).route?.name).toBe('out')
    expect(read(draw(place(ROUTES.in.shape, p(0, -1))), p(0, -1)).route?.name).toBe('in')
  })

  it('reads the same stroke the same way every time', () => {
    const stroke = draw(place(ROUTES.corner.shape, left), { seed: 99 })
    expect(readStroke(stroke, { at: left, team: 'offense' })).toEqual(readStroke(stroke, { at: left, team: 'offense' }))
  })

  it('treats a stroke under a yard long as a tap', () => {
    expect(readStroke({ points: [[1, 1, 0], [1, 1, 0.1]] }, { at: p(1, 1), team: 'offense' })).toBeNull()
    expect(readStroke(draw([p(0, 0), p(0.9, 0)], { noise: 0 }), { at: p(0, 0), team: 'offense' })).toBeNull()
  })

  it('never names a defender’s stroke, but still gives him the path', () => {
    const at = p(10, 6)
    for (const { shape } of Object.values(ROUTES)) {
      const stroke = draw(place(shape, at))
      const result = read(stroke, at, 'defense')
      expect(result.route).toBeNull()
      expect(result.path).toEqual(readStroke(stroke, { at, team: 'offense' })!.path)
    }
  })

  it('keeps the shape of a zigzag and a loop, and names neither', () => {
    const at = p(-10, -1)
    const zigzag = [p(-10, -1), p(-7, 3), p(-10, 7), p(-7, 11), p(-10, 15), p(-7, 19)]
    const loop = [p(-10, -1), p(-10, 8), p(-6, 12), p(-2, 8), p(-6, 4), p(-10, 8), p(-10, 16)]
    for (const corners of [zigzag, loop]) {
      const { path, route } = read(draw(corners), at)
      expect(route).toBeNull()
      // Every corner he drew is still there, to within the tolerance.
      for (const corner of corners.slice(1)) expect(toLine(corner, [at, ...path])).toBeLessThanOrEqual(STROKE_TOLERANCE)
    }
  })

  it('follows smooth curves within the tolerance, without naming them', () => {
    // Curves have no corners to keep, so these are the strokes a loose fit would cut across.
    const at = p(-12, -1)
    const arc = Array.from({ length: 41 }, (_, i) => p(-12 + 6 - 6 * Math.cos((i / 40) * Math.PI), -1 + 6 * Math.sin((i / 40) * Math.PI)))
    const bend = Array.from({ length: 61 }, (_, i) => p(-12 + 4 * Math.sin((i / 60) * 3 * Math.PI), -1 + (i / 60) * 24))
    for (const curve of [arc, bend]) {
      const { path, route } = read(draw(curve, { noise: 0.03 }), at)
      expect(route).toBeNull()
      expect(path.length).toBeGreaterThan(4)
    }
  })

  it('starts from the player when the stroke begins close to him, and not otherwise', () => {
    const near = read(draw([p(1, 0), p(1, 10)]), p(0, 0))
    expect(near.path[0]).not.toEqual(p(0, 0))
    expect(near.path.at(-1)!.y).toBeCloseTo(10, 0)
    const far = draw([p(3, 0), p(3, 10)], { noise: 0 })
    expect(read(far, p(0, 0)).path[0]).toEqual(p(3, 0))
  })

  it('brings points beyond the edge of the field back onto it', () => {
    const { path } = readStroke(draw([p(20, 0), p(30, 0)], { noise: 0 }), { at: p(20, 0), team: 'offense' })!
    expect(path.at(-1)).toEqual(p(26.67, 0))
  })

  it('cleans a jittery straight stroke so he runs it at top speed', () => {
    // The T3 review case: about 100 points along a straight line with ±0.05 yards of wobble.
    const at = p(0, 0)
    const stroke = draw([at, p(0, 15)], { noise: 0.05, seed: 3 })
    expect(stroke.points.length).toBeGreaterThanOrEqual(100)
    const { path } = read(stroke, at)
    const peak = (route: Vec[]) => {
      const play: Play = { version: 1, id: 'jitter', name: 'Jitter', players: [
        { id: 'x', team: 'offense', label: 'X', role: 'WR', start: at, actions: [{ do: 'run', path: route }] },
      ] }
      const { end } = eventsOf(play)
      let top = 0
      for (let t = 0; t <= end; t += 1 / 60) top = Math.max(top, stateAt(play, t).x.speed)
      return top
    }
    const raw = stroke.points.slice(1, 201).map(([x, y]) => p(x, y))
    expect(path.length).toBeLessThan(5)
    expect(peak(path)).toBeGreaterThan(0.95 * BODIES.WR.top)
    // Without cleaning, the wobble slows him well below top speed.
    expect(peak(raw)).toBeLessThan(0.8 * BODIES.WR.top)
  })

  it('fits a 2,000-sample scribble into a valid path', () => {
    const shake = wobble(5)
    const points: [number, number, number][] = Array.from({ length: 2000 }, (_, i) => [
      -5 + Math.sin(i / 9) * 6 + shake() * 0.1, -1 + i / 100 + shake() * 0.1, i / 100,
    ])
    const at = p(-5, -1)
    const { path } = read({ points }, at)
    expect(path.length).toBeLessThanOrEqual(200)
  })
})

/** A play with one receiver whose run came from a stroke, named and at a given depth. */
function named(stroke: Stroke, at: Vec): Play {
  const { path, route } = readStroke(stroke, { at, team: 'offense' })!
  const parsed = parsePlay({ version: 1, id: 'depth', name: 'Depth', players: [
    { id: 'x', team: 'offense', label: 'X', role: 'WR', start: at, actions: [{ do: 'run', path, stroke, route }] },
  ] })
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.problems))
  return parsed.play
}

function frozen<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const inner of Object.values(value)) frozen(inner)
    Object.freeze(value)
  }
  return value
}

describe('setDepth', () => {
  for (const name of ['in', 'out', 'post', 'corner', 'curl', 'comeback'] as const) {
    for (const [side, at] of [['left', left], ['right', right]] as const) {
      it(`moves the break of a ${name} on the ${side} and keeps the rest of its shape`, () => {
        const play = frozen(named(draw(place(ROUTES[name].shape, at)), at))
        const before = play.players[0].actions![0]
        if (before.do !== 'run') throw new Error('not a run')
        const next = setDepth(play, 'x', 0, 15)
        const after = next.players[0].actions![0]
        if (after.do !== 'run') throw new Error('not a run')

        expect(after.route).toEqual({ name, depth: 15 })
        expect(after.stroke).toBe(before.stroke)
        const corner = after.path.findIndex(q => q.y === 15)
        expect(corner).toBeGreaterThanOrEqual(0)
        // After the break: every point moved straight upfield by the same amount, so the shape is unchanged.
        const shift = 15 - before.path[corner].y
        after.path.slice(corner).forEach((q, i) => {
          expect(q.x).toBe(before.path[corner + i].x)
          expect(q.y).toBeCloseTo(before.path[corner + i].y + shift, 9)
        })
        expect(parsePlay(next).ok).toBe(true)
      })
    }
  }

  it('stretches the stem’s own points evenly', () => {
    const play = frozen<Play>({ version: 1, id: 'stem', name: 'Stem', players: [
      { id: 'x', team: 'offense', label: 'X', role: 'WR', start: p(0, -1), actions: [
        { do: 'run', path: [p(0, 4), p(0, 9), p(8, 9)], route: { name: 'out', depth: 9 } },
      ] },
    ] })
    const run = setDepth(play, 'x', 0, 14).players[0].actions![0]
    expect(run.do === 'run' && run.path).toEqual([p(0, 6.5), p(0, 14), p(8, 14)])
  })

  it('starts the stem where his earlier run ended', () => {
    const play: Play = { version: 1, id: 'two', name: 'Two', players: [
      { id: 'x', team: 'offense', label: 'X', role: 'WR', start: p(0, -1), actions: [
        { do: 'run', path: [p(3, 1)] },
        { do: 'run', path: [p(3, 5), p(3, 11), p(-5, 11)], route: { name: 'in', depth: 11 } },
      ] },
    ] }
    const run = setDepth(play, 'x', 1, 6).players[0].actions![1]
    expect(run.do === 'run' && run.path).toEqual([p(3, 3), p(3, 6), p(-5, 6)])
  })

  it('refuses a step that is not a run with a route depth', () => {
    const play: Play = { version: 1, id: 'bad', name: 'Bad', players: [
      { id: 'x', team: 'offense', label: 'X', role: 'WR', start: p(0, 0), actions: [
        { do: 'wait', for: 1 }, { do: 'run', path: [p(0, 10)], route: { name: 'go' } }, { do: 'run', path: [p(0, 20)] },
      ] },
    ] }
    for (const action of [0, 1, 2, 3]) expect(() => setDepth(play, 'x', action, 10)).toThrow(RangeError)
    expect(() => setDepth(play, 'nobody', 1, 10)).toThrow(RangeError)
  })
})

describe('route-depth suggestion', () => {
  const run = (depth: number) => ({ do: 'run' as const, path: [p(0, depth), p(-8, depth)], route: { name: 'in' as const, depth } })
  const receiver = (id: string, label: string, ...depths: number[]) => ({
    id, team: 'offense' as const, label, role: 'WR' as const, start: p(0, -1), actions: depths.map(run),
  })

  it('offers the nearest whole yard, and nothing for a whole yard already', () => {
    const play: Play = { version: 1, id: 's', name: 'S', players: [receiver('x', 'X', 14.6)] }
    const [suggestion, ...rest] = suggested(play)
    expect(rest).toEqual([])
    expect(suggestion).toMatchObject({ kind: 'route-depth', player: 'x', message: 'X: break the in at 15 yards, not 14.6.' })
    expect(suggestion.next).toEqual(setDepth(play, 'x', 0, 15))
    expect(suggested({ ...play, players: [receiver('x', 'X', 15)] })).toEqual([])
  })

  it('never applies itself, and lists suggestions by player, then step', () => {
    const play = frozen<Play>({ version: 1, id: 's', name: 'S', players: [
      receiver('z', 'Z', 8.4), receiver('x', 'X', 11.5, 6.2),
    ] })
    const list = suggested(play)
    expect(list.map(s => s.message)).toEqual([
      'Z: break the in at 8 yards, not 8.4.',
      'X: break the in at 12 yards, not 11.5.',
      'X: break the in at 6 yards, not 6.2.',
    ])
    expect(suggested(play)).toEqual(list)
  })
})
