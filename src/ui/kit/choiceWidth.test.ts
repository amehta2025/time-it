import { expect, it } from 'vitest'
import { choiceWidth, TARGET } from './choiceWidth'

it('shares the row when every choice fits, and is never under 44 px', () => {
  // A 390 px phone leaves 358 px for the row.
  expect(choiceWidth(358, 1)).toBe(358)
  expect(choiceWidth(358, 8)).toBe(358 / 8)
  for (const room of [100, 358, 620]) for (let count = 1; count <= 30; count++) expect(choiceWidth(room, count)).toBeGreaterThanOrEqual(TARGET)
})

it('shows half a choice more than a whole number when the row scrolls, at both ends', () => {
  for (const room of [358, 620]) {
    for (const count of [9, 11, 22, 30]) {
      const width = choiceWidth(room, count)
      if (count * TARGET <= room) continue
      // At the start the right edge falls half way through a choice.
      expect((room / width) % 1).toBeCloseTo(0.5, 9)
      // At the end the left edge does too.
      expect(((count * width - room) / width) % 1).toBeCloseTo(0.5, 9)
    }
  }
})
