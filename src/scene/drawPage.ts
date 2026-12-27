import { eventsOf, stateAt, type Play, type Player, type Vec } from '../engine'
import { textWidth, write } from './lettering'
import { Pen, type Point } from './pen'

export interface Drawing {
  /** Yard lines on the page. */
  field: Pen
  /** More field, needed only once the page is a place you stand in. */
  beyond: Pen
  /** Title, X's, O's and letters. The 3D pieces replace these. */
  marks: Pen
  /** One drawing per offensive player, by id: his route, or how he blocks. */
  routes: Record<string, Pen>
}

/** Sideline to sideline is 53 yards. */
const HALF_WIDTH = 26.6
const PAGE_TOP = 25.5
/** Routes stop short of the yard numbers at the sides. */
const PAGE_SIDE = 24.5
/** A route shorter than this, in yards, is drawn without an arrowhead. */
const SHORT = 2

const length = (line: Point[]) => line.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - line[i][0], p[1] - line[i][1]), 0)

/** The play's main throw: the first one that happens. */
function mainThrow(play: Play) {
  return eventsOf(play).ball.find((row) => row.type === 'throw' && row.valid)
}

/** His runs that go forward, in order. A backpedal is a drop or a pass set, which the page does not draw. */
function forwardRuns(player: Player): number[] {
  return (player.actions ?? []).flatMap((a, i) => (a.do === 'run' && !a.backpedal ? [i] : []))
}

/** `line` up to where it first leaves the page, ending exactly on the edge. */
function onPage(line: Point[]): Point[] {
  const inside = ([x, y]: Point) => y <= PAGE_TOP && Math.abs(x) <= PAGE_SIDE
  const out: Point[] = [line[0]]
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]]
    if (inside(b)) {
      out.push(b)
      continue
    }
    // How far along a to b the line can go before it leaves the page.
    let u = 1
    if (b[1] > PAGE_TOP) u = Math.min(u, (PAGE_TOP - a[1]) / (b[1] - a[1]))
    if (Math.abs(b[0]) > PAGE_SIDE) u = Math.min(u, ((b[0] > 0 ? PAGE_SIDE : -PAGE_SIDE) - a[0]) / (b[0] - a[0]))
    out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u])
    break
  }
  return out
}

/** `line` cut where it passes closest to `stop`. */
function cutAt(line: Point[], stop: Vec): Point[] {
  let best = Infinity
  let cut: Point[] = line
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]]
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    const u = Math.max(0, Math.min(1, ((stop.x - a[0]) * (b[0] - a[0]) + (stop.y - a[1]) * (b[1] - a[1])) / long ** 2))
    const p: Point = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]
    const off = Math.hypot(p[0] - stop.x, p[1] - stop.y)
    if (off < best) [best, cut] = [off, [...line.slice(0, i), p]]
  }
  return cut
}

/**
 * The route as the coach drew it: from where he is when his first forward run begins, through every authored point
 * of his forward runs, never lengthened or turned. A receiver other than the target stops where he is half a second
 * before the catch, when the play is decided, unless his route is straight. Clipped to the page, and started at the
 * edge of his circle.
 */
function routeOnPage(play: Play, player: Player, runs: number[]): Point[] {
  const timeline = eventsOf(play)
  const begin = timeline.actions[player.id]?.[runs[0]]?.begin ?? 0
  const from = stateAt(play, begin)[player.id]
  const start = stateAt(play, 0)[player.id]
  let line: Point[] = [[from.x, from.y]]
  for (const i of runs) {
    const run = player.actions![i]
    if (run.do === 'run') line.push(...run.path.map(({ x, y }): Point => [x, y]))
  }
  const straight = line.every(([x]) => Math.abs(x - start.x) < 1)
  const thrown = mainThrow(play)
  if (!straight && thrown && thrown.to !== player.id) line = cutAt(line, stateAt(play, thrown.arrives - 0.5)[player.id])
  line = onPage(line)
  // Start at the edge of his circle.
  const [first, second] = line
  const far = Math.hypot(second[0] - first[0], second[1] - first[1]) || 1
  // Never more than half the first leg, so a short line keeps its direction.
  const gap = Math.min(0.5, Math.max(0, 1.4 - Math.hypot(first[0] - start.x, first[1] - start.y)) / far)
  line[0] = [first[0] + (second[0] - first[0]) * gap, first[1] + (second[1] - first[1]) * gap]
  return line
}

/** Where a player's letter goes: under his circle, nudged clear of a neighbour the way a coach's hand would. */
function labelSpot(player: Player): Point {
  const { x, y } = player.start
  // A tight end stands beside the tackle, so his letter goes outside.
  if (player.role === 'TE') return [x + (x < 0 ? -2.6 : 2.6), y - 2.1]
  if (player.role === 'RB') return [x + 0.4, y - 3.3]
  return [x, y - 3.3]
}

/** The yard lines, the same for every play. */
export function drawField(): Pick<Drawing, 'field' | 'beyond'> {
  const field = new Pen(7)
  const beyond = new Pen(11)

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
  return { field, beyond }
}

/** What this play adds to the page: its title, marks and routes. */
export function drawPlay(play: Play): Pick<Drawing, 'marks' | 'routes'> {
  const marks = new Pen(17)
  const offense = play.players.filter((p) => p.team === 'offense')
  // The lineman over the ball snaps it, and is drawn as a square.
  const linemen = offense.filter((p) => p.role === 'OL')
  const snapper = linemen.reduce<Player | undefined>((best, p) => (!best || Math.abs(p.start.x) < Math.abs(best.start.x) ? p : best), undefined)
  // A player whose job is not decided yet (`actions: null`) is drawn with a dashed outline (spec §11).
  const outline = (p: Player) => (p.actions === null ? { dash: 0.45 } : {})
  for (const player of offense) {
    const { x, y } = player.start
    if (player === snapper) {
      const r = 0.92
      marks.line([[x - r, y + r], [x + r, y + r], [x + r, y - r], [x - r, y - r], [x - r, y + r + 0.15]], { shake: 0.05, ...outline(player) })
      continue
    }
    const lineman = player.role === 'OL'
    marks.circle([x, y], lineman ? 0.95 : 1.15, { width: 0.3, ...outline(player) })
    if (!lineman) write(marks, player.label, labelSpot(player), { size: 1.55, align: 'center' })
  }
  for (const p of play.players) if (p.team === 'defense') marks.cross([p.start.x, p.start.y], 0.85, { width: 0.32, ...outline(p) })

  const title = play.name.toUpperCase()
  write(marks, title, [-textWidth(title, 5) / 2, 30.5], { size: 5, tilt: 0.012, width: 0.6 })

  const target = mainThrow(play)?.to
  const routes: Record<string, Pen> = {}
  offense.forEach((player, i) => {
    const pen = new Pen(23 + i)
    routes[player.id] = pen
    const runs = forwardRuns(player)
    if (runs.length) {
      const path = routeOnPage(play, player, runs)
      const width = player.id === target ? 0.46 : 0.32
      const last = runs[runs.length - 1]
      if (player.actions!.slice(last + 1).some((a) => a.do === 'block')) {
        // He runs to a block, like a pulling lineman: his line ends in a bar, the way coaches draw a block.
        const [a, b] = [path[path.length - 2], path[path.length - 1]]
        const far = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
        const [ux, uy] = [(b[0] - a[0]) / far, (b[1] - a[1]) / far]
        pen.line(path, { width: 0.24, shake: 0.03 })
        pen.line([[b[0] - uy * 0.75, b[1] + ux * 0.75], [b[0] + uy * 0.75, b[1] - ux * 0.75]], { width: 0.24, shake: 0.03 })
      } else if (length(path) < SHORT) {
        // A step of a yard or two is a short stroke: an arrowhead would hide it.
        pen.line(path, { width: 0.24, shake: 0.03 })
      } else pen.arrow(path, { width })
      // The main throw matters most, so the coach went over it twice.
      if (player.id === target) pen.line(path.map(([x, y]): Point => [x + 0.16, y - 0.1]), { width: 0.26 })
      return
    }
    // A blocker: a short line the way he goes, with a bar where he meets his man.
    if (!player.actions?.some((a) => a.do === 'block')) return
    const [from, to] = [player.start, stateAt(play, 1.4)[player.id]]
    const far = Math.hypot(to.x - from.x, to.y - from.y) || 1
    const [dx, dy] = [(to.x - from.x) / far, (to.y - from.y) / far]
    const edge: Point = [from.x + dx * 1.2, from.y + dy * 1.2]
    const stop: Point = [to.x + dx * 1.3, to.y + dy * 1.3]
    pen.line([edge, stop], { width: 0.24, shake: 0.03 })
    pen.line([[stop[0] - 0.75, stop[1]], [stop[0] + 0.75, stop[1]]], { width: 0.24, shake: 0.03 })
  })
  return { marks, routes }
}

/** The whole page for `play`. */
export function drawPage(play: Play): Drawing {
  return { ...drawField(), ...drawPlay(play) }
}
