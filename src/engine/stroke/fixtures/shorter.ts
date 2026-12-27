import type { Vec } from '../../schema/format'
import { distinct, distance, follows, windowCentre, WINDOWS } from '../geometry'
import { STROKE_TOLERANCE } from '../read'

/**
 * Offline check for a missed fit. Search the DAG of all drawn points and window
 * centres tried by reach(), without its greedy choice of endpoint. Each edge
 * must follow the corresponding substroke. This finds a witness in that finite
 * family, not a minimum over arbitrary new positions in the plane.
 */
export function shorterFit(input: Vec[], limit: number): Vec[] | null {
  const line = distinct(input)
  const centre = windowCentre(line, STROKE_TOLERANCE)
  type Node = { point: Vec; cost: number; previous?: Node }
  const layers = line.map((point, i): Node[] => {
    const points = [point]
    if (i && i < line.length - 1) {
      for (const w of WINDOWS) {
        const candidate = centre(i, w)
        if (!points.some(p => distance(p, candidate) === 0)) points.push(candidate)
      }
    }
    return points.map(p => ({ point: p, cost: i === 0 ? 1 : Infinity }))
  })
  for (const [i, layer] of layers.entries()) {
    for (const node of layer) {
      if (node.cost > limit) continue
      // Every later straight segment must pass through all intervening
      // tolerance discs. Stop once their angular intervals no longer overlap.
      let axis: number | undefined
      let low = -Math.PI, high = Math.PI
      for (let j = i + 1; j < layers.length; j++) {
        const d = distance(line[j], node.point)
        const radius = STROKE_TOLERANCE + 1e-9
        if (d > radius) {
          const direction = Math.atan2(line[j].y - node.point.y, line[j].x - node.point.x)
          axis ??= direction
          const angle = Math.atan2(Math.sin(direction - axis), Math.cos(direction - axis))
          const half = Math.asin(radius / d)
          low = Math.max(low, angle - half)
          high = Math.min(high, angle + half)
          if (low > high) break
        }
        for (const end of layers[j]) {
          const cost = node.cost + Number(distance(node.point, end.point) !== 0)
          if (cost >= end.cost || cost > limit) continue
          if (follows(node.point, end.point, line, i, j, STROKE_TOLERANCE)) {
            end.cost = cost
            end.previous = node
          }
        }
      }
    }
  }
  let node: Node | undefined = layers.at(-1)![0]
  if (node.cost > limit) return null
  const path = []
  while (node) {
    path.push(node.point)
    node = node.previous
  }
  return distinct(path.reverse())
}
