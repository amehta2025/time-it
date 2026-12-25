/// <reference types="node" />
import { cpuUsage } from 'node:process'
import { expect, it } from 'vitest'
import { DT, eventsOf, stateAt, type Play } from '..'

function denseRoster(): Play {
  return {
    version: 1, id: 'dense', name: 'Dense paths',
    ball: { events: [
      { type: 'snap', to: '0' },
      { type: 'handoff', to: '1', at: 0.75 },
      { type: 'throw', to: '20', at: 2 },
    ] },
    players: Array.from({ length: 22 }, (_, i) => {
      const x = -i / 2
      const path = Array.from({ length: 200 }, (_, j) => {
        const u = (j + 1) / 200
        return { x: x + 3 * Math.sin(2 * Math.PI * u), y: 40 * u }
      })
      return {
        id: String(i), label: 'X', role: 'WR', team: 'offense', start: { x, y: 0 },
        actions: [{ do: 'run', path }, { do: 'wait', at: 6, for: 1 }],
      }
    }),
  }
}

function cpuMilliseconds(since: ReturnType<typeof cpuUsage>) {
  const { user, system } = cpuUsage(since)
  return (user + system) / 1000
}

it('meets cold and warm budgets for 22 independent 200-point paths over eight seconds', () => {
  // Preserve the first-call wall-time limit before warming the runtime.
  // A single CPU reading includes other threads compiling the test module.
  const coldPlay = denseRoster()
  const start = performance.now()
  const { end, ball } = eventsOf(coldPlay)
  const first = performance.now() - start
  expect(end).toBe(8)
  expect(ball.map(row => row.valid)).toEqual([true, true, true])

  function simulate(p: Play) {
    eventsOf(p)
    for (let frame = 0; frame < 480; frame++) stateAt(p, frame * DT)
  }
  for (let i = 0; i < 10; i++) simulate(denseRoster())

  // Vitest runs this file in its own fork. Process CPU time excludes
  // time waiting for other test files to run on the same machine.
  // On Windows a single CPU clock tick can be nearly 16 ms. Average a
  // batch per sample for resolution. Every simulation starts uncached.
  const samples = Array.from({ length: 11 }, () => {
    const plays = Array.from({ length: 12 }, denseRoster)
    const before = cpuUsage()
    for (const play of plays) simulate(play)
    return cpuMilliseconds(before) / plays.length
  })
  const warm = samples.sort((a, b) => a - b)[5]
  console.info('Dense simulation ms', { coldWall: first, warmCPU: warm })
  expect(first).toBeLessThan(50)
  expect(warm).toBeLessThan(16)
})
