import { angleTo, distance, lerp, roundCorners, turn } from './geometry'
import type { Role, Run, Vec } from '../schema/format'

export interface Body {
  /** Fastest he can run. */
  top: number
  /** How hard he can speed up. */
  accel: number
  /** How hard he can slow down. */
  brake: number
  /** How hard he can push sideways in a turn. Lower means slower cuts. */
  grip: number
}

export const CUT_RADIUS = 0.5
export const REACTION = 0.2
export const NECK = 1.4

// Preserve the Watch bodies. FB uses the heavier skill player's TE profile.
export const BODIES: Readonly<Record<Role, Readonly<Body>>> = {
  QB: { top: 5, accel: 7, brake: 8, grip: 10 },
  RB: { top: 8.4, accel: 6.8, brake: 9, grip: 14 },
  FB: { top: 7.8, accel: 6, brake: 8, grip: 12 },
  WR: { top: 8.8, accel: 6.8, brake: 9, grip: 15 },
  TE: { top: 7.8, accel: 6, brake: 8, grip: 12 },
  OL: { top: 5.2, accel: 4.5, brake: 6, grip: 9 },
  DL: { top: 5.2, accel: 4.5, brake: 6, grip: 9 },
  LB: { top: 7.8, accel: 6, brake: 8, grip: 12 },
  CB: { top: 8.8, accel: 6.5, brake: 9, grip: 15 },
  S: { top: 8.8, accel: 6.5, brake: 9, grip: 15 },
}

for (const body of Object.values(BODIES)) Object.freeze(body)
Object.freeze(BODIES)

export interface Knot extends Vec {
  t: number
  speed: number
  dir: number
}

export interface Track {
  knots: Knot[]
  ends: number[]
  cut?: number
}

// For an inscribed triangle, a chord spans twice the radius times the
// sine of the opposite angle. Use authored neighbours, never speed samples.
function gripLimit(a: Vec, b: Vec, c: Vec, grip: number, ab = distance(a, b), bc = distance(b, c)) {
  const cross = Math.abs((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x))
  if (cross === 0) return Infinity
  const radius = ab * bc * distance(a, c) / (2 * cross)
  return Math.sqrt(grip * radius)
}

const SHARP = Math.PI / 4

// An incoming heading stays eligible for two yards after its vertex.
// Track both extremes of unwrapped heading so opposite bends cancel.
function sharpCuts(lengths: number[], headings: number[], bends: number[]) {
  const cuts: number[] = []
  const minima = new Int32Array(headings.length), maxima = new Int32Array(headings.length)
  const travelled = new Float64Array(headings.length), unwrapped = new Float64Array(headings.length)
  unwrapped[0] = headings[0]
  let minEnd = 0, maxEnd = 0
  let low = 0, high = 0
  for (let i = 1; i < headings.length; i++) {
    travelled[i] = travelled[i - 1] + lengths[i - 1]
    const incoming = unwrapped[i - 1]
    const bend = turn(headings[i - 1], headings[i])
    bends[i] = Math.abs(bend)
    const outgoing = incoming + bend
    unwrapped[i] = outgoing
    while (minEnd > low && unwrapped[minima[minEnd - 1] - 1] >= incoming) minEnd--
    while (maxEnd > high && unwrapped[maxima[maxEnd - 1] - 1] <= incoming) maxEnd--
    minima[minEnd++] = i
    maxima[maxEnd++] = i
    while (travelled[i] - travelled[minima[low]] > 2) low++
    while (travelled[i] - travelled[maxima[high]] > 2) high++
    if (outgoing - unwrapped[minima[low] - 1] >= SHARP - 1e-12 ||
        unwrapped[maxima[high] - 1] - outgoing >= SHARP - 1e-12) {
      cuts.push(i)
      // Start a fresh window so overlapping samples of one turn don't
      // repeatedly lower the speed at every point along the bend.
      low = minEnd
      high = maxEnd
    }
  }
  return cuts
}

// A timed crossing can fall between free passage and arrival at a stop.
// Stretch just the incoming path. Carry its reduced exit speed through the
// join, then accelerate at full strength back to the original speed envelope.
function timeTrack(knots: Knot[], lengths: number[], ends: number[], runs: Run[], accel: number) {
  const begin = knots[0].t
  let nextRun = 1
  for (let i = 1; i < knots.length; i++) {
    const a = knots[i - 1], b = knots[i]
    b.speed = Math.min(b.speed, Math.sqrt(a.speed ** 2 + 2 * accel * lengths[i]))
    b.t = a.t + 2 * lengths[i] / (a.speed + b.speed)
    while (nextRun < runs.length && ends[nextRun - 1] <= i) {
      const at = runs[nextRun++].at
      if (at === undefined || at <= b.t || b.t === begin) continue
      const scale = (at - begin) / (b.t - begin)
      for (let k = 1; k <= i; k++) {
        knots[k].t = begin + (knots[k].t - begin) * scale
        knots[k].speed /= scale
      }
      b.t = at
    }
  }
}

export function buildTrack(start: Vec, runs: Run[], body: Body, begin: number): Track {
  const vertices: Vec[] = [start]
  // Reuse authored segment metrics for cut detection, curvature and
  // subdivision. Rounded corners still need their own geometry.
  const spans: number[] = [], headings: number[] = [], bends: number[] = []
  const owners: number[] = []
  const boundaries: number[] = []
  runs.forEach((run, index) => {
    for (const p of run.path) {
      const last = vertices[vertices.length - 1]
      const span = distance(last, p)
      if (span < Number.EPSILON) continue
      spans.push(span)
      headings.push(angleTo(last, p))
      vertices.push(p)
      owners.push(index)
    }
    boundaries.push(vertices.length - 1)
  })

  const knots: Knot[] = [{ x: start.x, y: start.y, speed: 0, dir: 0, t: begin }]
  const lengths = [0]
  const indices = [0]
  const cuts = sharpCuts(spans, headings, bends)
  let nextCut = 0
  function append(point: Vec, owner: number, straight: boolean, segment?: number) {
    const from = knots[knots.length - 1]
    const length = segment === undefined ? distance(from, point) : spans[segment]
    if (!length) return
    // Keep an interior peak between stops, even on a very short run.
    // Already dense drawing samples need no extra subdivision.
    const count = straight ? Math.max(from.speed === 0 ? 2 : 1, Math.ceil(length / 0.5)) : 1
    const limit = Math.min(body.top, runs[owner].speed ?? body.top)
    from.speed = Math.min(from.speed, limit)
    const dir = segment === undefined ? angleTo(from, point) : headings[segment]
    for (let i = 1; i <= count; i++) {
      const { x, y } = i === count ? point : lerp(from, point, i / count)
      knots[knots.length - 1].dir = dir
      knots.push({ x, y, dir, t: begin, speed: limit })
      lengths.push(length / count)
    }
  }

  for (let i = 1; i < vertices.length; i++) {
    const a = vertices[i - 1], b = vertices[i], c = vertices[i + 1]
    const bend = bends[i] ?? 0
    if (bend >= SHARP) {
      // A complete reversal has no tangent at the tip. Stop there and retrace.
      if (bend === Math.PI) {
        append(b, owners[i - 1], true)
        knots[knots.length - 1].speed = 0
        indices.push(knots.length - 1)
      } else {
        const arc = roundCorners([a, b, c], CUT_RADIUS).slice(1, -1)
        const middle = (arc.length - 1) / 2
        arc.forEach((p, j) => {
          append(p, owners[j <= middle ? i - 1 : i], j === 0)
          if (j > 0 && j < arc.length - 1) {
            const knot = knots[knots.length - 1]
            knot.speed = Math.min(knot.speed, gripLimit(arc[j - 1], p, arc[j + 1], body.grip))
          }
          if (j === middle) indices.push(knots.length - 1)
        })
      }
    } else {
      const rounded = bends[i - 1] >= SHARP && bends[i - 1] !== Math.PI
      append(b, owners[i - 1], true, rounded ? undefined : i - 1)
      if (c && bend > 0) {
        const knot = knots[knots.length - 1]
        knot.speed = Math.min(knot.speed, gripLimit(a, b, c, body.grip, spans[i - 1], spans[i]))
      }
      indices.push(knots.length - 1)
    }
    if (cuts[nextCut] === i) {
      // Reserve 1 yd/s below the incoming limit. At speed 1 the runner
      // briefly stops at each sharp cut (45 degrees or more). On approaches
      // shorter than about 1.5 yd he may never reach that limit, so the
      // drop from his actual peak can be smaller than 1 yd/s.
      const incoming = runs[owners[i - 1]]
      const limit = Math.min(body.top, incoming.speed ?? body.top)
      const corner = knots[indices[i]]
      corner.speed = Math.min(corner.speed, limit - 1)
      nextCut++
    }
  }

  const last = knots.length - 1
  knots[last].speed = 0
  // v^2 = u^2 + 2ad, first braking backwards and then accelerating forwards.
  for (let i = last - 1; i > 0; i--) {
    knots[i].speed = Math.min(knots[i].speed,
      Math.sqrt(knots[i + 1].speed ** 2 + 2 * body.brake * lengths[i + 1]))
  }
  const ends = boundaries.map(i => indices[i])
  timeTrack(knots, lengths, ends, runs, body.accel)
  return { knots, ends, cut: cuts.length ? knots[indices[cuts[0]]].t : undefined }
}

function segment(knots: Knot[], t: number): number {
  let lo = 0, hi = knots.length - 1
  while (hi - lo > 1) {
    const mid = (hi + lo) >> 1
    if (knots[mid].t <= t) lo = mid
    else hi = mid
  }
  return lo
}

export function sample(knots: Knot[], t: number, index?: number): Knot {
  const last = knots[knots.length - 1]
  if (t <= knots[0].t) return knots[0]
  if (t >= last.t) return last
  const lo = index ?? segment(knots, t)
  const a = knots[lo], b = knots[lo + 1]
  if (a.t === t) return a
  return interpolate(a, b, t)
}

export function interpolate(a: Knot, b: Knot, t: number): Knot {
  const u = (t - a.t) / (b.t - a.t)
  const speed = a.speed + u * (b.speed - a.speed)
  // Integrate linear speed instead of sliding at average speed between knots.
  const fraction = a.speed + b.speed === 0 ? u : u * (a.speed + speed) / (a.speed + b.speed)
  return {
    x: a.x + (b.x - a.x) * fraction, y: a.y + (b.y - a.y) * fraction,
    dir: a.dir, speed, t,
  }
}
