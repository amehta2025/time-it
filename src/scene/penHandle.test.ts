import { expect, it } from 'vitest'
import type { Player } from '../engine'
import { HANDLE_GAP, lineEnd, penHandle, wetPoints } from './penHandle'

const player = (actions: Player['actions'], team: Player['team'] = 'offense'): Player =>
  ({ id: 'w', team, label: 'W', role: team === 'offense' ? 'WR' : 'CB', start: { x: -12, y: -1 }, actions })

it('puts the pen at the end of his line, a little further the way it was going', () => {
  const run = player([{ do: 'run', path: [{ x: -12, y: 10 }, { x: -6, y: 10 }] }])
  expect(lineEnd(run)).toEqual({ x: -6, y: 10 })
  expect(penHandle(run)).toEqual({ x: -6 + HANDLE_GAP, y: 10 })
})

it('puts the pen in front of a player with no line yet: upfield on offense, toward the offense on defense', () => {
  expect(penHandle(player(null))).toEqual({ x: -12, y: -1 + HANDLE_GAP })
  expect(penHandle(player([], 'defense'))).toEqual({ x: -12, y: -1 - HANDLE_GAP })
})

it('moves the wet ink by the shift, sample by sample', () => {
  expect(wetPoints([[1, 2, 0], [3, 4, 0.1]], { x: -1, y: 0.5 })).toEqual([[0, 2.5], [2, 4.5]])
})
