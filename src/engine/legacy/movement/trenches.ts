import type { PlayerId } from '../schema/play'
import { BODIES, type DefenderId } from './alignment'
import { angleTo, distance, type Sample, type Vec } from './path'

/** One rusher against the lineman who has him, or two linemen. */
export interface Battle {
  rusher: DefenderId
  blockers: PlayerId[]
  /** Average yards a second he wins back toward the quarterback. */
  drive: number
  /** How much he tries to go around instead of through. Negative is the offense's left. */
  around: number
  /** Rushers keep their own lanes, so he aims this many yards to the side of the quarterback. */
  lane: number
}

/** The center has nobody in front of him, so he helps the left guard. */
export const FOUR_MAN_RUSH: Battle[] = [
  { rusher: 'LE', blockers: ['LT'], drive: 0.95, around: -1, lane: -1.6 },
  { rusher: 'LDT', blockers: ['LG', 'C'], drive: 0.5, around: 0, lane: -2 },
  { rusher: 'RDT', blockers: ['RG'], drive: 0.6, around: 0.15, lane: 3 },
  { rusher: 'RE', blockers: ['RT'], drive: 0.85, around: 1, lane: 2 },
]

const DT = 1 / 60
/** Arm's length between two players who are blocking each other. */
export const REACH = 1.1
/** Two blockers on one man stand this far to each side of him, in radians. */
const SPLIT = 0.6
const LENGTH = 9

type Mover = Vec & { vx: number; vy: number }

/** Changes velocity toward (wx, wy), but only as fast as his legs allow. */
function push(me: Mover, wx: number, wy: number, accel: number) {
  const change = Math.hypot(wx - me.vx, wy - me.vy)
  const k = Math.min(1, (accel * DT) / (change || 1))
  me.vx += (wx - me.vx) * k
  me.vy += (wy - me.vy) * k
  me.x += me.vx * DT
  me.y += me.vy * DT
}

/**
 * Plays out the pass rush, one small step at a time.
 *
 * A rusher runs at the quarterback until a blocker touches him. From then on he only wins ground slowly,
 * in surges, while working from side to side. A blocker first sets back to make room,
 * then always tries to be on the line between his man and the quarterback.
 */
export function fight(battles: Battle[], spots: Record<PlayerId | DefenderId, Vec>, quarterback: (t: number) => Vec) {
  const out: Partial<Record<PlayerId | DefenderId, Sample[]>> = {}
  battles.forEach(({ rusher, blockers, drive, around, lane }, n) => {
    const man: Mover = { ...spots[rusher], vx: 0, vy: 0 }
    const line = blockers.map((id): Mover => ({ ...spots[id], vx: 0, vy: 0 }))
    const record = (id: PlayerId | DefenderId, m: Mover, t: number) =>
      (out[id] ??= []).push({ t, x: m.x, y: m.y, speed: Math.hypot(m.vx, m.vy), dir: Math.atan2(m.vx, m.vy) })
    // Each pair fights to its own rhythm, so the line never moves in step.
    const beat = 2.3 + n * 0.37
    let met = Infinity

    for (let f = 0; f * DT <= LENGTH; f++) {
      const t = f * DT
      record(rusher, man, t)
      blockers.forEach((id, i) => record(id, line[i], t))
      const qb = quarterback(t)
      const home = angleTo(man, { x: qb.x + lane, y: qb.y })
      if (met === Infinity && Math.min(...line.map((b) => distance(b, man))) < REACH + 0.55) met = t

      if (t >= 0.1) {
        const since = t - met
        const fighting = since >= 0
        const surge = fighting ? drive * (1 + 0.8 * Math.sin(since * beat - 1.2)) : 4.2
        // An end first tries to run around the tackle, then has to turn back in.
        const wide = around * (fighting ? 1.5 * Math.exp(-since / 1.3) : 1.8)
        const work = fighting ? 0.95 * Math.sin(since * (beat + 0.5) + n * 1.9) : 0
        const side = wide + work
        push(man, Math.sin(home) * surge + side, Math.cos(home) * surge, fighting ? 9 : BODIES[rusher].accel * 1.6)
      }
      line.forEach((me, i) => {
        const start = spots[blockers[i]]
        const angle = home + (line.length > 1 ? (i ? -SPLIT : SPLIT) : 0)
        const between = { x: man.x + Math.sin(angle) * REACH, y: man.y + Math.cos(angle) * REACH }
        // Until his man is close he backs up, staying low and patient.
        const close = distance(me, man) < 2.3
        const goal = close ? between : { x: start.x * 1.15, y: start.y - 1.2 }
        const pull = close ? 6 : 2.4
        const [wx, wy] = [(goal.x - me.x) * pull, (goal.y - me.y) * pull]
        const k = Math.min(1, 3.6 / (Math.hypot(wx, wy) || 1))
        push(me, wx * k, wy * k, 13)
      })
    }
  })
  return out
}
