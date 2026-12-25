/// <reference types="node" />
import { execFileSync } from 'node:child_process'
import { cpuUsage, execPath } from 'node:process'
import { fileURLToPath } from 'node:url'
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

function cpuMilliseconds({ user, system }: ReturnType<typeof cpuUsage>) {
  return (user + system) / 1000
}

it('keeps median cold CPU under 50 ms across five fresh Node processes', { timeout: 30_000 }, () => {
  const worker = fileURLToPath(new URL('./performance-cold.mjs', import.meta.url))
  const input = JSON.stringify(denseRoster())
  const expectedTimer = typeof process.threadCpuUsage === 'function' ? 'thread' : 'process'
  const samples = Array.from({ length: 5 }, () => {
    const output = execFileSync(execPath, [worker], { input, encoding: 'utf8', timeout: 10_000 })
    const { ms, timer }: { ms: number; timer: string } = JSON.parse(output)
    expect(timer).toBe(expectedTimer)
    expect(Number.isFinite(ms) && ms >= 0).toBe(true)
    return ms
  })
  const median = [...samples].sort((a, b) => a - b)[2]
  console.info('Cold CPU ms', expectedTimer, samples.join(', '), 'median', median)
  expect(median).toBeLessThan(50)
})

it('meets the warm CPU budget for 22 independent 200-point paths over eight seconds', () => {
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
    return cpuMilliseconds(cpuUsage(before)) / plays.length
  })
  const warm = samples.sort((a, b) => a - b)[5]
  console.info('Warm process CPU ms', warm)
  expect(warm).toBeLessThan(16)
})
