import { expect, it } from 'vitest'
import { parsePlay, type Play } from '..'

const example: Play = {
  "version": 1,
  "id": "quick-slant",
  "name": "Quick slant",
  "players": [
    { "id": "qb", "team": "offense", "label": "QB", "role": "QB", "start": { "x": 0, "y": -5 },
      "actions": [{ "do": "run", "path": [{ "x": 0, "y": -7 }], "backpedal": true }],
      "job": "Take three steps back and throw to X.", "why": "A quick throw beats the rush." },
    { "id": "x", "team": "offense", "label": "X", "role": "WR", "start": { "x": -18, "y": -1 },
      "actions": [{ "do": "run", "path": [{ "x": -18, "y": 4 }, { "x": -12, "y": 9 }],
                    "route": { "name": "slant", "depth": 4 } }],
      "job": "Run 4 yards, then cut sharply inside.", "why": "You get inside the cornerback before he can turn." },
    { "id": "lcb", "team": "defense", "label": "CB", "role": "CB", "start": { "x": -18, "y": 6 },
      "actions": [{ "do": "follow", "target": "x", "offset": { "x": 1, "y": 1 } }] }
  ],
  "ball": { "events": [{ "type": "snap", "to": "qb" }, { "type": "throw", "to": "x", "at": 1.1 }] }
}

it('preserves every field of the quick slant from section 4', () => {
  expect(parsePlay(example)).toStrictEqual({ ok: true, play: example })
})

const qb = example.players[0]
const snap = { type: 'snap', to: 'qb' }
const pass = { type: 'throw', to: 'x', at: 1 }
const point = { x: 0, y: 0 }
const run = { do: 'run', path: [point] }
const guard = { do: 'guard', area: { x: [-1, 1], y: [-2, 0] } }
const follow = { do: 'follow', target: 'x' }

it.each([1, 10, 22, 30])('round trips %i players with repeated labels', count => {
  const players = Array.from({ length: count }, (_, i) => ({ ...qb, id: String(i), actions: i ? [] : null }))
  const play = { ...example, players, ball: { events: [] } }
  expect(parsePlay(JSON.parse(JSON.stringify(play)))).toStrictEqual({ ok: true, play })
})

function player(fields: object) {
  return { ...example, players: [{ ...qb, ...fields }, ...example.players.slice(1)] }
}
const actions = (...items: unknown[]) => player({ actions: items })
const events = (...items: unknown[]) => ({ ...example, ball: { events: items } })

it('keeps optional fields, boundary values, raw samples and authored interceptions', () => {
  const play = {
    ...actions(
      { ...run, at: -10, speed: 11, path: [{ x: -26.67, y: -30 }, { x: 26.67, y: 70 }],
        stroke: { points: [[0, 0, 0], [1, 2, 1]] } },
      { do: 'wait', for: 20 }, { ...guard, for: 1 }, { do: 'block', for: 1 },
      { do: 'follow', target: 'ball' },
    ),
    ball: { events: [snap, { ...pass, to: 'lcb' }] },
  }
  expect(parsePlay(play)).toStrictEqual({ ok: true, play })
  const { ball, ...drill } = play
  expect(ball.events).toHaveLength(2)
  expect(parsePlay(drill)).toStrictEqual({ ok: true, play: drill })
})

function fails(input: unknown, code: string, message: string, id?: string) {
  const parsed = parsePlay(input)
  if (parsed.ok) throw new Error('Expected an invalid play')
  const problem = parsed.problems[0]
  expect(problem.code).toBe(code)
  expect(problem.where.length).toBeGreaterThan(0)
  expect(problem.level).toBe('error')
  expect(problem.message).toBe(message)
  expect(problem.player).toBe(id)
  return problem
}

it.each([
  ['newer-version', { ...example, version: 2 }, 'This play was made with a newer version of Time-It.'],
  ['unsupported-version', { ...example, version: 0 }, 'This play uses an unsupported older format.'],
  ['invalid-version', null, 'Give the play a whole-number version.'],
  ['invalid-version', { version: 1.5 }, 'Give the play a whole-number version.'],
  ['invalid-field', { ...example, extra: true }, 'Remove the unknown field "extra".'],
  ['invalid-field', { ...example, id: 'A' }, 'Use 1 to 64 lowercase letters, digits or hyphens for the play ID.'],
  ['invalid-field', { ...example, name: '' }, 'Use 1 to 60 characters for the play name.'],
  ['invalid-field', { ...example, players: [] }, 'A play needs 1 to 30 players.'],
  ['invalid-field', { ...example, players: Array(31).fill(qb) }, 'A play needs 1 to 30 players.'],
  ['missing-recipient', events({ ...snap, to: 'missing' }), 'Choose a receiver in this play.'],
] as const)('rejects play error %#', (code, input, message) => { fails(input, code, message) })

it.each([
  ['invalid-field', events(snap, { type: 'throw', to: 'x' }), 'QB: Give the throw or handoff a time in seconds.', 'qb'],
  ['invalid-field', events(snap, pass, { ...pass, to: 'qb', at: 'soon' }), 'X: Use a number for the event time in seconds.', 'x'],
  ['invalid-field', actions({ ...run, at: 'soon' }), 'QB: Use a number for the start time in seconds.', 'qb'],
  ['invalid-field', { ...example, players: [42] }, 'Player 1: Enter the player details as an object.', undefined],
  ['invalid-field', player({ start: { ...point, x: 27 } }), 'QB starts off the field.', 'qb'],
  ['invalid-field', player({ start: { ...point, y: -31 } }), 'QB starts off the field.', 'qb'],
  ['invalid-field', player({ start: { ...point, facing: 'left' } }), 'QB: Use a number for the starting direction in radians.', 'qb'],
  ['invalid-field', player({ label: 'LONG' }), 'Player 1: Use 1 to 3 characters for the label.', 'qb'],
  ['reserved-id', player({ id: 'ball' }), 'QB: The name "ball" is reserved for the ball.', undefined],
  ['invalid-field', player({ id: 'a!' }), 'QB: Use 1 to 16 letters, digits, underscores or hyphens for the player ID.', undefined],
  ['duplicate-id', player({ id: 'x' }), 'X: Another player already uses this ID.', 'x'],
  ['missing-snap', events(pass), 'Start with a snap before a throw or handoff.', undefined],
  ['snap-order', events(snap, { ...snap, to: 'x' }), 'X: The snap can only be the first event.', 'x'],
  ['snap-team', events({ ...snap, to: 'lcb' }), 'CB: Snap to a player on offense.', 'lcb'],
  ['invalid-field', events(snap, { ...pass, at: 0 }), 'QB: A throw or handoff must be after the snap.', 'qb'],
  ['event-order', events(snap, pass, { ...pass, to: 'qb' }), 'X: Choose a time after the previous ball event.', 'x'],
  ['self-pass', events(snap, { ...pass, to: 'qb' }), 'QB: Give the ball to another player.', 'qb'],
  ['handoff-team', events(snap, { ...pass, to: 'lcb', type: 'handoff' }), 'QB: Hand off only to a teammate.', 'qb'],
] as const)('identifies player for rule %#', (code, input, message, id) => { fails(input, code, message, id) })

it.each([
  ['wrong-role', player({ role: 'CB' }), 'CB is not a role on offense.'],
  ['invalid-field', player({ job: '' }), 'Use 1 to 90 characters for job.'],
  ['invalid-field', player({ why: 'a'.repeat(91) }), 'Use 1 to 90 characters for why.'],
  ['invalid-field', player({ actions: undefined }), 'Choose a list of actions or leave the job undecided with null.'],
  ['invalid-field', player({ start: { ...point, x: Infinity } }), 'Use finite numbers for both coordinates.'],
  ['invalid-field', actions({ ...run, path: [{ x: 0, y: 71 }] }), 'The run goes off the field.'],
  ['invalid-field', actions({ ...guard, area: { ...guard.area, x: [-27, 0] } }), 'The guard area extends off the field.'],
  ['invalid-field', actions({ ...guard, area: { x: [0], y: [0, 1] } }), 'Give the guard area two x and two y coordinates.'],
  ['invalid-field', actions({ ...guard, area: { x: [0, 1], y: [0, 1, 2] } }), 'Give the guard area two x and two y coordinates.'],
  ['invalid-area', actions({ ...guard, area: { ...guard.area, x: [0, 0] } }), 'Give the guard area positive width and depth.'],
  ['invalid-area', actions({ ...guard, area: { ...guard.area, y: [1, 0] } }), 'Give the guard area positive width and depth.'],
  ['invalid-field', actions({ ...run, path: [] }), 'A run needs 1 to 200 path points.'],
  ['invalid-field', actions({ ...run, path: Array(201).fill(point) }), 'A run needs 1 to 200 path points.'],
  ['invalid-field', actions({ ...run, stroke: { points: [] } }), 'A stroke needs 2 to 2000 samples.'],
  ['invalid-field', actions({ ...run, route: { name: 'unknown' } }), 'Choose flat, slant, out, in, curl, comeback, corner, post, wheel, drag or go.'],
  ['invalid-field', actions({ ...run, speed: 12 }), 'Run speed must be 1 to 11 yards per second.'],
  ['invalid-field', actions({ ...run, at: -11 }), 'Start at or after 10 seconds before the snap.'],
  ['invalid-field', actions({ do: 'wait', for: 0 }), 'Duration must be over 0 and at most 20 seconds.'],
  ['invalid-field', actions({ ...guard, for: 21 }), 'Duration must be over 0 and at most 20 seconds.'],
  ['invalid-field', actions({ ...run, extra: true }), 'Remove the unknown field "extra".'],
  ['invalid-field', actions({ do: 'fly' }), 'Choose run, wait, follow, block or guard.'],
  ['open-ended', actions(follow, run), 'Set a duration before adding another action.'],
  ['self-target', actions({ ...follow, target: 'qb' }), 'Choose another player to follow.'],
  ['self-target', actions({ do: 'block', target: 'qb' }), 'Choose another player to block.'],
  ['block-team', actions({ do: 'block', target: 'x' }), 'Choose an opponent to block.'],
  ['missing-target', actions({ do: 'block', target: 'ball' }), 'Choose a target in this play.'],
  ['missing-target', actions({ ...follow, target: 'missing' }), 'Choose a target in this play.'],
] as const)('reports the quarterback error %#', (code, input, message) => { fails(input, code, 'QB: ' + message, 'qb') })

it('detects a cycle through a second follow target and names the offending step', () => {
  const play = structuredClone(example)
  play.players[0].actions = [{ do: 'follow', target: 'ball', for: 1 }, { do: 'follow', target: 'lcb' }]
  play.players[1].actions = [{ do: 'follow', target: 'qb' }]
  expect(fails(play, 'follow-loop', 'QB: Following CB creates a loop.', 'qb')).toMatchObject({
    code: 'follow-loop', where: ['players', 0, 'actions', 1, 'target'],
  })
})

it.each(['throw', 'handoff'])('locates a missing %s receiver after the snap', type => {
  const input = events(snap, { type, at: 1, to: 'missing' })
  expect(fails(input, 'missing-recipient', 'QB: Choose a receiver in this play.', 'qb')).toMatchObject({
    code: 'missing-recipient', where: ['ball', 'events', 1, 'to'],
  })
})

it('locates the duplicate by array index even when labels match', () => {
  const problem = fails({ ...example, players: [qb, qb] }, 'duplicate-id', 'QB: Another player already uses this ID.', 'qb')
  expect(problem).toMatchObject({ code: 'duplicate-id', where: ['players', 1, 'id'] })
})

it('reports every unexpected key at its own location', () => {
  const parsed = parsePlay(player({ extra: 1, other: true }))
  if (parsed.ok) throw new Error('Unknown keys passed')
  expect(parsed.problems).toStrictEqual(['extra', 'other'].map(key => ({
    level: 'error', code: 'invalid-field', where: ['players', 0, key], player: 'qb',
    message: 'QB: Remove the unknown field "' + key + '".',
  })))
})

it.each([
  ['invalid-field', { team: 'special' }, 'Choose offense or defense.'],
  ['invalid-field', { role: 'K' }, 'Choose QB, RB, FB, WR, TE, OL, DL, LB, CB or S.'],
  ['wrong-role', { team: 'defense' }, 'QB is not a role on defense.'],
] as const)('rejects invalid team or role %#', (code, fields, message) => {
  const problem = fails(player(fields), code, 'QB: ' + message, 'qb')
  expect(problem.where).toEqual(['players', 0, 'team' in fields && fields.team === 'special' ? 'team' : 'role'])
})
