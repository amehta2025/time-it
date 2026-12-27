/// <reference types="node" />
import { execFileSync } from 'node:child_process'
import { cpuUsage, execPath } from 'node:process'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'
import { DT, eventsOf, stateAt, type Action, type Play } from '..'

function roster(): Play {
  return {
    version: 1, id: 'dense', name: 'Dense paths',
    ball: { events: [
      { type: 'snap', to: '0' },
      { type: 'handoff', to: '1', at: 0.75 },
      { type: 'throw', to: '20', at: 2 },
    ] },
    players: Array.from({ length: 22 }, (_, i) => ({
      id: String(i), label: 'X', role: 'WR', team: 'offense', start: { x: -i / 2, y: 0 }, actions: [],
    })),
  }
}

function denseRoster(): Play {
  const p = roster()
  for (const player of p.players) {
    const path = Array.from({ length: 200 }, (_, j) => {
      const u = (j + 1) / 200
      return { x: player.start.x + 3 * Math.sin(2 * Math.PI * u), y: 40 * u }
    })
    player.actions = [{ do: 'run', path }, { do: 'wait', at: 6, for: 1 }]
  }
  return p
}

function interactions(): Play {
  const p = roster()
  p.id = 'interactions'
  p.players.forEach((player, i) => {
    const defense = i >= 11
    player.team = defense ? 'defense' : 'offense'
    player.role = defense ? 'LB' : 'WR'
    const x = i < 2 ? i : ((i % 11) - 5) * 3
    player.start = { x, y: defense ? 4 : i < 2 ? -5 : -1 }
    // Five linemen protect the full width against four converging rushers.
    // Release at 3 s so the authored runs finish inside the 8 s fixture.
    if (i >= 2 && i <= 6) {
      player.role = 'OL'
      player.start = { x: [-4.4, -2.2, 0, 2.2, 4.4][i - 2], y: [-1.6, -1.4, -1.2, -1.4, -1.6][i - 2] }
      player.actions = [{ do: 'block', for: 3 }]
      return
    }
    if (i >= 13 && i <= 16) {
      player.role = 'DL'
      const from = [-5.4, -1.2, 1.8, 5][i - 13]
      player.start = { x: from, y: 1.4 }
      player.actions = [{ do: 'run', path: [{ x: from / 2, y: -6 }] }]
      return
    }
    let action: Action
    if (i < 2 || i >= 17) {
      const y = defense ? 5 : -5
      action = { do: 'guard', area: { x: [x - 4, x + 4], y: [y - 4, y + 6] } }
    } else if (i === 7) {
      action = { do: 'block', target: '18' }
    } else {
      action = { do: 'follow', target: i < 11 ? String(i + 11) : '0' }
    }
    player.actions = [{ ...action, for: 7 }]
  })
  return p
}

function cpuMilliseconds({ user, system }: ReturnType<typeof cpuUsage>) {
  return (user + system) / 1000
}

const fixtures = [
  { name: denseRoster.name, make: denseRoster, coldMs: 50 },
  // Full-line contact is a heavier stress case than the spec section 5 workload.
  // Across 12 CI jobs the cold medians ranged from 32.884 to 61.804 ms.
  // Four Windows CPU ticks are about 62.5 ms. Five still exceed this limit.
  { name: interactions.name, make: interactions, coldMs: 70 },
]

it.each(fixtures)('keeps median cold CPU under $coldMs ms across five fresh processes for $name', { timeout: 30_000 }, ({ make: fixture, coldMs }) => {
  const worker = fileURLToPath(new URL('./performance-cold.test-helper.mjs', import.meta.url))
  const cwd = fileURLToPath(new URL('../../../', import.meta.url))
  const input = JSON.stringify(fixture())
  const expectedTimer = typeof process.threadCpuUsage === 'function' ? 'thread' : 'process'
  const samples = Array.from({ length: 5 }, () => {
    const output = execFileSync(execPath, [worker], { cwd, input, encoding: 'utf8', timeout: 10_000 })
    const { ms, timer }: { ms: number; timer: string } = JSON.parse(output)
    expect(timer).toBe(expectedTimer)
    expect(Number.isFinite(ms) && ms >= 0).toBe(true)
    return ms
  })
  const median = [...samples].sort((a, b) => a - b)[2]
  console.info(fixture.name, 'Cold CPU ms', expectedTimer, samples.join(', '), 'median', median)
  expect(median).toBeLessThan(coldMs)
})

it.each(fixtures)('meets the warm CPU budget for 22 players over eight seconds for $name', ({ make: fixture }) => {
  function simulate(p: Play) {
    eventsOf(p)
    for (let frame = 0; frame < 480; frame++) stateAt(p, frame * DT)
  }
  for (let i = 0; i < 10; i++) simulate(fixture())

  // Vitest runs this file in its own fork. Process CPU time excludes
  // time waiting for other test files to run on the same machine.
  // On Windows a single CPU clock tick can be nearly 16 ms. Average a
  // batch per sample for resolution. Every simulation starts uncached.
  const samples = Array.from({ length: 11 }, () => {
    const plays = Array.from({ length: 12 }, fixture)
    const before = cpuUsage()
    for (const play of plays) simulate(play)
    return cpuMilliseconds(cpuUsage(before)) / plays.length
  })
  const warm = samples.sort((a, b) => a - b)[5]
  console.info(fixture.name, 'Warm process CPU ms', warm)
  expect(warm).toBeLessThan(16)
})
