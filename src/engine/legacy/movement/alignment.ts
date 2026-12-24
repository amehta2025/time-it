import type { DEFENSES, FORMATIONS, PlayerId } from '../schema/play'
import type { Body, Vec } from './path'

/**
 * The 11 defenders. Left and right are the offense's left and right.
 * LE, LDT, RDT, RE: linemen. WLB, MLB: linebackers. NB: nickel back. SS, FS: safeties. LCB, RCB: cornerbacks.
 */
export const DEFENDER_IDS = ['LE', 'LDT', 'RDT', 'RE', 'WLB', 'MLB', 'NB', 'SS', 'LCB', 'RCB', 'FS'] as const
export type DefenderId = (typeof DEFENDER_IDS)[number]
export type AnyPlayerId = PlayerId | DefenderId

/** Where the offense lines up. The ball is at (0, 0). */
export const OFFENSE: Record<(typeof FORMATIONS)[number], Record<PlayerId, Vec>> = {
  'gun-doubles': {
    X: { x: -20, y: -1.2 },
    H: { x: -12, y: -2.2 },
    LT: { x: -4.4, y: -1.6 },
    LG: { x: -2.2, y: -1.4 },
    C: { x: 0, y: -1.2 },
    RG: { x: 2.2, y: -1.4 },
    RT: { x: 4.4, y: -1.6 },
    Y: { x: 6.8, y: -1.4 },
    Z: { x: 18.5, y: -2.2 },
    QB: { x: 0, y: -6.2 },
    RB: { x: 3.6, y: -6.4 },
  },
}

export const DEFENSE: Record<(typeof DEFENSES)[number], Record<DefenderId, Vec>> = {
  'cover-3': {
    LE: { x: -5.4, y: 1.4 },
    LDT: { x: -1.2, y: 1.4 },
    RDT: { x: 1.8, y: 1.4 },
    RE: { x: 5, y: 1.4 },
    WLB: { x: -3.4, y: 5.4 },
    MLB: { x: 2.4, y: 5.4 },
    NB: { x: -10.6, y: 5.8 },
    SS: { x: 9.4, y: 6.4 },
    LCB: { x: -22.2, y: 8 },
    RCB: { x: 21, y: 8 },
    FS: { x: 0, y: 13 },
  },
}

const receiver: Body = { top: 8.8, accel: 6.8, brake: 9, grip: 15 }
const back: Body = { top: 8.4, accel: 6.8, brake: 9, grip: 14 }
const tightEnd: Body = { top: 7.8, accel: 6, brake: 8, grip: 12 }
const corner: Body = { top: 8.8, accel: 6.5, brake: 9, grip: 15 }
const linebacker: Body = { top: 7.8, accel: 6, brake: 8, grip: 12 }
const lineman: Body = { top: 5.2, accel: 4.5, brake: 6, grip: 9 }

/** Realistic limits for each player, in yards and seconds. 8.8 yards a second is 18 mph. */
export const BODIES: Record<AnyPlayerId, Body> = {
  QB: { top: 5, accel: 7, brake: 8, grip: 10 },
  RB: back,
  X: receiver, H: receiver, Z: receiver, Y: tightEnd,
  LT: lineman, LG: lineman, C: lineman, RG: lineman, RT: lineman,
  LE: lineman, LDT: lineman, RDT: lineman, RE: lineman,
  WLB: linebacker, MLB: linebacker, NB: corner, SS: corner,
  LCB: corner, RCB: corner, FS: corner,
}
