import { describe, expect, it } from 'vitest'
import { drawDagger } from './drawDagger'
import { defense, offense } from './fakePlay'
import { textWidth, write } from './lettering'
import { Pen } from './pen'

describe('the pen', () => {
  it('lays ink flat on the page, with downfield pointing away', () => {
    const pen = new Pen(1)
    pen.line([[3, 10], [3, 20]], { shake: 0 })
    const p = pen.geometry().attributes.position
    for (let i = 0; i < p.count; i++) {
      expect(p.getY(i)).toBe(0)
      expect(p.getX(i)).toBeCloseTo(3, 0)
      expect(p.getZ(i)).toBeLessThanOrEqual(-9.9)
    }
  })
  it('draws the same page every time', () => {
    expect(drawDagger().page.geometry().attributes.position.array).toEqual(drawDagger().page.geometry().attributes.position.array)
  })
  it('never makes a broken point', () => {
    const { page, play } = drawDagger()
    for (const pen of [page, play]) expect(pen.geometry().attributes.position.array.every(Number.isFinite)).toBe(true)
  })
  it('can write every capital and digit', () => {
    for (const char of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ012345') {
      const pen = new Pen(1)
      write(pen, char, [0, 0])
      expect(pen.length, char).toBeGreaterThan(0)
    }
    expect(textWidth('MM', 2)).toBeGreaterThan(textWidth('II', 2))
  })
})

it('puts 11 players on each side', () => {
  expect(offense).toHaveLength(11)
  expect(defense).toHaveLength(11)
})
