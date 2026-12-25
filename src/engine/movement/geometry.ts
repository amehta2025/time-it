import type { Vec } from '../schema/format'

export const angleTo = (from: Vec, to: Vec) => Math.atan2(to.x - from.x, to.y - from.y)
export const distance = (a: Vec, b: Vec) => Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2)
/** Shortest turn from one direction to another, from -PI to PI. */
export const turn = (from: number, to: number) => {
  const delta = to - from
  if (delta >= -Math.PI && delta <= Math.PI) return delta
  const d = delta % (2 * Math.PI)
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

export function normalize(angle: number): number {
  const result = turn(0, angle)
  return result === -Math.PI ? Math.PI : result
}
