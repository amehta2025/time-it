/// <reference types="node" />
import { cpuUsage } from 'node:process'
import { expect, it } from 'vitest'
import { readStroke, type Stroke, type Vec } from '..'

// SYNTHETIC strokes, made by code. Each has 2,000 samples, about 20 seconds of drawing at 100 samples a second.
type Sample = [number, number, number]

const strokes: { name: string; points: Sample[] }[] = [
  {
    // The second review's case: dense back-and-forth that only fits down the middle, so the looser fit runs.
    name: 'dense back-and-forth',
    points: Array.from({ length: 2000 }, (_, i) => [i % 2 ? 0.49 : -0.49, i * 0.03, i / 100]),
  },
  {
    // Back-and-forth too wide for any fit within 200 points: every step of the looser fit runs, then gives up.
    name: 'wide back-and-forth',
    points: Array.from({ length: 2000 }, (_, i) => [i % 2 ? 2 : -2, i * 0.03, i / 100]),
  },
  {
    // Back-and-forth along a bend, where the middle is a curve.
    name: 'back-and-forth along a bend',
    points: Array.from({ length: 2000 }, (_, i) => [Math.sin(i / 200) * 8 + (i % 2 ? 0.45 : -0.45), i * 0.03, i / 100]),
  },
  {
    // A long smooth scribble, which the first, tighter fit handles.
    name: 'smooth scribble',
    points: Array.from({ length: 2000 }, (_, i) => [-5 + Math.sin(i / 9) * 6, -1 + i / 100, i / 100]),
  },
]

function cpuMilliseconds({ user, system }: ReturnType<typeof cpuUsage>) {
  return (user + system) / 1000
}

it.each(strokes)('reads a 2,000-sample stroke in under 16 ms of CPU, median, for $name', ({ points }) => {
  const stroke: Stroke = { points }
  const at: Vec = { x: points[0][0], y: points[0][1] }
  const read = () => readStroke(stroke, { at, team: 'offense' })
  for (let i = 0; i < 10; i++) read()

  // Vitest runs this file in its own fork. Process CPU time excludes time waiting for other test files to run on
  // the same machine. On Windows a single CPU clock tick can be nearly 16 ms, so each sample averages a batch.
  const samples = Array.from({ length: 11 }, () => {
    const batch = 20
    const before = cpuUsage()
    for (let i = 0; i < batch; i++) read()
    return cpuMilliseconds(cpuUsage(before)) / batch
  })
  const median = samples.sort((a, b) => a - b)[5]
  console.info('readStroke', points.length, 'samples, CPU ms median', median)
  expect(median).toBeLessThan(16)
})
