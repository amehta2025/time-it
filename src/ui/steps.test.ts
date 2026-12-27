import { expect, it } from 'vitest'
import { eventsOf, MAX_TIME, type Play } from '../engine'
import { dagger } from '../plays/v1/dagger'
import { num, stepLine, stepTimes } from './steps'

it('says each step as one plain line', () => {
  const x = dagger.players.find((p) => p.id === 'X')!
  expect(stepLine(dagger, x.actions![0])).toBe('Run an in, breaking at 15 yards')
  const lt = dagger.players.find((p) => p.id === 'LT')!
  expect(lt.actions!.map((a) => stepLine(dagger, a))).toEqual(['Run straight, backpedalling', 'Block DE to the end'])
  expect(stepLine(dagger, { do: 'wait', for: 0.5 })).toBe('Wait 0.5 s')
  expect(stepLine(dagger, { do: 'follow', target: 'ball', at: 0.3 })).toBe('At 0.3 s, follow the ball to the end')
  expect(stepLine(dagger, { do: 'block', for: 1 })).toBe('Block whoever comes for 1 s')
})

it('says numbers as stored, never rounded to a value the user did not set', () => {
  expect(num(1.25)).toBe('1.25')
  expect(num(0.04)).toBe('0.04')
  expect(num(2)).toBe('2')
  expect(stepLine(dagger, { do: 'wait', for: 0.04 })).toBe('Wait 0.04 s')
  expect(stepLine(dagger, { do: 'block', target: 'DE', for: 1.25, at: 0.05 })).toBe('At 0.05 s, block DE for 1.25 s')
})

it('keeps a step that would begin after the play ends at the end of the timeline, not beyond it', () => {
  // W waits longer than a play may last, then runs: the run would begin after MAX_TIME.
  const play: Play = { version: 1, id: 'late', name: 'Late', players: [
    { id: 'W', team: 'offense', label: 'W', role: 'WR', start: { x: 0, y: -1 }, actions: [
      { do: 'wait', for: 20 }, { do: 'wait', for: 5 }, { do: 'run', path: [{ x: 0, y: 10 }] },
    ] },
  ] }
  const { end } = eventsOf(play)
  expect(end).toBeLessThanOrEqual(MAX_TIME)
  const late = stepTimes(play, 'W', 2)!
  expect(late.begin).toBeLessThanOrEqual(end)
  expect(late.end).toBeLessThanOrEqual(end)
  expect(late.begin).toBeLessThanOrEqual(late.end)
})
