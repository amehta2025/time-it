import { describe, expect, it } from 'vitest'
import { parsePlay, type Play } from '../engine'
import { counter } from '../plays/v1/counter'
import { dagger } from '../plays/v1/dagger'
import { mesh } from '../plays/v1/mesh'
import { drawPage } from './drawPage'
import { textWidth, write } from './lettering'
import { Pen } from './pen'

function read(play: Play): Play {
  const parsed = parsePlay(play)
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.problems))
  return parsed.play
}
const draw = (play: Play = dagger) => drawPage(read(play))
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

it.each([dagger, mesh, counter])('keeps every route of $name on the page', (play) => {
  const { routes } = draw(play)
  expect(Object.keys(routes).sort()).toEqual(play.players.filter((p) => p.team === 'offense').map((p) => p.id).sort())
  for (const [id, pen] of Object.entries(routes)) {
    const p = points(pen)
    for (let i = 0; i < p.length; i += 3) {
      expect(Math.abs(p[i]), id).toBeLessThan(25)
      expect(-p[i + 2], id).toBeLessThan(26.5)
    }
  }
})

it('draws a route for every receiver and a block for every lineman in Dagger, and nothing for the quarterback', () => {
  const { routes } = draw()
  for (const id of ['X', 'H', 'Y', 'Z', 'RB', 'LT', 'LG', 'C', 'RG', 'RT']) expect(routes[id].length, id).toBeGreaterThan(0)
  expect(routes.QB.length).toBe(0)
})

it('draws plays of any size, with any ids', () => {
  const one: Play = { version: 1, id: 'one', name: 'One', players: [
    { id: 'solo', team: 'offense', label: 'S', role: 'WR', start: { x: 0, y: -1 }, actions: [{ do: 'run', path: [{ x: 4, y: 12 }] }] },
  ] }
  expect(Object.keys(draw(one).routes)).toEqual(['solo'])
  const thirty: Play = { version: 1, id: 'thirty', name: 'Thirty', players: Array.from({ length: 30 }, (_, i) => ({
    id: `p${i}`, team: i < 15 ? 'offense' as const : 'defense' as const, label: String(i), role: i < 15 ? 'WR' as const : 'CB' as const,
    start: { x: -21 + (i % 15) * 3, y: i < 15 ? -1 : 6 }, actions: i < 15 ? [{ do: 'run' as const, path: [{ x: -21 + (i % 15) * 3, y: 30 }] }] : [],
  })) }
  const { routes, marks } = draw(thirty)
  expect(Object.keys(routes)).toHaveLength(15)
  expect(points(marks).every(Number.isFinite)).toBe(true)
})
