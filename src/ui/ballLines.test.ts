import { expect, it } from 'vitest'
import type { Play } from '../engine'
import { dagger } from '../plays/v1/dagger'
import { eventLine, giverOf } from './ballLines'

it('says each ball event as one plain line, naming who gives the ball and who gets it', () => {
  const play: Play = { ...dagger, ball: { events: [
    { type: 'snap', to: 'QB' }, { type: 'handoff', to: 'RB', at: 0.85 }, { type: 'throw', to: 'X', at: 2.1 },
  ] } }
  expect([0, 1, 2].map((i) => eventLine(play, i))).toEqual([
    'Snap to QB', 'At 0.85 s, QB hands off to RB', 'At 2.1 s, RB throws to X',
  ])
  expect(giverOf(play, 0)).toBeNull()
  expect(giverOf(play, 2)).toBe('RB')
  expect(eventLine(play, 3)).toBe('')
})
