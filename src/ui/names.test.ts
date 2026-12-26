import { expect, it } from 'vitest'
import type { Play, Player } from '../engine'
import { dagger } from '../plays/v1/dagger'
import { nameOf, pickingOrder } from './names'

const player = (id: string, team: Player['team'], label: string, role: Player['role'], x: number): Player =>
  ({ id, team, label, role, start: { x, y: team === 'offense' ? -1 : 5 }, actions: [] })
const playOf = (players: Player[]): Play => ({ version: 1, id: 'names', name: 'Names', players })

it('names Dagger the way the old picker did, and every name is different', () => {
  const names = dagger.players.map((p) => nameOf(dagger, p))
  expect(names.slice(0, 11)).toEqual([
    'Receiver X', 'Receiver H', 'Left tackle', 'Left guard', 'Center', 'Right guard', 'Right tackle',
    'Tight end Y', 'Receiver Z', 'Quarterback', 'Running back',
  ])
  expect(new Set(names).size).toBe(names.length)
  expect(names).toContain('Left cornerback')
  expect(names).toContain('Right cornerback')
})

it('reads line labels as line names only on offense', () => {
  const play = playOf([player('o', 'offense', 'C', 'OL', 0), player('d', 'defense', 'C', 'CB', 0), player('t', 'defense', 'LT', 'LB', -3)])
  expect(nameOf(play, play.players[0])).toBe('Center')
  expect(nameOf(play, play.players[1])).toBe('Cornerback C')
  expect(nameOf(play, play.players[2])).toBe('Linebacker LT')
})

it('tells apart teammates who share a label: by side, then by number', () => {
  const play = playOf([
    player('a', 'defense', 'CB', 'CB', -20), player('b', 'defense', 'CB', 'CB', 20),
    player('c', 'offense', 'W', 'WR', 10), player('d', 'offense', 'W', 'WR', 15), player('e', 'offense', 'W', 'WR', 0),
  ])
  expect(play.players.map((p) => nameOf(play, p))).toEqual([
    'Left cornerback', 'Right cornerback', 'Right receiver W 1', 'Right receiver W 2', 'Middle receiver W',
  ])
})

it('lists offense first with the line last, then defense, each in the play order', () => {
  const play = playOf([
    player('d1', 'defense', 'D', 'DL', 0), player('lt', 'offense', 'LT', 'OL', -4), player('x', 'offense', 'X', 'WR', -20),
    player('qb', 'offense', 'QB', 'QB', 0), player('d2', 'defense', 'S', 'S', 0),
  ])
  expect(pickingOrder(play).map((p) => p.id)).toEqual(['x', 'qb', 'lt', 'd1', 'd2'])
})
