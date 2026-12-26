import type { Action, Player } from '../../engine'
import { gunDoubles, nickel } from '../formations'

type Offense = 'X' | 'H' | 'LT' | 'LG' | 'C' | 'RG' | 'RT' | 'Y' | 'Z' | 'QB' | 'RB'
type Assignment = { actions: Action[]; job: string; why: string }

// Nickel has repeated DE, DT and CB labels. Keep distinct, stable ids in formation order.
const defenders = ['LE', 'LDT', 'RDT', 'RE', 'WLB', 'MLB', 'NB', 'SS', 'LCB', 'RCB', 'FS'] as const

export function lineup(offense: Record<Offense, Assignment>, defense: Record<typeof defenders[number], Action[]>): Player[] {
  const players: Player[] = gunDoubles.spots.map(({ label, role, x, y }) => ({
    id: label, label, role, team: 'offense', start: { x, y }, ...offense[label as Offense],
  }))
  nickel.spots.forEach(({ label, role, x, y }, i) => {
    const id = defenders[i]
    players.push({ id, label, role, team: 'defense', start: { x, y }, actions: defense[id] })
  })
  return players
}

export function passProtection() {
  return {
    LT: {
      job: 'Step back and keep the left end outside.',
      why: 'This protects the side the quarterback cannot see.',
      actions: [{ do: 'run', backpedal: true, path: [{ x: -5, y: -2.8 }] }, { do: 'block', target: 'LE' }],
    },
    LG: {
      job: 'Step back and block the tackle to your right.',
      why: 'He has a short path to the quarterback.',
      actions: [{ do: 'run', backpedal: true, path: [{ x: -2.4, y: -2.6 }] }, { do: 'block', target: 'LDT' }],
    },
    C: {
      job: 'Snap the ball and help the left guard.',
      why: 'Two blockers can keep the middle clear for the throw.',
      actions: [{ do: 'run', backpedal: true, path: [{ x: 0, y: -2.4 }] }, { do: 'block', target: 'LDT' }],
    },
    RG: {
      job: 'Step back and stop the tackle in front of you.',
      why: 'The quarterback needs room to step into the throw.',
      actions: [{ do: 'run', backpedal: true, path: [{ x: 2.4, y: -2.6 }] }, { do: 'block', target: 'RDT' }],
    },
    RT: {
      job: 'Step back and keep the right end outside.',
      why: 'A wider rush gives the quarterback more time.',
      actions: [{ do: 'run', backpedal: true, path: [{ x: 5, y: -2.8 }] }, { do: 'block', target: 'RE' }],
    },
  } satisfies Partial<Record<Offense, Assignment>>
}

export function fourManRush() {
  return {
    LE: [{ do: 'follow', at: 0.25, target: 'QB', offset: { x: -1.6, y: 0 } }],
    LDT: [{ do: 'follow', at: 0.25, target: 'QB', offset: { x: -2, y: 0 } }],
    RDT: [{ do: 'follow', at: 0.25, target: 'QB', offset: { x: 3, y: 0 } }],
    RE: [{ do: 'follow', at: 0.25, target: 'QB', offset: { x: 2, y: 0 } }],
  } satisfies Record<string, Action[]>
}
