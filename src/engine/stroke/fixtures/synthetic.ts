import { gap, names, randomSource, type Fixture } from './format'
import { ROUTES } from './templates'

/** Reproducible development data only. Vary speed, sampling, depth, side and finger drift. */
export function synthetic(): Fixture[] {
  const random = randomSource(1907)
  const fixtures: Fixture[] = []
  for (let i = 0; i < names.length * 10 + 20; i++) {
    const team = i < 120 ? 'offense' : 'defense'
    const label = i < 110 ? names[i % names.length] : 'none'
    const side = i % 2 ? 1 : -1
    const origin = { x: side * (8 + random() * 6), y: team === 'offense' ? -1 : 22 }
    const scale = 6 + random() * 3
    const direction = team === 'offense' ? 1 : -1
    const startX = origin.x + random() - 0.5
    const startY = origin.y + direction * (gap(scale) + random() - 0.5)
    const shape = label === 'none'
      ? [[0, 0], [2, 4], [-3, 7], [1, 9], [-2, 11]]
      : ROUTES[label].shape
    const depth = 0.85 + 0.3 * random()
    const hz = [60, 90, 120, 240][i % 4]
    const speed = 14 + random() * 26
    const points: Fixture['stroke']['points'] = []
    let t = 0, dx = 0, dy = 0
    for (let j = 1; j < shape.length; j++) {
      const [x, y] = shape[j - 1]
      const [u, v] = shape[j]
      const count = Math.ceil(Math.hypot(u - x, v - y) * hz / speed)
      for (let k = j === 1 ? 0 : 1; k <= count; k++) {
        const f = (1 - Math.cos(Math.PI * k / count)) / 2
        dx = dx * 0.82 + (random() - 0.5) * 0.12
        dy = dy * 0.82 + (random() - 0.5) * 0.12
        points.push([startX + side * (x + (u - x) * f) + dx, startY + direction * depth * (y + (v - y) * f) + dy, t])
        t += (0.85 + random() * 0.3) / hz
      }
    }
    fixtures.push({ team, label, origin, stroke: { points }, author: 'synthetic',
      device: { width: 390, height: 844, pixelsPerYard: scale, userAgent: 'synthetic' } })
  }
  return fixtures
}
