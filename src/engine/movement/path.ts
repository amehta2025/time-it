/** Paths across the field, and how fast a body can travel along them. Units are yards and seconds. */
export interface Vec { x: number; y: number }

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

export interface Sample extends Vec { t: number; speed: number; dir: number }

const STEP = 0.1

export const angleTo = (from: Vec, to: Vec) => Math.atan2(to.x - from.x, to.y - from.y)
export const distance = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y)
/** Shortest turn from one direction to another, from -PI to PI. */
export const turn = (from: number, to: number) => {
  const d = (to - from) % (2 * Math.PI)
  return d > Math.PI ? d - 2 * Math.PI : d < -Math.PI ? d + 2 * Math.PI : d
}

/** Replaces each sharp corner with a small curve that touches both lines. */
export function roundCorners(points: Vec[], radius: number): Vec[] {
  const out: Vec[] = [points[0]]
  for (let i = 1; i < points.length - 1; i++) {
    const [a, b, c] = [points[i - 1], points[i], points[i + 1]]
    const cut = Math.min(radius, distance(a, b) * 0.45, distance(b, c) * 0.45)
    const from = lerp(b, a, cut / distance(a, b))
    const to = lerp(b, c, cut / distance(b, c))
    for (let k = 0; k <= 16; k++) {
      const u = k / 16
      out.push(lerp(lerp(from, b, u), lerp(b, to, u), u))
    }
  }
  out.push(points[points.length - 1])
  return out
}

export const lerp = (a: Vec, b: Vec, u: number): Vec => ({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u })

/** Points an even distance apart, which makes the speed sums below simple. */
export function even(points: Vec[], step = STEP): Vec[] {
  const out = [points[0]]
  let left = step
  for (let i = 1; i < points.length; i++) {
    let from = points[i - 1]
    let d = distance(from, points[i])
    while (d >= left) {
      from = lerp(from, points[i], left / d)
      out.push(from)
      d = distance(from, points[i])
      left = step
    }
    left -= d
  }
  return out
}

/**
 * Works out when a runner reaches each point of a path.
 *
 * 1. A tight turn limits speed: v = sqrt(grip * turn radius).
 * 2. Going forward, he can only speed up so fast: v² = u² + 2 * accel * distance.
 * 3. Going backward from each slow point, he must have started braking early enough.
 *
 * Taking the lowest of the three gives a runner who slows into a cut and speeds up out of it.
 */
export function run(points: Vec[], body: Body, { start = 0, stop = false }: { start?: number; stop?: boolean } = {}): Sample[] {
  const p = even(points)
  const n = p.length
  if (n < 3) return [{ ...points[0], t: start, speed: 0, dir: angleTo(points[0], points[points.length - 1]) }]
  const v = p.map((_, i) => {
    const a = p[Math.max(0, i - 3)]
    const c = p[Math.min(n - 1, i + 3)]
    const bend = Math.abs(turn(angleTo(a, p[i]), angleTo(p[i], c))) || 0
    const length = (distance(a, p[i]) + distance(p[i], c)) / 2
    return i < 3 || i > n - 4 || bend < 1e-3 ? body.top : Math.min(body.top, Math.sqrt((body.grip * length) / bend))
  })
  v[0] = 0
  if (stop) v[n - 1] = 0
  for (let i = 1; i < n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * body.accel * STEP))
  for (let i = n - 2; i > 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * body.brake * STEP))
  let t = start
  return p.map((q, i) => {
    if (i > 0) t += STEP / Math.max(0.2, (v[i] + v[i - 1]) / 2)
    return { ...q, t, speed: v[i], dir: i < n - 1 ? angleTo(q, p[i + 1]) : angleTo(p[i - 1], q) }
  })
}

/** Where he is at time t. Before the start he waits, after the end he stands still. */
export function at(track: Sample[], t: number): Sample {
  const last = track[track.length - 1]
  if (t <= track[0].t) return { ...track[0], speed: 0 }
  if (t >= last.t) return { ...last, speed: 0 }
  let lo = 0
  let hi = track.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (track[mid].t <= t) lo = mid
    else hi = mid
  }
  const [a, b] = [track[lo], track[hi]]
  const u = b.t === a.t ? 1 : (t - a.t) / (b.t - a.t)
  return { ...lerp(a, b, u), t, speed: a.speed + (b.speed - a.speed) * u, dir: a.dir + turn(a.dir, b.dir) * u }
}
