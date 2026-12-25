import type { Vec } from '../schema/format'

export const distance = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y)

/** Total length of a polyline. */
export function lengthOf(points: readonly Vec[]): number {
  let total = 0
  for (let i = 1; i < points.length; i++) total += distance(points[i - 1], points[i])
  return total
}

/** Distance from `p` to the segment from `a` to `b`: to the nearest point on it, ends included. */
export function toSegment(p: Vec, a: Vec, b: Vec): number {
  const dx = b.x - a.x, dy = b.y - a.y
  const span = dx * dx + dy * dy
  if (span === 0) return distance(p, a)
  // Project p onto the line through a and b, then clamp to the segment.
  const u = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / span))
  return Math.hypot(p.x - (a.x + u * dx), p.y - (a.y + u * dy))
}

/** Distance from `p` to the nearest point of a polyline. */
export function toLine(p: Vec, line: readonly Vec[]): number {
  if (line.length === 1) return distance(p, line[0])
  let best = Infinity
  for (let i = 1; i < line.length; i++) best = Math.min(best, toSegment(p, line[i - 1], line[i]))
  return best
}

/** Sample spacing, in yards, for `within`. */
const SAMPLE = 0.005

/**
 * Whether two lines stay within `tolerance` of each other both ways: every point of `a` near `b`, and every point
 * of `b` near `a`. Each segment is checked at points `SAMPLE` apart. Distance to a line changes by at most the
 * distance moved, so between two samples it can exceed the sampled values by at most half the spacing. Requiring
 * every sample to be within `tolerance - SAMPLE / 2` therefore proves the whole line is within `tolerance`.
 */
export function within(a: readonly Vec[], b: readonly Vec[], tolerance: number): boolean {
  const limit = tolerance - SAMPLE / 2
  const covered = (from: readonly Vec[], to: readonly Vec[]) => {
    if (toLine(from[0], to) > limit) return false
    for (let i = 1; i < from.length; i++) {
      const [p, q] = [from[i - 1], from[i]]
      const steps = Math.max(1, Math.ceil(distance(p, q) / SAMPLE))
      for (let k = 1; k <= steps; k++) {
        const u = k / steps
        if (toLine({ x: p.x + (q.x - p.x) * u, y: p.y + (q.y - p.y) * u }, to) > limit) return false
      }
    }
    return true
  }
  return covered(a, b) && covered(b, a)
}

/**
 * Ramer–Douglas–Peucker: keeps the first and last point, then keeps the point farthest from the line between
 * them if it is more than `tolerance` away, and repeats on both halves. The result is made of input points, and
 * every input point lies within `tolerance` of the segment that replaced it.
 *
 * That bound holds both ways. Each kept segment joins two input points, and the input between them is a connected
 * line that never strays more than `tolerance` from the segment. Projected onto the segment it covers it end to
 * end, so every point of the segment has an input point within `tolerance` too.
 *
 * Runs with an explicit stack, so 2,000 samples cannot overflow the call stack. A smaller tolerance refines the
 * same splits, so the points kept at a coarse tolerance are a subset of those kept at a finer one.
 */
export function simplify(points: readonly Vec[], tolerance: number): Vec[] {
  // Repeated samples, from a finger resting still, add nothing.
  const input = points.filter((p, i) => i === 0 || distance(p, points[i - 1]) > 0)
  if (input.length <= 2) return input.slice()
  const keep = new Uint8Array(input.length)
  keep[0] = keep[input.length - 1] = 1
  const stack: [number, number][] = [[0, input.length - 1]]
  while (stack.length) {
    const [first, last] = stack.pop()!
    let farthest = -1, worst = tolerance
    for (let i = first + 1; i < last; i++) {
      const d = toSegment(input[i], input[first], input[last])
      if (d > worst) {
        worst = d
        farthest = i
      }
    }
    if (farthest < 0) continue
    keep[farthest] = 1
    stack.push([first, farthest], [farthest, last])
  }
  return input.filter((_, i) => keep[i])
}
