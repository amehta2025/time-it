import { DEFENDER_IDS, eventsOf, pathOf, PLAYER_IDS, stateAt, type Play, type PlayerId } from '../engine/legacy'
import { textWidth, write } from './lettering'
import { Pen, type Point } from './pen'

export interface Drawing {
  /** Yard lines on the page. */
  field: Pen
  /** More field, needed only once the page is a place you stand in. */
  beyond: Pen
  /** Title, X's, O's and letters. The 3D pieces replace these. */
  marks: Pen
  /** One drawing per offensive player: his route, or how he blocks. */
  routes: Record<PlayerId, Pen>
}

export const LINEMEN: readonly PlayerId[] = ['LT', 'LG', 'C', 'RG', 'RT']
/** Sideline to sideline is 53 yards. */
const HALF_WIDTH = 26.6
const PAGE_TOP = 25.5

/** The part of a route that fits on the page. */
function routeOnPage(play: Play, id: PlayerId): Point[] {
  const { target, catch: caught, end } = eventsOf(play)
  const stop = stateAt(play, id === target ? end : caught - 0.5)[id]
  const start = stateAt(play, 0)[id]
  const path = pathOf(play, id)
  const straight = path.every((p) => Math.abs(p.x - start.x) < 1)
  let last = path.length - 1
  if (!straight) {
    // The points are uneven, so find where he is when the drawing should end.
    let best = Infinity
    for (let i = 1; i < path.length; i++) {
      const [a, b] = [path[i - 1], path[i]]
      const long = Math.hypot(b.x - a.x, b.y - a.y) || 1
      const u = Math.max(0, Math.min(1, ((stop.x - a.x) * (b.x - a.x) + (stop.y - a.y) * (b.y - a.y)) / long ** 2))
      const off = Math.hypot(a.x + (b.x - a.x) * u - stop.x, a.y + (b.y - a.y) * u - stop.y)
      if (off < best) [best, last] = [off, i]
    }
  }
  const points = path.slice(0, last).map((p): Point => [p.x, p.y])
  points.push(straight ? [start.x, PAGE_TOP] : [stop.x, stop.y])
  // Start at the edge of his circle.
  const [first, second] = points
  const far = Math.hypot(second[0] - first[0], second[1] - first[1])
  const gap = Math.max(0, 1.4 - Math.hypot(first[0] - start.x, first[1] - start.y)) / far
  points[0] = [first[0] + (second[0] - first[0]) * gap, first[1] + (second[1] - first[1]) * gap]
  return points
}

export function drawPage(play: Play): Drawing {
  const field = new Pen(7)
  const beyond = new Pen(11)
  const marks = new Pen(17)
  const start = stateAt(play, 0)

  for (let y = -5; y <= 25; y += 5) {
    if (y === 0) field.line([[-24.5, 0.05], [24.5, -0.05]], { width: 0.34 })
    else field.line([[-24, y], [24, y + 0.1]], { width: 0.13, fade: 0.55, shake: 0.12 })
  }
  for (const y of [5, 10, 15, 20]) write(field, String(y), [22.9, y + 0.45], { size: 1.2, align: 'center', fade: 0.35 })
  for (let y = -20; y <= 60; y++) {
    const pen = y >= -4 && y <= 25 ? field : beyond
    if (y % 5) for (const x of [-3.1, 3.1]) pen.line([[x - 0.35, y], [x + 0.35, y]], { width: 0.12, fade: 0.6, shake: 0.02 })
    else if (pen === beyond && y !== -5) beyond.line([[-HALF_WIDTH, y], [HALF_WIDTH, y + 0.1]], { width: 0.13, fade: 0.55, shake: 0.12 })
  }
  for (const x of [-HALF_WIDTH, HALF_WIDTH]) beyond.line([[x, -22], [x, 62]], { width: 0.34, fade: 0.2 })

  for (const id of PLAYER_IDS) {
    const { x, y } = start[id]
    if (id === 'C') {
      const r = 0.92
      marks.line([[x - r, y + r], [x + r, y + r], [x + r, y - r], [x - r, y - r], [x - r, y + r + 0.15]], { shake: 0.05 })
      continue
    }
    const lineman = LINEMEN.includes(id)
    marks.circle([x, y], lineman ? 0.95 : 1.15, { width: 0.3 })
    if (!lineman) write(marks, id, [x + (id === 'Y' ? 2.6 : id === 'RB' ? 0.4 : 0), y - (id === 'Y' ? 2.1 : 3.3)], { size: 1.55, align: 'center' })
  }
  for (const id of DEFENDER_IDS) marks.cross([start[id].x, start[id].y], 0.85, { width: 0.32 })

  const title = play.name.toUpperCase()
  write(marks, title, [-textWidth(title, 5) / 2, 30.5], { size: 5, tilt: 0.012, width: 0.6 })

  const target = eventsOf(play).target
  const routes = Object.fromEntries(
    PLAYER_IDS.map((id, i) => {
      const pen = new Pen(23 + i)
      if (pathOf(play, id).length) {
        const path = routeOnPage(play, id)
        // The main throw matters most, so the coach went over it twice.
        pen.arrow(path, { width: id === target ? 0.46 : 0.32 })
        if (id === target) pen.line(path.map(([x, y]): Point => [x + 0.16, y - 0.1]), { width: 0.26 })
      } else {
        const [from, to] = [start[id], stateAt(play, id === 'QB' ? 1.6 : 1.4)[id]]
        const far = Math.hypot(to.x - from.x, to.y - from.y) || 1
        const [dx, dy] = [(to.x - from.x) / far, (to.y - from.y) / far]
        const edge: Point = [from.x + dx * 1.2, from.y + dy * 1.2]
        if (id === 'QB') return [id, pen]
        const stop: Point = [to.x + dx * 1.3, to.y + dy * 1.3]
        pen.line([edge, stop], { width: 0.24, shake: 0.03 })
        pen.line([[stop[0] - 0.75, stop[1]], [stop[0] + 0.75, stop[1]]], { width: 0.24, shake: 0.03 })
      }
      return [id, pen]
    }),
  ) as Record<PlayerId, Pen>
  return { field, beyond, marks, routes }
}
