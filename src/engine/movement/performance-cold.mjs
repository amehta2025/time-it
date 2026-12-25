import assert from 'node:assert/strict'
import { json } from 'node:stream/consumers'
import { runnerImport } from 'vite'

// Load the TypeScript entry point and fixture before starting the clock.
// This process runs exactly one uncached simulation.
const { module: { eventsOf } } = await runnerImport('./src/engine/index.ts')
const play = await json(process.stdin)
const clock = process.threadCpuUsage ?? process.cpuUsage
const start = clock()
const { end, ball } = eventsOf(play)
const { user, system } = clock(start)

assert.equal(end, 8)
assert.deepEqual(ball.map(row => row.valid), [true, true, true])
process.stdout.write(JSON.stringify({
  ms: (user + system) / 1000,
  timer: clock === process.cpuUsage ? 'process' : 'thread',
}))
