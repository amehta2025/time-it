import { angleTo, distance, lerp, roundCorners, turn, type Body } from '../legacy/movement/path'
import type { Role, Run, Vec } from '../schema/format'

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

// The legacy forward/backward energy bound uses v^2 = u^2 + 2ad.
// Taper acceleration near top speed so a long straight never becomes a plateau.
// Above 80% of the squared limit the remaining margin decays reciprocally.
function accelerate(speed: number, limit: number, energy: number) {
  if (speed >= limit) return limit
  const square = speed * speed
  const ceiling = limit * limit
  const margin = ceiling * 0.2
  const threshold = ceiling - margin
  // Convert speed back to cumulative effort before adding this segment.
  const effort = square < threshold ? square : threshold + margin * (margin / (ceiling - square) - 1)
  const excess = effort + energy - threshold
  return Math.sqrt(excess <= 0 ? square + energy : ceiling - margin / (1 + excess / margin))
}

export function buildTrack(start: Vec, runs: Run[], body: Body, begin: number): Track {
  const vertices: Vec[] = [start]
  const owners: number[] = []
  const boundaries: number[] = []
  runs.forEach((run, index) => {
    for (const p of run.path) {
      const last = vertices[vertices.length - 1]
      if (distance(last, p) < Number.EPSILON) continue
      vertices.push(p)
      owners.push(index)
    }
    boundaries.push(vertices.length - 1)
  })

  const knots: Knot[] = [{ x: start.x, y: start.y, speed: 0, dir: 0, t: begin }]
  const lengths = [0]
  const limits = [0]
  const indices = [0]
  let cutIndex: number | undefined
  function append(point: Vec, owner: number, straight: boolean) {
    const from = knots[knots.length - 1]
    const length = distance(from, point)
    if (!length) return
    // Include an interior speed peak even on a run shorter than a single step.
    const count = straight ? Math.max(2, Math.ceil(length / 0.5)) : 1
    const limit = Math.min(body.top, runs[owner].speed ?? body.top)
    from.speed = Math.min(from.speed, limit)
    const dir = angleTo(from, point)
    for (let i = 1; i <= count; i++) {
      const { x, y } = i === count ? point : lerp(from, point, i / count)
      knots[knots.length - 1].dir = dir
      knots.push({ x, y, dir, t: begin, speed: limit })
      lengths.push(length / count)
      limits.push(limit)
    }
  }

  for (let i = 1; i < vertices.length; i++) {
    const a = vertices[i - 1], b = vertices[i], c = vertices[i + 1]
    const bend = c ? Math.abs(turn(angleTo(a, b), angleTo(b, c))) : 0
    if (bend >= Math.PI / 4) {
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
          if (j === middle) indices.push(knots.length - 1)
        })
      }
      cutIndex ??= indices[i]
    } else {
      append(b, owners[i - 1], true)
      indices.push(knots.length - 1)
    }
  }

  const last = knots.length - 1
  knots[last].speed = 0
  for (let i = 1; i < last; i++) {
    const p = knots[i], prev = knots[i - 1]
    const bend = Math.abs(turn(prev.dir, p.dir))
    // Local radius is arc length divided by change in heading.
    const radius = bend === 0 ? Infinity : (lengths[i] + lengths[i + 1]) / (2 * bend)
    p.speed = Math.min(p.speed, Math.sqrt(body.grip * radius),
      accelerate(prev.speed, limits[i], 2 * body.accel * lengths[i]))
  }
  for (let i = last - 1; i > 0; i--) {
    knots[i].speed = Math.min(knots[i].speed,
      accelerate(knots[i + 1].speed, limits[i + 1], 2 * body.brake * lengths[i + 1]))
  }
  for (let i = 1; i <= last; i++) {
    const a = knots[i - 1], b = knots[i]
    b.t = a.t + 2 * lengths[i] / (a.speed + b.speed)
  }
  return { knots, ends: boundaries.map(i => indices[i]), cut: cutIndex === undefined ? undefined : knots[cutIndex].t }
}

export function segment(knots: Knot[], t: number): number {
  let lo = 0, hi = knots.length - 1
  while (hi - lo > 1) {
    const mid = (hi + lo) >> 1
    if (knots[mid].t <= t) lo = mid
    else hi = mid
  }
  return lo
}

export function sample(knots: Knot[], t: number): Knot {
  const last = knots[knots.length - 1]
  if (t <= knots[0].t) return knots[0]
  if (t >= last.t) return last
  const lo = segment(knots, t)
  const a = knots[lo], b = knots[lo + 1]
  const u = (t - a.t) / (b.t - a.t)
  const speed = a.speed + u * (b.speed - a.speed)
  // Integrate linear speed instead of sliding at average speed between knots.
  const fraction = u * (a.speed + speed) / (a.speed + b.speed)
  return { ...lerp(a, b, fraction), dir: a.dir, speed, t }
}
