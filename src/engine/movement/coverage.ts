import type { PlayerId } from '../schema/play'
import type { DefenderId } from './alignment'
import { distance, type Vec } from './path'

/** What a defender can see: every offensive player's spot and velocity, a moment ago. */
export type Seen = Record<PlayerId, Vec & { vx: number; vy: number }>

const RECEIVERS = ['X', 'H', 'Y', 'Z', 'RB'] as const

type Job =
  | { kind: 'deep'; home: Vec; from: number; to: number }
  | { kind: 'short'; home: Vec }
  | { kind: 'rush'; blocker: PlayerId }

/** Cover 3: three players split the deep field, four take the short areas, four rush. */
export const COVER_3: Record<DefenderId, Job> = {
  LCB: { kind: 'deep', home: { x: -18, y: 19 }, from: -27, to: -9 },
  FS: { kind: 'deep', home: { x: 0, y: 20 }, from: -13, to: 13 },
  RCB: { kind: 'deep', home: { x: 18, y: 19 }, from: 9, to: 27 },
  NB: { kind: 'short', home: { x: -13, y: 8 } },
  WLB: { kind: 'short', home: { x: -5, y: 9 } },
  MLB: { kind: 'short', home: { x: 4, y: 9 } },
  SS: { kind: 'short', home: { x: 13, y: 8 } },
  LE: { kind: 'rush', blocker: 'LT' },
  LDT: { kind: 'rush', blocker: 'LG' },
  RDT: { kind: 'rush', blocker: 'RG' },
  RE: { kind: 'rush', blocker: 'RT' },
}

/** Where a defender wants to be right now. */
export function wants(id: DefenderId, me: Vec, seen: Seen): Vec {
  const job = COVER_3[id]
  if (job.kind === 'rush') {
    // Pressed against his blocker, on the far side from the quarterback.
    const man = seen[job.blocker]
    const d = distance(man, seen.QB) || 1
    return { x: man.x + ((man.x - seen.QB.x) / d) * 1.15, y: man.y + ((man.y - seen.QB.y) / d) * 1.15 }
  }
  if (job.kind === 'deep') {
    // Rule one of Cover 3: never let anyone behind you. Stay above the deepest player in your third.
    const inside = RECEIVERS.map((r) => seen[r]).filter((r) => r.x > job.from && r.x < job.to && r.y > 2 && r.vy > 5 && r.vy > 3 * Math.abs(r.vx))
    if (!inside.length) return { x: job.home.x, y: Math.max(job.home.y, me.y) }
    const deepest = Math.max(...inside.map((r) => r.y))
    const man = inside
      .filter((r) => r.y > deepest - 4)
      .reduce((a, b) => (Math.abs(a.x - job.home.x) < Math.abs(b.x - job.home.x) ? a : b))
    return { x: man.x * 0.8 + job.home.x * 0.2, y: Math.max(man.y + 4.5, Math.min(me.y + 1.5, job.home.y)) }
  }
  // Short zones: drop to a spot, then step up to anyone who runs into the area.
  const near = RECEIVERS.map((r) => seen[r])
    .filter((r) => r.y > -2 && r.y < 8 && Math.abs(r.x - job.home.x) < 6 && Math.hypot(r.vx, r.vy) > 2 && Math.abs(r.vx) > Math.abs(r.vy))
    .sort((a, b) => distance(a, me) - distance(b, me))[0]
  return near ? { x: near.x + near.vx * 0.15, y: near.y + 1.6 } : job.home
}
