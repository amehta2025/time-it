import { describe, expect, it } from 'vitest'
import {
  BODIES, eventsOf, parsePlay, readStroke, setDepth, stateAt, STROKE_TOLERANCE, suggested,
  type Play, type Route, type RouteName, type Stroke, type Team, type Vec,
} from '..'
import { follows, lengthOf, toLine } from './geometry'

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

/** The line through `line`'s points, sampled at least every `step` yards, ends and corners included. */
function dense(line: Vec[], step = 0.05): Vec[] {
  return line.flatMap((q, i) => {
    if (i === 0) return [q]
    const o = line[i - 1]
    const pieces = Math.max(1, Math.ceil(Math.hypot(q.x - o.x, q.y - o.y) / step))
    return Array.from({ length: pieces }, (_, k) => p(o.x + (q.x - o.x) * ((k + 1) / pieces), o.y + (q.y - o.y) * ((k + 1) / pieces)))
  })
}

type Span = [number, number] | null

/** The part of the segment from `u` to `v`, as fractions of it, within `eps` of `c`. */
function near(c: Vec, u: Vec, v: Vec, eps: number): Span {
  const dx = v.x - u.x, dy = v.y - u.y, span = dx * dx + dy * dy
  if (span === 0) return Math.hypot(c.x - u.x, c.y - u.y) <= eps ? [0, 1] : null
  const along = ((c.x - u.x) * dx + (c.y - u.y) * dy) / span
  const off2 = (c.x - u.x - along * dx) ** 2 + (c.y - u.y - along * dy) ** 2
  if (off2 > eps * eps) return null
  const half = Math.sqrt((eps * eps - off2) / span)
  const [lo, hi] = [Math.max(0, along - half), Math.min(1, along + half)]
  return lo <= hi ? [lo, hi] : null
}

const from = (s: Span, low: number): Span => (s && Math.max(s[0], low) <= s[1] ? [Math.max(s[0], low), s[1]] : null)

/**
 * The tolerance from spec §7: whether one can walk both lines from start to end, never stepping back on either, and
 * stay within `eps`. That is a Fréchet distance of at most `eps`. Written independently of the code under test, as
 * the exact decision of Alt and Godau (1995): which parts of the free space, the pairs of points within `eps`, can be
 * reached from the two starts by moving forward on both lines. The free space in each pair of segments is convex,
 * so it is enough to track the reachable part of each cell's edges.
 *
 * The tolerance is inclusive, so by default it allows a nanoyard for rounding: a path exactly 0.5 yards away fits.
 */
function frechetWithin(a: Vec[], b: Vec[], eps = STROKE_TOLERANCE + 1e-9): boolean {
  const [n, m] = [a.length - 1, b.length - 1]
  const close = (u: Vec, v: Vec) => Math.hypot(u.x - v.x, u.y - v.y) <= eps
  if (!close(a[0], b[0]) || !close(a[n], b[m])) return false
  // Reachable parts of the edges at a[i], one per segment of b, starting with a's first point.
  let left: Span[] = []
  let open = true
  for (let j = 0; j < m; j++) {
    const f = near(a[0], b[j], b[j + 1], eps)
    left.push(open && f && f[0] === 0 ? f : null)
    open = left[j] !== null && left[j]![1] === 1
  }
  let top: Span = null
  open = true
  for (let i = 0; i < n; i++) {
    // The reachable part of the edge at b[0], along this segment of a.
    const f = near(b[0], a[i], a[i + 1], eps)
    let bottom: Span = open && f && f[0] === 0 ? f : null
    open = bottom !== null && bottom[1] === 1
    const right: Span[] = []
    for (let j = 0; j < m; j++) {
      const r = near(a[i + 1], b[j], b[j + 1], eps), t = near(b[j + 1], a[i], a[i + 1], eps)
      right.push(r && (bottom ? r : left[j] ? from(r, left[j]![0]) : null))
      bottom = t && (left[j] ? t : bottom ? from(t, bottom[0]) : null)
    }
    left = right
    top = bottom
  }
  return (left[m - 1] !== null && left[m - 1]![1] === 1) || (top !== null && top[1] === 1)
}

/** Whether a path is within the tolerance of its stroke. When the stroke attaches, its first point is moved onto the player. */
function faithful(stroke: Stroke, path: Vec[], at: Vec, attached: boolean): boolean {
  const drawn = stroke.points.map(([x, y]) => p(x, y))
  return attached ? frechetWithin([at, ...drawn.slice(1)], [at, ...path]) : frechetWithin(drawn, path)
}

/** Whether walking `line` passes within the tolerance of each of `waypoints`, in that order. */
function visitsInOrder(line: Vec[], waypoints: Vec[]): boolean {
  const walk = dense(line)
  let i = 0
  for (const w of waypoints) {
    while (i < walk.length && Math.hypot(walk[i].x - w.x, walk[i].y - w.y) > STROKE_TOLERANCE) i++
    if (i === walk.length) return false
  }
  return true
}

function read(stroke: Stroke, at: Vec, team: Team = 'offense') {
  const result = readStroke(stroke, { at, team })
  expect(readStroke(stroke, { at, team, attach: 'auto' })).toEqual(result)
  expect(result).not.toBeNull()
  // The attach rule from readStroke: close to him, and not so close to a return that the gesture would collapse.
  const rest = stroke.points.slice(1).map(([x, y]) => p(x, y))
  const attached = Math.hypot(stroke.points[0][0] - at.x, stroke.points[0][1] - at.y) <= 1.5 && lengthOf([at, ...rest]) >= 1
  expect(faithful(stroke, result!.path, at, attached)).toBe(true)
  return result!
}

/** A play with one receiver running `path`, not yet checked. */
const onePlayer = (at: Vec, path: Vec[]) => ({ version: 1, id: 'one', name: 'One', players: [
  { id: 'x', team: 'offense', label: 'X', role: 'WR', start: at, actions: [{ do: 'run', path }] },
] })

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
      // Every corner he drew is still there, to within the tolerance, and he reaches them in the order drawn.
      for (const corner of corners.slice(1)) expect(toLine(corner, [at, ...path])).toBeLessThanOrEqual(STROKE_TOLERANCE)
      expect(visitsInOrder([at, ...path], corners)).toBe(true)
    }
  })

  it('keeps a stroke that doubles back: out to 8 yards, back to 2, on to 12', () => {
    // The review case. Every point of [12 yards straight] is on the drawing, but he would run 12 yards, not 24.
    const at = p(0, 0)
    const corners = [at, p(0, 8), p(0, 2), p(0, 12)]
    const sparse: Stroke = { points: corners.map(({ x, y }, i) => [x, y, i / 10]) }
    expect(read(sparse, at).path).toEqual([p(0, 8), p(0, 2), p(0, 12)])
    for (const stroke of [draw(corners, { noise: 0 }), draw(corners), draw(corners, { seed: 21 })]) {
      const { path, route } = read(stroke, at)
      expect(visitsInOrder([at, ...path], corners)).toBe(true)
      expect(lengthOf([at, ...path])).toBeGreaterThan(23)
      expect(route).toBeNull()
    }
    // The check itself sees order: a straight 12 yards is on the drawing everywhere, yet 3 yards out of step.
    expect(frechetWithin(corners, [at, p(0, 12)], 2.99)).toBe(false)
    expect(frechetWithin(corners, [at, p(0, 12)], 3.01)).toBe(true)
  })

  it('keeps reversals in order: straight back to the start, and the same line run twice', () => {
    const at = p(5, 0)
    const back = [at, p(5, 10), at]
    const twice = [at, p(5, 10), at, p(5, 10)]
    const hook = [at, p(5, 12), p(5.3, 11.6), p(5, 8)]
    for (const corners of [back, twice, hook]) {
      for (const stroke of [draw(corners, { noise: 0 }), draw(corners, { seed: 4 })]) {
        const { path } = read(stroke, at)
        expect(visitsInOrder([at, ...path], corners)).toBe(true)
        expect(lengthOf([at, ...path])).toBeGreaterThan(lengthOf(corners) - 2 * STROKE_TOLERANCE)
      }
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

  it('never clamps: a stroke off the field keeps its path, and parsePlay names the player', () => {
    const at = p(20, 0)
    const { path } = read(draw([at, p(30, 0)], { noise: 0 }), at)
    expect(path.at(-1)).toEqual(p(30, 0))
    const parsed = parsePlay(onePlayer(at, path))
    expect(parsed.ok).toBe(false)
    if (!parsed.ok) expect(parsed.problems.some(problem => problem.player === 'x')).toBe(true)
  })

  it('keeps a short stroke drawn back to the player instead of collapsing it to a tap', () => {
    const at = p(0, 0)
    const stroke: Stroke = { points: [[1.4, 0, 0], [0, 0, 0.1]] }
    const { path } = read(stroke, at)
    expect(path).toEqual([p(1.4, 0), p(0, 0)])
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

  it('fits a dense back-and-forth stroke in 200 points when a line through it stays within tolerance', () => {
    // The second review's case: 300 samples swinging ±0.499 yards. Drawn points alone need 293, but a line down the
    // middle fits, as the reviewer's three points (start, straight up the middle, across to the end) show.
    const points: [number, number, number][] = Array.from({ length: 300 }, (_, i) => [i % 2 ? 0.499 : -0.499, i * 0.1, i / 100])
    // The player stands at (0, 0), so the stroke starts from him.
    const at = p(0, 0)
    const witness = [at, p(0, 29.9), p(0.499, 29.9)]
    expect(frechetWithin([at, ...points.slice(1).map(([x, y]) => p(x, y))], witness)).toBe(true)
    const { path } = read({ points }, at)
    expect(path.length).toBeLessThanOrEqual(witness.length - 1)
    expect(parsePlay(onePlayer(at, path)).ok).toBe(true)
    // And with the player at the stroke's own first point, (-0.499, 0): a short step into the middle, then up it.
    const first = p(-0.499, 0)
    const own = read({ points }, first)
    expect(own.path.length).toBeLessThanOrEqual(3)
    expect(parsePlay(onePlayer(first, own.path)).ok).toBe(true)
  })

  it('counts a path exactly at the tolerance as within it', () => {
    // The third review's cases. The tolerance is inclusive: exactly 0.5 yards fits, and 0.5 + 0.000001 does not.
    const line = [p(0, 0), p(STROKE_TOLERANCE, 1), p(0, 2)]
    expect(follows(p(0, 0), p(0, 2), line, 0, 2, STROKE_TOLERANCE)).toBe(true)
    const past = [p(0, 0), p(STROKE_TOLERANCE + 1e-6, 1), p(0, 2)]
    expect(follows(p(0, 0), p(0, 2), past, 0, 2, STROKE_TOLERANCE)).toBe(false)

    // 300 samples swinging exactly ±0.5 yards: a line straight up the middle fits, at exactly the tolerance.
    const points: [number, number, number][] = Array.from({ length: 300 }, (_, i) => [i % 2 ? 0.5 : -0.5, i / 8, i / 100])
    const at = p(0, 0)
    const witness = [at, p(0, 37.375), p(0.5, 37.375)]
    expect(frechetWithin([at, ...points.slice(1).map(([x, y]) => p(x, y))], witness)).toBe(true)
    const { path } = read({ points }, at)
    expect(path.length).toBeLessThanOrEqual(witness.length - 1)
    expect(parsePlay(onePlayer(at, path)).ok).toBe(true)
    // Just past the tolerance, the same line no longer fits.
    const wider = points.map(([x, y]): Vec => p(x * (1 + 1e-5), y))
    expect(frechetWithin([at, ...wider.slice(1)], witness)).toBe(false)
  })

  it('fits an irregular back-and-forth stroke in 200 points', () => {
    // The second review's seeded case: 450 samples, each 0.49 yards to one side or the other at random.
    let s = 1
    const points: [number, number, number][] = Array.from({ length: 450 }, (_, i) => {
      s = (Math.imul(1664525, s) + 1013904223) >>> 0
      return [s < 2147483648 ? -0.49 : 0.49, i * 0.1, i / 100]
    })
    const at = p(points[0][0], 0)
    const { path } = read({ points }, at)
    expect(path.length).toBeLessThanOrEqual(200)
    expect(parsePlay(onePlayer(at, path)).ok).toBe(true)
  })

  it('fits 2,000 dense back-and-forth samples, and back-and-forth along a curve', () => {
    // The second review's timing case, and the same swing along a bend, where the middle is a curve, not a line.
    const straight: [number, number, number][] = Array.from({ length: 2000 }, (_, i) => [i % 2 ? 0.49 : -0.49, i * 0.03, i / 100])
    const bend: [number, number, number][] = Array.from({ length: 2000 }, (_, i) => [
      Math.sin(i / 200) * 8 + (i % 2 ? 0.45 : -0.45), i * 0.03, i / 100,
    ])
    for (const points of [straight, bend]) {
      const at = p(points[0][0], 0)
      const { path } = read({ points }, at)
      expect(path.length).toBeLessThanOrEqual(200)
      expect(parsePlay(onePlayer(at, path)).ok).toBe(true)
    }
  })

  it('returns a stroke that truly needs more than 200 points within the tolerance, for parsePlay to report', () => {
    // 300 sharp two-yard zigzags: no path within half a yard has fewer corners than that.
    const points: [number, number, number][] = Array.from({ length: 301 }, (_, i) => [i % 2 ? 2 : -2, i * 0.15, i / 100])
    const at = p(-2, 0)
    const { path } = read({ points }, at)
    expect(path.length).toBeGreaterThan(200)
    const parsed = parsePlay(onePlayer(at, path))
    expect(parsed.ok).toBe(false)
    if (!parsed.ok) expect(parsed.problems.some(problem => problem.player === 'x')).toBe(true)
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
        // The break is the point the recognised depth was measured at, and exactly that point lands at 15.
        const corner = before.path.findIndex(q => Math.abs(q.y - before.route!.depth!) <= 0.05)
        expect(corner).toBeGreaterThanOrEqual(0)
        expect(after.path[corner].y).toBeCloseTo(15, 9)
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

  it('moves the break recognition named, not a sharper bend in the stem', () => {
    // The review case: a wobble in the stem at 10 yards is sharper than the corner's break at 12.
    const at = p(10, 0)
    const corners = [at, p(10, 5), p(10.7, 6), p(10, 10), p(10.72, 12), p(12.26, 14), p(17, 17)]
    const play = frozen(named(draw(corners, { noise: 0 }), at))
    const before = play.players[0].actions![0]
    if (before.do !== 'run') throw new Error('not a run')
    expect(before.route).toEqual({ name: 'corner', depth: 12 })
    const corner = before.path.findIndex(q => q.x === 10.72 && q.y === 12)
    expect(corner).toBeGreaterThanOrEqual(0)

    const after = setDepth(play, 'x', 0, 16).players[0].actions![0]
    if (after.do !== 'run') throw new Error('not a run')
    expect(after.path[corner]).toEqual(p(10.72, 16))
    after.path.slice(corner).forEach((q, i) => expect(q).toEqual(p(before.path[corner + i].x, before.path[corner + i].y + 4)))
    // The wobble at 10 yards is part of the stem, so it stretches with it rather than becoming the break.
    const wobble = before.path.findIndex(q => q.x === 10 && q.y === 10)
    expect(after.path[wobble].y).toBeCloseTo(10 * (16 / 12), 9)
  })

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

  it('makes no offer that would leave the field, and never clamps to make one', () => {
    // The review case: a corner breaking at 64.6 ends at the back of the end zone, so 65 would push it past 70.
    const play: Play = { version: 1, id: 'edge', name: 'Edge', players: [
      { id: 'x', team: 'offense', label: 'X', role: 'WR', start: p(10, 0), actions: [
        { do: 'run', path: [p(10, 64.6), p(15, 70)], route: { name: 'corner', depth: 64.6 } },
      ] },
    ] }
    expect(parsePlay(play).ok).toBe(true)
    expect(suggested(play)).toEqual([])
    // The same route lower down is offered, and its offer is a valid play.
    const lower = setDepth(play, 'x', 0, 50.6)
    const [offer] = suggested(lower)
    expect(offer.kind).toBe('route-depth')
    expect(parsePlay(offer.next).ok).toBe(true)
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

it('keeps the original paths and route guesses for every automatic route fixture', () => {
  const results = Object.values(ROUTES).flatMap(({ shape }) => [left, right].map(at => {
    const stroke = draw(place(shape, at))
    const { path, route } = readStroke(stroke, { at, team: 'offense', attach: 'auto' })!
    return { path, route }
  }))
  // Captured from main at b5b3911 before the option was added.
  expect(results).toEqual([
    {path: [{x: -18.016275131935252, y: 18.959622269053945}], route: {name: 'go'}},
    {path: [{x: 17.983724868064748, y: 18.959622269053945}], route: {name: 'go'}},
    {path: [{x: -23.97399946083315, y: 0.471063502994366}], route: {name: 'flat'}},
    {path: [{x: 24.02600053916685, y: 0.471063502994366}], route: {name: 'flat'}},
    {path: [{x: -5.9860566992778335, y: 0.9962413621367887}], route: {name: 'drag'}},
    {path: [{x: 6.0139433007221665, y: 0.9962413621367887}], route: {name: 'drag'}},
    {path: [{x: -18.037793381372467, y: 0.9954777921782807}, {x: -12.954780235001817, y: 5.95294039726723}], route: {name: 'slant', depth: 1}},
    {path: [{x: 17.962206618627533, y: 0.9954777921782807}, {x: 13.045219764998183, y: 5.95294039726723}], route: {name: 'slant', depth: 1}},
    {path: [{x: -18.01280789114535, y: 8.968598085991108}, {x: -23.952517211437225, y: 9.012239249772392}], route: {name: 'out', depth: 9}},
    {path: [{x: 17.98719210885465, y: 8.968598085991108}, {x: 24.047482788562775, y: 9.012239249772392}], route: {name: 'out', depth: 9}},
    {path: [{x: -17.99132224409841, y: 10.96524889136199}, {x: -7.979541590437293, y: 10.957784162065945}], route: {name: 'in', depth: 11}},
    {path: [{x: 18.00867775590159, y: 10.96524889136199}, {x: 8.020458409562707, y: 10.957784162065945}], route: {name: 'in', depth: 11}},
    {path: [{x: -17.99132224409841, y: 10.96524889136199}, {x: -17.025480741076173, y: 8.99306698308792}], route: {name: 'curl', depth: 11}},
    {path: [{x: 18.00867775590159, y: 10.96524889136199}, {x: 16.974519258923827, y: 8.99306698308792}], route: {name: 'curl', depth: 11}},
    {path: [{x: -18.03199087153189, y: 14.018170180008747}, {x: -19.997190661774948, y: 11.537315851566381}], route: {name: 'comeback', depth: 14}},
    {path: [{x: 17.96800912846811, y: 14.018170180008747}, {x: 20.002809338225052, y: 11.537315851566381}], route: {name: 'comeback', depth: 14}},
    {path: [{x: -18.01280789114535, y: 8.968598085991108}, {x: -25.003534000273795, y: 15.991801060433499}], route: {name: 'corner', depth: 9}},
    {path: [{x: 17.98719210885465, y: 8.968598085991108}, {x: 24.996465999726205, y: 15.991801060433499}], route: {name: 'corner', depth: 9}},
    {path: [{x: -18.01280789114535, y: 8.968598085991108}, {x: -11.003534000273794, y: 15.991801060433499}], route: {name: 'post', depth: 9}},
    {path: [{x: 17.98719210885465, y: 8.968598085991108}, {x: 10.996465999726206, y: 15.991801060433499}], route: {name: 'post', depth: 9}},
    {path: [{x: -21.898810235193622, y: 0.8835378034117942}, {x: -23.014773495774715, y: 2.9705523879034446}, {x: -23.046720723807812, y: 17.010810599452817}], route: {name: 'wheel'}},
    {path: [{x: 22.0191641473677, y: 1.0260040196822957}, {x: 23.03708177818917, y: 3.1193832913309616}, {x: 22.953279276192188, y: 17.010810599452817}], route: {name: 'wheel'}},
  ])
})

it.each([
  ['auto', 2.5, true], ['never', 1, true], ['auto', 1, false],
] as const)('%s attachment at %s yd respects the drawn start and keeps the raw samples', (attach, x, keep) => {
  const at = p(0, 0)
  const stroke: Stroke = { points: [[x, 0, 0], [0, 5, 0.4], [0, 10, 1]] }
  const before = structuredClone(stroke)
  const result = readStroke(stroke, { at, team: 'offense', attach })
  expect(result?.path).toEqual(keep ? [p(x, 0), p(0, 5), p(0, 10)] : [p(0, 10)])
  expect(parsePlay(onePlayer(at, result!.path)).ok).toBe(true)
  expect(stroke).toEqual(before)
})

it.each(['go', 'out', 'in'] as const)('translates every dense %s sample before recognition', name => {
  const at = p(-10, -1)
  const origin = draw(place(ROUTES[name].shape, at), { noise: 0 })
  const reference = readStroke(origin, { at, team: 'offense' })!
  expect(reference.route?.name).toBe(name)
  for (const x of [2.5, 4, 4.001, 15]) {
    const stroke: Stroke = { points: origin.points.map(([u, v, t]) => [u + x, v, t]) }
    const raw = structuredClone(stroke)
    const read = readStroke(stroke, { at, team: 'offense', attach: 'always' })!
    if (x <= 4) {
      expect(read).toEqual({ ...reference, shift: p(-x, 0), reached: true })
    } else {
      expect(read).toEqual(readStroke(stroke, { at, team: 'offense', attach: 'never' }))
      expect(read).toMatchObject({ reached: false, shift: p(0, 0) })
      expect(read.path[0]).toEqual(p(at.x + x, at.y))
    }
    expect(parsePlay(onePlayer(at, read.path)).ok).toBe(true)
    expect(stroke).toEqual(raw)
  }
})

it('applies the same translation to the end even when drawn back to the player', () => {
  const from = { at: p(0, 0), team: 'offense', attach: 'always' } as const
  expect(readStroke({ points: [[2.5, 0, 0], [0, 0, 1]] }, from)?.path).toEqual([p(-2.5, 0)])
  expect(readStroke({ points: [[2.5, 0, 0], [2, 0, 1]] }, from)).toBeNull()
  expect(() => readStroke({ points: [] }, { ...from, attach: 'sometimes' as 'auto' })).toThrow(RangeError)
})

describe('pen handle reach in yards', () => {
  const from = { at: p(0, 0), team: 'offense', attach: 'always' } as const
  const stroke: Stroke = { points: [[5.6, 0, 0], [5.6, 5, 0.5], [5.6, 10, 1]] }

  it('translates a phone handle only with sufficient reach', () => {
    const original = structuredClone(stroke)
    const kept = readStroke(stroke, from)
    expect(kept).toMatchObject({ reached: false, shift: p(0, 0), path: [p(5.6, 0), p(5.6, 10)] })
    expect(readStroke(stroke, { ...from, reach: 4 })).toEqual(kept)
    const shifted = readStroke(stroke, { ...from, reach: 7 })
    expect(shifted).toMatchObject({ reached: true, shift: p(-5.6, 0), path: [p(0, 10)] })
    expect(readStroke(stroke, { ...from, reach: 5.6 })).toEqual(shifted)
    expect(readStroke(stroke, { ...from, reach: 5.599 })).toEqual(kept)
    expect(stroke).toEqual(original)
  })

  it('can also restrict attachment inside the default four yards', () => {
    const near: Stroke = { points: [[2, 0, 0], [2, 10, 1]] }
    expect(readStroke(near, from)?.reached).toBe(true)
    expect(readStroke(near, { ...from, reach: 1 })?.reached).toBe(false)
  })

  it.each([0, -1, NaN, Infinity, -Infinity])('rejects invalid reach %s for always', reach => {
    expect(() => readStroke(stroke, { ...from, reach })).toThrow(RangeError)
  })

  it.each(['auto', 'never'] as const)('ignores reach for %s', attach => {
    const options = { ...from, attach }
    for (const reach of [0, NaN, 7]) {
      expect(readStroke(stroke, { ...options, reach })).toEqual(readStroke(stroke, options))
    }
  })
})
