import { describe, expect, it } from 'vitest'
import { parsePlay, type Play } from '../engine'
import { FORMATIONS } from './formations'

/** The formation as a play on its own, every player staying put. */
const alone = (f: (typeof FORMATIONS)[number]): Play => ({
  version: 1, id: f.id, name: f.name,
  players: f.spots.map(({ label, role, x, y }, i) => ({ id: `p${i}`, team: f.team, label, role, start: { x, y }, actions: [] })),
})

describe('formations', () => {
  it.each(FORMATIONS)('$name is 11 players who make a valid play', (f) => {
    expect(f.spots).toHaveLength(11)
    expect(parsePlay(alone(f)).ok).toBe(true)
  })

  it.each(FORMATIONS)('$name lines up on its own side of the ball, everyone at least a yard apart', (f) => {
    for (const s of f.spots) expect(f.team === 'offense' ? s.y < 0 : s.y > 0).toBe(true)
    for (const [i, a] of f.spots.entries()) {
      for (const b of f.spots.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(1)
    }
  })

  it('has offense and defense, with unique ids', () => {
    expect(new Set(FORMATIONS.map(f => f.id)).size).toBe(FORMATIONS.length)
    expect(FORMATIONS.some(f => f.team === 'offense')).toBe(true)
    expect(FORMATIONS.some(f => f.team === 'defense')).toBe(true)
  })

  it('gives every offense one quarterback and five linemen', () => {
    for (const f of FORMATIONS.filter(f => f.team === 'offense')) {
      expect(f.spots.filter(s => s.role === 'QB')).toHaveLength(1)
      expect(f.spots.filter(s => s.role === 'OL')).toHaveLength(5)
    }
  })
})
