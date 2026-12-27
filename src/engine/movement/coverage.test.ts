import { expect, it, vi } from 'vitest'
import { counter } from '../../plays/v1/counter'
import { dagger } from '../../plays/v1/dagger'
import { mesh } from '../../plays/v1/mesh'
import { DT, eventsOf, parsePlay, stateAt } from '..'
import { Trace } from './trace'
import { CoverageFacing } from './simulation'
import { angleTo, turn } from './geometry'

it('stays in a run at 5 yd/s and resumes backpedaling only below 4.5 yd/s', () => {
  // The defender runs directly away from his target throughout. Allow the
  // half-second hold to expire so only the speed threshold controls re-entry.
  const trace = new Trace({ x: 0, y: 0 }, 0, 2)
  trace.last = Math.round(2 / DT)
  trace.dir.fill(0)
  const mode = new CoverageFacing()
  function backing(t: number, speed: number) {
    const frame = Math.round(t / DT)
    trace.speed[frame] = speed
    return mode.backpedal(frame, trace, frame, 0, Math.PI)
  }
  expect(backing(0, 6)).toBe(false)
  expect(backing(1, 5)).toBe(false)
  expect(backing(1.1, 4.5)).toBe(false)
  expect(backing(1.2, 4.4)).toBe(true)
})

// Unwrap each tick before measuring the two legs of a reversal across +/- pi.
function largestReversal(angles: number[]) {
  let largest = 0
  const window = Math.round(0.6 / DT)
  for (let i = 0; i < angles.length; i++) {
    let low = angles[i], high = low
    for (let j = i + 1; j <= i + window && j < angles.length; j++) {
      low = Math.min(low, angles[j])
      high = Math.max(high, angles[j])
      largest = Math.max(largest, high - Math.max(angles[i], angles[j]), Math.min(angles[i], angles[j]) - low)
    }
  }
  return largest
}

it('keeps both short Dagger drops square to the QB through their speed peaks', () => {
  const parsed = parsePlay(dagger)
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.problems))
  for (const t of [1, 1.13, 1.3, 1.5]) {
    const { RCB, FS, QB } = stateAt(parsed.play, t)
    for (const defender of [RCB, FS]) {
      expect(turn(defender.facing, angleTo(defender, QB))).toBeCloseTo(0)
    }
  }
})

it.each([dagger, mesh, counter])('$name defenders hold coverage turns without swinging back', example => {
  const parsed = parsePlay(example)
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.problems))
  const play = parsed.play
  // Both choices can yield the same visible heading while a turn is in
  // progress. Check the actual mode decisions as well as the rendered angles.
  const modes = vi.spyOn(CoverageFacing.prototype, 'backpedal')
  try {
    eventsOf(play)
    const last = new Map<CoverageFacing, { frame: number; backing: boolean }>()
    modes.mock.calls.forEach(([frame], i) => {
      const player = modes.mock.contexts[i] as CoverageFacing
      const backing = modes.mock.results[i].value
      const prior = last.get(player)
      if (prior?.backing === backing) return
      if (prior) expect((frame - prior.frame) * DT).toBeGreaterThanOrEqual(0.5)
      last.set(player, { frame, backing })
    })
    expect(last.size).toBeGreaterThan(0)
  } finally {
    modes.mockRestore()
  }
  const { end } = eventsOf(play)
  const frames = Array.from({ length: Math.ceil(end / DT) + 1 }, (_, i) => stateAt(play, i * DT))
  for (const { id, team, actions } of play.players) {
    if (team !== 'defense' || !actions?.some(a => a.do === 'guard' || a.do === 'follow')) continue
    const angles = [frames[0][id].facing]
    for (let i = 1; i < frames.length; i++) {
      angles.push(angles[i - 1] + turn(frames[i - 1][id].facing, frames[i][id].facing))
    }
    expect(largestReversal(angles), id).toBeLessThanOrEqual(Math.PI / 2)
  }
})
