import type { Vec } from '../../schema/format'
import { STROKE_TOLERANCE } from '../read'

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
export function frechetWithin(a: Vec[], b: Vec[], eps = STROKE_TOLERANCE + 1e-9): boolean {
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
