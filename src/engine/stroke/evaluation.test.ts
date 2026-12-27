import { expect, it } from 'vitest'
import { ALWAYS_REACH, readStroke } from './read'
import { distance } from './geometry'
import { fixture, names, randomSource, reachAt, type Fixture } from './fixtures/format'
import { frechetWithin } from './fixtures/frechet'
import { shorterFit } from './fixtures/shorter'
import { synthetic } from './fixtures/synthetic'

// Drop the exported array into fixtures/ without transforming or relabelling it.
const files = import.meta.glob('./fixtures/*.json', { eager: true, import: 'default' })
const imported = Object.values(files).flatMap(data => fixture.array().parse(data))
const labels = [...names, 'none'] as const

function evaluate(samples: Fixture[]) {
  let faithful = 0, labelled = 0, correct = 0, defense = 0, named = 0, over = 0, missed = 0
  const counts: number[] = []
  const table = Object.fromEntries(labels.map(label => [label, Object.fromEntries(labels.map(guess => [guess, 0]))]))
  for (const { stroke, origin, team, device, label } of samples) {
    const reach = device?.pixelsPerYard ? reachAt(device.pixelsPerYard) : ALWAYS_REACH
    const result = readStroke(stroke, { team, at: origin, attach: 'always', reach })
    const guess = result?.route?.name ?? 'none'
    if (team === 'defense') {
      defense++
      if (result?.route) named++
    } else {
      table[label][guess]++
      if (label !== 'none') {
        labelled++
        if (guess === label) correct++
      }
    }
    counts.push(result?.path.length ?? 0)
    if (!result) continue
    // Compute the expected T13 translation independently of the reported shift.
    const [x0, y0] = stroke.points[0]
    const attached = distance(origin, { x: x0, y: y0 }) <= reach
    const drawn = stroke.points.map(([x, y]) => attached
      ? { x: x + (origin.x - x0), y: y + (origin.y - y0) } : { x, y })
    const path = attached ? [origin, ...result.path] : result.path
    if (attached === result.reached && frechetWithin(drawn, path)) faithful++
    if (result.path.length > 200) {
      over++
      const alternative = shorterFit(drawn, 200 + Number(attached))
      if (alternative && frechetWithin(drawn, alternative)) missed++
    }
  }
  return { total: samples.length, faithful, labelled, correct, defense, named, over, missed, counts, table }
}

function report(author: Fixture['author'], samples: Fixture[]) {
  const stats = evaluate(samples)
  const { total, faithful, labelled, correct, defense, named, over, missed, counts, table } = stats
  const rate = (n: number, d: number) => d ? n + '/' + d + ' (' + (100 * n / d).toFixed(2) + '%)' : 'no samples'
  const ordered = [...counts].sort((a, b) => a - b)
  console.log([
    author + ' | Frechet within 0.5 yd ' + rate(faithful, total),
    author + ' | labelled offense ' + rate(correct, labelled) + ' | defense stroke named ' + named + '/' + defense,
    author + ' | path points min/median/max ' + [ordered[0], ordered[Math.floor(total / 2)], ordered.at(-1)].join('/'),
    author + ' | over 200 ' + over + '/' + total + ' | shorter fit found ' + missed + '/' + total,
    author + ' | offense rows = prompt, columns = guess (none is free drawing or no guess)',
    [author, ...labels].join('\t'),
    ...labels.map(label => [author + ' ' + label, ...labels.map(guess => table[label][guess])].join('\t')),
  ].join('\n'))
  return stats
}

it('reports synthetic development data separately from owner-phone acceptance', () => {
  const generated = fixture.array().parse(synthetic())
  expect(generated).toEqual(synthetic())
  expect(generated.every(f => f.author === 'synthetic')).toBe(true)
  expect(generated.length).toBeGreaterThanOrEqual(100)
  const stats = report('synthetic', [...generated, ...imported.filter(f => f.author === 'synthetic')])
  expect(stats.faithful).toBe(stats.total)
  expect(stats.named).toBe(0)
})

it('checks T19 acceptance only on owner-phone strokes when supplied', () => {
  const real = imported.filter(f => f.author === 'owner-phone')
  if (!real.length) {
    console.log('owner-phone | 0 strokes. T19 acceptance pending real phone capture.')
    return
  }
  const stats = report('owner-phone', real)
  expect.soft(stats.total).toBeGreaterThanOrEqual(100)
  expect.soft(stats.faithful).toBe(stats.total)
  expect.soft(stats.labelled).toBeGreaterThan(0)
  expect.soft(stats.correct / stats.labelled).toBeGreaterThanOrEqual(0.9)
  expect.soft(stats.defense).toBeGreaterThan(0)
  expect.soft(stats.named).toBe(0)
  expect.soft(stats.missed).toBe(0)
})

it('counts a wrong prompt, free drawing, a tap and a defense stroke independently', () => {
  const go = synthetic().find(f => f.label === 'go')!
  const stats = evaluate([go, { ...go, label: 'out' }, { ...go, label: 'none' },
    { ...go, team: 'defense' }, { ...go, stroke: { points: [[0, 0, 0], [0, 0, 1]] } }])
  expect(stats).toMatchObject({ total: 5, faithful: 4, correct: 1, labelled: 3, defense: 1, named: 0 })
  expect(stats.table.out.go).toBe(1)
  expect(stats.table.none.go).toBe(1)
})

it('checks shorter witnesses in traversal order and counts the implicit origin separately', () => {
  const zigzag = Array.from({ length: 201 }, (_, i) => ({ x: i, y: (i % 2) * 4 }))
  expect(shorterFit(zigzag, 200)).toBeNull()
  expect(shorterFit(zigzag, 201)).toHaveLength(201)
  const line = Array.from({ length: 210 }, (_, i) => ({ x: i, y: 0 }))
  expect(shorterFit(line, 2)).toEqual([line[0], line.at(-1)])
})

it('detects a synthetic greedy overflow with a verified 200-point alternative', () => {
  // Deliberately adversarial control, separate from the noisy route templates.
  const random = randomSource(42)
  const points = Array.from({ length: 450 }, (_, i): [number, number, number] =>
    [random() * 3, i * 0.08, i / 100])
  const control: Fixture = {
    author: 'synthetic', label: 'none', team: 'defense',
    origin: { x: points[0][0], y: 0 }, stroke: { points },
  }
  const result = evaluate([control])
  expect(result).toMatchObject({ faithful: 1, over: 1, missed: 1, named: 0 })
})
