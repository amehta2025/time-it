import { afterEach, expect, it } from 'vitest'
import { parsePlay } from '..'
import { registerMigrationForTest } from './parsePlay'

// SYNTHETIC formats. Version 1 is the first real format and no real migration exists yet, so these tests register
// made-up older versions to prove the runner: version 0 called the play's name "title", and version -1 also wrote
// teams as "O" and "D". The fixtures below are kept as they are, the way real migration fixtures will be.

const fixtureV0 = {
  version: 0, id: 'synthetic', title: 'Synthetic',
  players: [{ id: 'x', team: 'offense', label: 'X', role: 'WR', start: { x: -10, y: -1 }, actions: [] }],
}
const fixtureMinus1 = { ...fixtureV0, version: -1, players: [{ ...fixtureV0.players[0], team: 'O' }] }
const expected = {
  version: 1, id: 'synthetic', name: 'Synthetic',
  players: [{ id: 'x', team: 'offense', label: 'X', role: 'WR', start: { x: -10, y: -1 }, actions: [] }],
}

type Loose = Record<string, unknown> & { players: Record<string, unknown>[] }
const applied: number[] = []
const titleToName = (input: unknown) => {
  applied.push(0)
  const { title, ...rest } = input as Loose
  return { ...rest, version: 1, name: title }
}
const lettersToTeams = (input: unknown) => {
  applied.push(-1)
  const play = input as Loose
  return { ...play, version: 0, players: play.players.map(p => ({ ...p, team: p.team === 'O' ? 'offense' : 'defense' })) }
}

function frozen<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const inner of Object.values(value)) frozen(inner)
    Object.freeze(value)
  }
  return value
}

const undo: (() => void)[] = []
const register = (from: number, step: (input: unknown) => unknown) => undo.push(registerMigrationForTest(from, step))

afterEach(() => {
  for (const remove of undo.splice(0)) remove()
  applied.length = 0
})

it('has no real migrations: version 1 is the first format', () => {
  expect(parsePlay(structuredClone(fixtureV0))).toMatchObject({ ok: false, problems: [{ code: 'unsupported-version' }] })
})

it('runs a migration before checking, and leaves the input alone', () => {
  register(0, titleToName)
  const input = frozen(structuredClone(fixtureV0))
  expect(parsePlay(input)).toEqual({ ok: true, play: expected })
  expect(input).toEqual(fixtureV0)
})

it('runs every step in order, oldest first', () => {
  register(0, titleToName)
  register(-1, lettersToTeams)
  expect(parsePlay(structuredClone(fixtureMinus1))).toEqual({ ok: true, play: expected })
  expect(applied).toEqual([-1, 0])
})

it('refuses a version with a missing step instead of guessing', () => {
  register(0, titleToName)
  const result = parsePlay(structuredClone(fixtureMinus1))
  expect(result).toMatchObject({ ok: false, problems: [{ code: 'unsupported-version' }] })
  expect(applied).toEqual([])
})

it('removes a test step when asked, and refuses to register one twice', () => {
  const remove = registerMigrationForTest(0, titleToName)
  expect(() => registerMigrationForTest(0, titleToName)).toThrow()
  remove()
  expect(parsePlay(structuredClone(fixtureV0)).ok).toBe(false)
})

it('checks what a migration produces like any other play, naming the player', () => {
  // A step that loses the team would leave the player broken. The check reports it rather than letting it through.
  register(0, input => {
    const { title, ...rest } = input as Loose
    return { ...rest, version: 1, name: title, players: rest.players.map(({ team: _team, ...p }) => p) }
  })
  const result = parsePlay(structuredClone(fixtureV0))
  expect(result.ok).toBe(false)
  if (!result.ok) expect(result.problems).toEqual([expect.objectContaining({ player: 'x', where: ['players', 0, 'team'] })])
})
