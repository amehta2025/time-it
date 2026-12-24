import { BufferAttribute, BufferGeometry, Color } from 'three'

/**
 * A pen that draws slightly shaky ink lines as flat ribbons lying on the page.
 * Points are field yards: x is left to right, y is downfield.
 */
export type Point = readonly [number, number]

/** Small seeded random generator, so the page looks the same every time. */
export function random(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Rounds the corners of a path the way a moving hand does (Catmull-Rom curve). */
export function curve(points: Point[], per = 10): Point[] {
  const out: Point[] = []
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b, c, d] = [points[i - 1] ?? points[i], points[i], points[i + 1], points[i + 2] ?? points[i + 1]]
    for (let k = 0; k < per; k++) {
      const t = k / per
      const at = (n: 0 | 1) =>
        0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t ** 3)
      out.push([at(0), at(1)])
    }
  }
  out.push(points[points.length - 1])
  return out
}

/** Evenly spaced points along a path. */
function resample(points: Point[], step: number): Point[] {
  const out: Point[] = [points[0]]
  let left = step
  for (let i = 1; i < points.length; i++) {
    let [x, y] = points[i - 1]
    const [ex, ey] = points[i]
    let d = Math.hypot(ex - x, ey - y)
    while (d > left) {
      x += ((ex - x) * left) / d
      y += ((ey - y) * left) / d
      out.push([x, y])
      d -= left
      left = step
    }
    left -= d
  }
  out.push(points[points.length - 1])
  return out
}

export interface StrokeOptions {
  /** Line width in yards. */
  width?: number
  /** How far the hand wanders, in yards. */
  shake?: number
  /** 0 is full ink, 1 is bare paper. */
  fade?: number
  /** Breaks the line into dashes of this length, in yards. */
  dash?: number
}

const INK = new Color('#1f1d1a')
const PAPER = new Color('#f3eee2')

export class Pen {
  private position: number[] = []
  private color: number[] = []
  private edge: number[] = []
  private index: number[] = []
  private rand: () => number

  constructor(seed: number) {
    this.rand = random(seed)
  }

  line(points: Point[], { width = 0.28, shake = 0.09, fade = 0, dash }: StrokeOptions = {}) {
    if (dash) {
      const even = resample(points, dash)
      for (let i = 0; i < even.length - 1; i += 2) this.line([even[i], even[i + 1]], { width, shake: shake / 2, fade })
      return
    }
    const step = Math.max(0.05, Math.min(0.25, width))
    const p = resample(points, step)
    if (p.length < 2) return
    const phase = [this.rand(), this.rand(), this.rand(), this.rand()].map((r) => r * 6.28)
    // Two slow waves make a hand-drawn wobble without looking like noise.
    const wobble = (s: number, k: number) => shake * (Math.sin(s * 0.55 + phase[k]) * 0.65 + Math.sin(s * 1.7 + phase[k + 1]) * 0.35)
    const q = p.map(([x, y], i): Point => [x + wobble(i * step, 0), y + wobble(i * step, 2)])
    const tint = INK.clone().lerp(PAPER, fade + this.rand() * 0.06)
    const start = this.position.length / 3

    q.forEach(([x, y], i) => {
      const [ax, ay] = q[Math.max(0, i - 1)]
      const [bx, by] = q[Math.min(q.length - 1, i + 1)]
      const len = Math.hypot(bx - ax, by - ay) || 1
      const fromEnd = Math.min(i, q.length - 1 - i) * step
      const pressure = Math.min(1, 0.55 + fromEnd / (width * 3)) * (1 + 0.16 * Math.sin(i * step * 0.9 + phase[1]))
      const half = (width / 2) * pressure
      const [nx, ny] = [(-(by - ay) / len) * half, ((bx - ax) / len) * half]
      // Field (x, y) becomes [x, 0, -y] in the scene.
      this.position.push(x + nx, 0, -(y + ny), x - nx, 0, -(y - ny))
      this.color.push(tint.r, tint.g, tint.b, tint.r, tint.g, tint.b)
      this.edge.push(1, -1)
      if (i > 0) {
        const k = start + i * 2
        this.index.push(k - 2, k - 1, k, k, k - 1, k + 1)
      }
    })
  }

  /** A circle that overshoots its own start, like a quick pen loop. */
  circle([cx, cy]: Point, r: number, options?: StrokeOptions) {
    const from = this.rand() * 6.28
    const squash = 1 + (this.rand() - 0.5) * 0.12
    const points: Point[] = []
    for (let i = 0; i <= 30; i++) {
      const a = from + (i / 30) * 6.75
      const wide = r * (1 + 0.05 * (i / 30))
      points.push([cx + Math.cos(a) * wide * squash, cy + (Math.sin(a) * wide) / squash])
    }
    this.line(points, { shake: 0.03, ...options })
  }

  cross([x, y]: Point, r: number, options?: StrokeOptions) {
    const j = () => (this.rand() - 0.5) * r * 0.3
    this.line([[x - r + j(), y + r + j()], [x + r + j(), y - r + j()]], { shake: 0.04, ...options })
    this.line([[x + r + j(), y + r + j()], [x - r + j(), y - r + j()]], { shake: 0.04, ...options })
  }

  /** A path with an arrowhead on the end. */
  arrow(points: Point[], options?: StrokeOptions) {
    this.line(points, options)
    const end = points[points.length - 1]
    let i = points.length - 2
    while (i > 0 && Math.hypot(end[0] - points[i][0], end[1] - points[i][1]) < 1) i--
    const a = Math.atan2(end[1] - points[i][1], end[0] - points[i][0])
    const tip = (turn: number): Point => [end[0] + Math.cos(a + turn) * 1.5, end[1] + Math.sin(a + turn) * 1.5]
    this.line([tip(2.55), end, tip(-2.6)], { ...options, dash: undefined, shake: 0.03 })
  }

  /** Number of triangle corners drawn so far. */
  get length() {
    return this.index.length
  }

  geometry(): BufferGeometry {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.position), 3))
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.color), 3))
    // Which side of the line a point is on, so a line can be drawn thinner later.
    g.setAttribute('edge', new BufferAttribute(new Float32Array(this.edge), 1))
    g.setIndex(this.index)
    return g
  }
}
