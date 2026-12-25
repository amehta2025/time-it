import { DT, type Vec } from '../schema/format'
import { interpolate, type Knot } from './track'

// Reactive actions have one sample per tick plus exact off-grid boundaries.
// Keep times too: reconstructing them from the action start changes rounding.
export class Trace {
  x: Float64Array
  y: Float64Array
  speed: Float64Array
  dir: Float64Array
  time: Float64Array
  last = 0
  private endpoint?: Vec

  constructor(origin: Vec, start: number, end: number) {
    const n = Math.ceil((end - start) / DT) + 2
    this.x = new Float64Array(n)
    this.y = new Float64Array(n)
    this.speed = new Float64Array(n)
    this.dir = new Float64Array(n)
    this.time = new Float64Array(n)
    this.x[0] = origin.x
    this.y[0] = origin.y
    this.time[0] = start
  }

  // A block can extend the play beyond its initial projected length.
  grow() {
    for (const key of ['x', 'y', 'speed', 'dir', 'time'] as const) {
      const next = new Float64Array(this.time.length * 2)
      next.set(this[key])
      this[key] = next
    }
  }

  // After the action finishes, every later snapshot sees the same position.
  endPoint(): Vec {
    return this.endpoint ??= { x: this.x[this.last], y: this.y[this.last] }
  }

  knot(i: number): Knot {
    return { x: this.x[i], y: this.y[i], speed: this.speed[i], dir: this.dir[i], t: this.time[i] }
  }

  index(t: number) {
    let i = Math.max(0, Math.min(this.last, Math.round((t - this.time[0]) / DT)))
    while (i && this.time[i] > t) i--
    while (i < this.last && this.time[i + 1] <= t) i++
    return i
  }

  sample(t: number) {
    const i = this.index(t)
    const point = this.knot(i)
    if (i === this.last || point.t >= t) return point
    return interpolate(point, this.knot(i + 1), t)
  }
}
