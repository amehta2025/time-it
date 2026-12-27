import { expect, it } from 'vitest'
import type { Player } from '../engine'
import { HANDLE_GAP, HANDLE_PIXELS, handleGap, penHandle, penReach, wetPoints } from './penHandle'

const player = (actions: Player['actions'], team: Player['team'] = 'offense'): Player =>
  ({ id: 'w', team, label: 'W', role: team === 'offense' ? 'WR' : 'CB', start: { x: -12, y: -1 }, actions })

it('puts the pen a gap on from where his next run begins, the way his line was going', () => {
  const run = player([{ do: 'run', path: [{ x: -12, y: 10 }, { x: -6, y: 10 }] }])
  expect(penHandle(run, { x: -6, y: 10 }, 3)).toEqual({ x: -3, y: 10 })
})

it('puts the pen in front of a player with no line yet: upfield on offense, toward the offense on defense', () => {
  expect(penHandle(player(null), { x: -12, y: -1 }, 3)).toEqual({ x: -12, y: 2 })
  expect(penHandle(player([], 'defense'), { x: -12, y: -1 }, 3)).toEqual({ x: -12, y: -4 })
})

it('keeps the pen a whole touch target from his mark on screen, and never closer than the least gap', () => {
  // A 390 px phone shows the page at about 7.8 px a yard: 44 px is about 5.6 yards.
  expect(handleGap(7.8) * 7.8).toBeCloseTo(HANDLE_PIXELS, 9)
  // A wide screen at 30 px a yard: the least gap in yards is already more than 44 px.
  expect(handleGap(30)).toBe(HANDLE_GAP)
})

it("lets the pen reach as far as its handle plus a finger's slack", () => {
  // On a 390 px phone the handle is 44 px out, about 5.6 yards: the reach is 56 px, about 7.2 yards.
  expect(penReach(7.8) * 7.8).toBeCloseTo(44 + 12, 9)
  // At 30 px a yard the handle is the least gap, 2.5 yards, and the reach adds 12 px to it.
  expect(penReach(30)).toBeCloseTo(2.5 + 12 / 30, 9)
})

it('moves the wet ink by the shift, sample by sample', () => {
  expect(wetPoints([[1, 2, 0], [3, 4, 0.1]], { x: -1, y: 0.5 })).toEqual([[0, 2.5], [2, 4.5]])
})
