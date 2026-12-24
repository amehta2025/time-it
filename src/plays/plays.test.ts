import { describe, expect, it } from 'vitest'
import { parsePlay, PlayError, PLAYER_IDS } from '../engine/legacy'
import { counter } from './counter'
import { dagger } from './dagger'
import { mesh } from './mesh'

/** A copy of Dagger with one thing changed, typed loosely so tests can break it. */
// oxlint-disable-next-line typescript/no-explicit-any
function broken(change: (play: any) => void) {
  const copy = structuredClone(dagger)
  change(copy)
  try {
    parsePlay(copy)
  } catch (e) {
    if (e instanceof PlayError) return e.problems
    throw e
  }
  return []
}

describe('real plays', () => {
  it.each([dagger, mesh, counter])('$name passes the check', (play) => {
    expect(Object.keys(parsePlay(play).assignments).sort()).toEqual([...PLAYER_IDS].sort())
  })
  it('fits a player with two steps, crossing receivers and a pulling guard', () => {
    expect(dagger.assignments.RB.steps).toHaveLength(2)
    expect(mesh.assignments.H.steps[0]).not.toEqual(mesh.assignments.Y.steps[0])
    expect(counter.assignments.LG.steps[0]).toMatchObject({ do: 'pull', side: 'right' })
  })
})

describe('broken plays name the player and the problem', () => {
  it('missing player', () => {
    expect(broken((p) => delete p.assignments.Z)).toEqual(['Z: this player is missing'])
  })
  it('unknown route', () => {
    expect(broken((p) => (p.assignments.X.steps[0].route = 'zigzag'))).toEqual(['X, step 1 route: "zigzag" is not an option'])
  })
  it('negative depth', () => {
    expect(broken((p) => (p.assignments.X.steps[0].depth = -15))).toEqual(['X, step 1 depth: must be more than 0 yards'])
  })
  it('missing depth', () => {
    expect(broken((p) => delete p.assignments.X.steps[0].depth)).toEqual(['X, step 1 depth: this is missing'])
  })
  it('empty reason', () => {
    expect(broken((p) => (p.assignments.H.why = ' '))).toEqual(['H, why: cannot be empty'])
  })
  it('extra player', () => {
    expect(broken((p) => (p.assignments.Q = p.assignments.X))[0]).toContain('Q')
  })
  it('quarterback looking at someone who is blocking', () => {
    expect(broken((p) => (p.assignments.QB.steps[1].order = ['C']))).toEqual(['QB, step 2: looks at C, but C has no route'])
  })
  it('hand-off to someone who never runs with it', () => {
    expect(broken((p) => (p.assignments.QB.steps = [{ do: 'hand-off', to: 'RB' }]))).toEqual([
      'QB, step 1: hands off to RB, but RB never carries the ball',
    ])
  })
  it('something that is not a play', () => {
    expect(() => parsePlay(null)).toThrow(PlayError)
  })
})
