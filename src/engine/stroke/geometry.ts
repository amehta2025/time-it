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
  return Math.sqrt(squaredToSegment(p, a, b))
}

function squaredToSegment(p: Vec, a: Vec, b: Vec): number {
  const dx = b.x - a.x, dy = b.y - a.y
  const span = dx * dx + dy * dy
  // Project p onto the line through a and b, then clamp to the segment.
  const u = span === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / span))
  const ex = p.x - (a.x + u * dx), ey = p.y - (a.y + u * dy)
  return ex * ex + ey * ey
}

/** Distance from `p` to the nearest point of a polyline. */
export function toLine(p: Vec, line: readonly Vec[]): number {
  if (line.length === 1) return distance(p, line[0])
  let best = Infinity
  for (let i = 1; i < line.length; i++) best = Math.min(best, toSegment(p, line[i - 1], line[i]))
  return best
}

/**
 * The tolerance is inclusive: a path exactly `tolerance` away fits. The checks below accept up to `tolerance + MARGIN`
 * so that rounding, which is far smaller than this, never rejects an exact fit.
 */
const MARGIN = 1e-9

/** Drops repeated points, from a finger resting still. They add nothing to a line. */
export function distinct(points: readonly Vec[]): Vec[] {
  return points.filter((p, i) => i === 0 || distance(p, points[i - 1]) > 0)
}

/**
 * Whether the segment from `a` to `b` stays within `tolerance` of `line[first..last]` in the Fréchet sense: one
 * can walk both from start to end, never stepping back on either, and stay that close the whole way. Unlike the
 * plain distance between two lines, this sees a drawn line that doubles back over itself.
 *
 * Exact. Each drawn point `p` can be paired only with the part of the segment within `tolerance` of it, which is one
 * interval of the segment. The walk exists exactly when those intervals can be picked from, in order, never moving
 * back, starting at `a` and ending at `b`. Between two paired points both walks are straight, and the distance
 * along two straight walks is greatest at their ends, so the pairs alone decide it. Stops at the first point that
 * fails.
 */
export function follows(a: Vec, b: Vec, line: readonly Vec[], first: number, last: number, tolerance: number): boolean {
  const reach = tolerance + MARGIN
  const dx = b.x - a.x, dy = b.y - a.y
  const span = dx * dx + dy * dy
  let walked = 0
  for (let k = first; k <= last; k++) {
    const p = line[k]
    let low = 0, high = 1
    if (span === 0) {
      if (distance(p, a) > reach) return false
    } else {
      const along = ((p.x - a.x) * dx + (p.y - a.y) * dy) / span
      const off = Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) / Math.sqrt(span)
      if (off > reach) return false
      const half = Math.sqrt(reach * reach - off * off) / Math.sqrt(span)
      low = Math.max(0, along - half)
      high = Math.min(1, along + half)
    }
    if (k === first && low > 0) return false
    walked = Math.max(walked, low)
    if (walked > high) return false
    if (k === last && high < 1) return false
  }
  return true
}

/**
 * Where to split `line[first..last]` when the segment between its ends does not follow it although every point is
 * close: the point where the line turns back along the segment by the most.
 */
function turnaround(line: readonly Vec[], first: number, last: number): number {
  const a = line[first], b = line[last]
  const along = (p: Vec) => (p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)
  let peak = first, most = 0, split = (first + last) >> 1
  for (let k = first + 1; k < last; k++) {
    if (along(line[k]) > along(line[peak])) peak = k
    const back = along(line[peak]) - along(line[k])
    if (back > most) {
      most = back
      split = peak === first ? k : peak
    }
  }
  return split
}

/**
 * Ramer–Douglas–Peucker, kept in order: keeps the first and last point, then splits at the point farthest from the
 * segment between them if it is more than `tolerance` away. If none is, but the line doubles back along the
 * segment (out to 8 yards, back to 2, on to 12), it splits where the line turns back. It repeats on both halves.
 *
 * The result is made of drawn points, and each kept segment passes `follows` for the part of the line it replaced,
 * so the whole result is within `tolerance` of the line in the Fréchet sense: the pieces meet at drawn points.
 * Runs with an explicit stack, so 2,000 samples cannot overflow the call stack. Gives up and returns `null` as soon
 * as it keeps more than `most` points, so a dense scribble costs a few hundred passes, not one per sample.
 */
export function simplify(points: readonly Vec[], tolerance: number): Vec[]
export function simplify(points: readonly Vec[], tolerance: number, most: number): Vec[] | null
export function simplify(points: readonly Vec[], tolerance: number, most = Infinity): Vec[] | null {
  const input = distinct(points)
  if (input.length <= 2) return input
  const keep = new Uint8Array(input.length)
  keep[0] = keep[input.length - 1] = 1
  let kept = 2
  const stack: [number, number][] = [[0, input.length - 1]]
  while (stack.length) {
    if (kept > most) return null
    const [first, last] = stack.pop()!
    if (last - first < 2) continue
    // Squared distances, which order the points the same way without a square root per point.
    let split = -1, worst = tolerance * tolerance
    for (let i = first + 1; i < last; i++) {
      const d = squaredToSegment(input[i], input[first], input[last])
      if (d > worst) {
        worst = d
        split = i
      }
    }
    if (split < 0) {
      if (follows(input[first], input[last], input, first, last, tolerance)) continue
      split = turnaround(input, first, last)
    }
    keep[split] = 1
    kept++
    stack.push([first, split], [split, last])
  }
  return input.filter((_, i) => keep[i])
}

/** Window half-widths for the centres `reach` tries, in samples. */
export const WINDOWS = [1, 2, 4, 8, 16, 32]
const BROADEST = [...WINDOWS].reverse()

/** Reuse exactly the same candidate endpoints in the offline shortest-fit check. */
export function windowCentre(line: readonly Vec[], tolerance: number) {
  const n = line.length
  const sumX = new Float64Array(n + 1), sumY = new Float64Array(n + 1)
  line.forEach((p, i) => {
    sumX[i + 1] = sumX[i] + p.x
    sumY[i + 1] = sumY[i] + p.y
  })
  // The middle of the drawing around point `k`: the mean of the samples up to `w` places either side, with the two
  // outermost counted half, so a wobble that swings back and forth from one sample to the next cancels exactly. It
  // is pulled to within the tolerance of the drawn point if it is farther.
  const centre = (k: number, w: number): Vec => {
    const from = k - w, to = k + w
    if (from < 0 || to >= n) return line[k]
    const edges = { x: (line[from].x + line[to].x) / 2, y: (line[from].y + line[to].y) / 2 }
    const mean = { x: (sumX[to + 1] - sumX[from] - edges.x) / (2 * w), y: (sumY[to + 1] - sumY[from] - edges.y) / (2 * w) }
    const d = distance(mean, line[k])
    if (d <= tolerance) return mean
    return { x: line[k].x + ((mean.x - line[k].x) * tolerance) / d, y: line[k].y + ((mean.y - line[k].y) * tolerance) / d }
  }
  return centre
}

/**
 * A line within `tolerance` of `points` in the Fréchet sense, in few points. Keeps the exact first and last point.
 *
 * Greedy: from where the path has got to, it finds the farthest drawn point it can reach with one more segment that
 * passes `follows`. It searches by doubling, then halving, so a long reach costs a few checks, not one per point.
 * The segment may end on the drawn point itself or near the middle of the drawing around it: the mean of the samples
 * within a few places either side, pulled to within `tolerance` of the drawn point if it is farther. That is what
 * lets a line run down the middle of a dense back-and-forth stroke. Every segment is checked, and reaching the next
 * drawn point always passes, so this always finishes.
 *
 * A known limit: greedy is not optimal. On a long, dense, contrived stroke it can need more points than the fewest
 * that would fit (one seeded 1,971-sample case gives 214 where 199 would do). The path is still within the tolerance,
 * and an overlong path is never cut: `parsePlay` names the player. Real strokes are far shorter; T19 measures them.
 */
export function reach(points: readonly Vec[], tolerance: number): Vec[] {
  const line = distinct(points)
  const n = line.length
  if (n <= 2) return line
  const centre = windowCentre(line, tolerance)

  // The middle comes first, narrowest window first: ending on the drawn point of a back-and-forth stroke leaves
  // the next segment no room. The last point is always the drawn one.
  const ending = (at: number, from: Vec, b: number, windows: readonly number[]): Vec | null => {
    if (b < n - 1) {
      for (const w of windows) {
        const c = centre(b, w)
        if (follows(from, c, line, at, b, tolerance)) return c
      }
    }
    return follows(from, line[b], line, at, b, tolerance) ? line[b] : null
  }
  // The farthest point one segment from `from` reaches, and where that segment ends.
  const farthest = (at: number, from: Vec): [number, Vec] => {
    let good = at + 1, end = ending(at, from, good, WINDOWS)!, bad = n
    for (let step = 2; good < n - 1; step *= 2) {
      const b = Math.min(n - 1, at + step)
      const found = ending(at, from, b, WINDOWS)
      if (!found) {
        bad = b
        break
      }
      ;[good, end] = [b, found]
    }
    while (bad - good > 1) {
      const b = (good + bad) >> 1
      const found = ending(at, from, b, WINDOWS)
      if (found) [good, end] = [b, found]
      else bad = b
    }
    return [good, end]
  }

  const out = [line[0]]
  let at = 0, from = line[0]
  let next = farthest(at, from)
  while (at < n - 1) {
    let [good, end] = next
    if (good < n - 1) {
      // The farthest reach can end off to one side, where the next segment has no room. A short step into the
      // middle of the next point, widest window first, is taken instead when the segment after it reaches farther.
      next = farthest(good, end)
      const step = good > at + 1 ? ending(at, from, at + 1, BROADEST) : null
      const after = step && farthest(at + 1, step)
      if (after && after[0] > next[0]) [good, end, next] = [at + 1, step, after]
    }
    out.push(end)
    ;[at, from] = [good, end]
  }
  return distinct(out)
}
