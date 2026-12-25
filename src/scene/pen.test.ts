import { describe, expect, it } from 'vitest'
import { parsePlay, PLAYER_IDS } from '../engine/legacy'
import { dagger } from '../plays/dagger'
import { drawPage } from './drawPage'
import { textWidth, write } from './lettering'
import { Pen } from './pen'

const draw = () => drawPage(parsePlay(dagger))
const points = (pen: Pen) => pen.geometry().attributes.position.array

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
    expect(points(draw().marks)).toEqual(points(draw().marks))
  })
  it('never makes a broken point', () => {
    const { routes, ...rest } = draw()
    for (const pen of [...Object.values(rest), ...Object.values(routes)]) expect(points(pen).every(Number.isFinite)).toBe(true)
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

it('keeps every route on the page', () => {
  const { routes } = draw()
  for (const id of PLAYER_IDS) {
    const p = points(routes[id])
    for (let i = 0; i < p.length; i += 3) {
      expect(Math.abs(p[i]), id).toBeLessThan(25)
      expect(-p[i + 2], id).toBeLessThan(26.5)
    }
  }
})
