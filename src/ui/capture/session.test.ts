import { expect, it } from 'vitest'
import { names, reachAt, type Fixture } from '../../engine/stroke/fixtures/format'
import { advance, append, layout, resume, sequence, type Sample } from './session'

it('balances the seeded queue by route and side, including defense and free drawings', () => {
  expect(sequence).toHaveLength(108)
  for (const sign of [-1, 1]) {
    const side = sequence.filter(p => Math.sign(p.origin.x) === sign)
    for (const label of names) expect(side.filter(p => p.label === label && p.team === 'offense')).toHaveLength(4)
    expect(side.filter(p => p.team === 'defense')).toHaveLength(5)
    expect(side.filter(p => p.team === 'offense' && p.label === 'none')).toHaveLength(5)
  }
})

it('matches Draw at 390 by 844 and leaves the pen offset in raw samples', () => {
  for (const team of ['offense', 'defense'] as const) {
    const prompt = sequence.find(p => p.team === team)!
    const { scale, pen, mark, sample, reach } = layout(390, 844 - 440, prompt)
    expect(scale).toBeCloseTo(7.8)
    expect(mark.x).toBeCloseTo(195 + prompt.origin.x * 7.8)
    expect(mark.y).toBeCloseTo(202 + (13.5 - prompt.origin.y) * 7.8)
    expect(mark.y - pen.y).toBeCloseTo(team === 'offense' ? 44 : -44)
    expect(reach * scale).toBeCloseTo(56)
    expect(reachAt(30)).toBeCloseTo(2.9)
    const points: Sample[] = [sample(pen, 0)]
    const end = { x: pen.x, y: pen.y - 78 }
    append(points, sample(end, 0.5))
    append(points, sample(end, 0.6), true)
    expect(points).toHaveLength(2)
    expect(points[1][1] - points[0][1]).toBeCloseTo(10)
    expect(points[1][2]).toBe(0.5)
    expect(points[0][1]).not.toBe(prompt.origin.y)
  }
})

it('resumes a draft or a skipped prompt and rejects corrupt progress', () => {
  const sample = (i: number): Fixture => ({ ...sequence[i], author: 'owner-phone',
    stroke: { points: [[1, 0, 0], [1, 2, 0.12]] } })
  const session = { kept: [sample(0), null], draft: sample(2) }
  expect(resume(JSON.stringify(session))).toEqual(session)
  const retry = { kept: sequence.map(() => null), draft: sample(1), retry: 1 }
  expect(resume(JSON.stringify(retry))).toEqual(retry)
  expect(() => resume(JSON.stringify({ ...retry, retry: -1 }))).toThrow()
  expect(() => resume(JSON.stringify({ ...session, draft: { ...sample(2), stroke: { points: [] } } }))).toThrow()
})

it('skipping during retry visits every later gap before offering another pass', () => {
  const kept = sequence.map((prompt, i): Fixture | null => [0, 3, 7].includes(i) ? null : {
    ...prompt, author: 'owner-phone', stroke: { points: [[0, 0, 0], [1, 2, 0.2]] },
  })
  const second = advance({ kept, draft: null, retry: 0 }, true)
  expect(second.retry).toBe(3)
  const third = advance({ ...second, draft: { ...kept[1]!, ...sequence[3] } }, false)
  expect(third.retry).toBe(7)
  const done = advance(third, true)
  expect(done.retry).toBeUndefined()
  expect(done.kept[3]).toEqual({ ...kept[1]!, ...sequence[3] })
  expect(done.kept.filter(f => !f)).toHaveLength(2)
  expect(kept[3]).toBeNull()
})
