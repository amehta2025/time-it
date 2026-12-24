import type { Play, PlayerId, Step } from '../schema/play'
import { BODIES, OFFENSE } from './alignment'
import { distance, roundCorners, run, type Sample, type Vec } from './path'

export interface Track {
  samples: Sample[]
  /** The running path, for drawing. Empty for players who don't run a route. */
  line: Vec[]
  /** When the receiver makes his main cut, if he has one. */
  cut?: number
  /** When the route starts. A back may block first. */
  start: number
}

type Route = Extract<Step, { do: 'route' }>
const CUT = 1.5

/** Corner points of a route, from wherever the player starts. Depth counts from the line of scrimmage. */
export function routePoints(step: Route, from: Vec): Vec[] {
  const inside = from.x > 0 ? -1 : 1
  const up = (y: number, x = from.x) => ({ x, y })
  switch (step.route) {
    case 'go':
    case 'seam':
      return [from, up(60)]
    case 'dig':
      // Cuts flat across, then turns upfield once he has had time to catch it.
      return [from, up(step.depth), up(step.depth + 0.3, from.x + inside * 17), up(step.depth + 25, from.x + inside * 30)]
    case 'out':
      return [from, up(step.depth), up(step.depth, from.x - inside * 20)]
    case 'corner':
      return [from, up(step.depth), up(step.depth + 25, from.x - inside * 20)]
    case 'post':
      return [from, up(step.depth), up(step.depth + 30, from.x + inside * 16)]
    case 'curl':
      return [from, up(step.depth), up(step.depth - 2.5, from.x + inside * 1.5)]
    case 'drag': {
      const way = step.side === 'right' ? 1 : -1
      return [from, up(step.depth - 1.6, from.x + way * 1.2), up(step.depth - 0.6, from.x + way * 6), up(step.depth, way * 30)]
    }
    case 'flat': {
      const way = step.side === 'right' ? 1 : -1
      return [from, { x: from.x + way * 6, y: from.y - 0.2 }, { x: from.x + way * 13, y: -1.5 }, { x: way * 26, y: 3 }]
    }
  }
}

const hasCut = (r: Route) => ['dig', 'out', 'corner', 'post', 'curl'].includes(r.route)

/** Turns one offensive player's steps into a timed path. */
export function trackFor(play: Play, id: PlayerId): Track {
  const spot = OFFENSE[play.formation][id]
  const body = BODIES[id]
  let here = spot
  let now = 0
  const samples: Sample[] = [{ ...spot, t: 0, speed: 0, dir: 0 }]
  const track: Track = { samples, line: [], start: 0 }
  const go = (points: Vec[], limits = body, stop = false) => {
    const leg = run(points, limits, { start: now, stop })
    samples.push(...leg.slice(1))
    const last = samples[samples.length - 1]
    here = { x: last.x, y: last.y }
    now = last.t
  }

  for (const step of play.assignments[id].steps) {
    switch (step.do) {
      case 'route': {
        track.start = now
        const corners = routePoints(step, here)
        const line = roundCorners(corners, step.route === 'drag' || step.route === 'flat' ? 3 : CUT)
        track.line = line
        go(line, body, step.route === 'curl')
        if (hasCut(step)) {
          const near = samples.reduce((a, b) => (distance(a, corners[1]) < distance(b, corners[1]) ? a : b))
          track.cut = near.t
        }
        break
      }
      case 'check-block': {
        const until = now + step.for
        go([here, { x: here.x - 0.6, y: here.y + 1.5 }], { ...body, top: 4 }, true)
        now = Math.max(until, now)
        samples.push({ ...here, t: now, speed: 0, dir: 0 })
        break
      }
      case 'pass-block': {
        // Step back quickly into position, then slowly give ground.
        const out = Math.sign(spot.x) * (Math.abs(spot.x) > 3 ? 1.1 : 0.35)
        go([here, { x: here.x + out, y: here.y - 2 }], { ...body, top: 3.4 }, true)
        go([here, { x: here.x + out * 0.3, y: here.y - 1.6 }], { ...body, top: 0.45 }, true)
        break
      }
      case 'drop':
        go([here, { x: here.x, y: here.y - step.steps * 0.95 }], body, true)
        break
      case 'read':
        break
      default:
        throw new Error(`${play.name}: the engine cannot run "${step.do}" yet`)
    }
  }
  return track
}
