import { expect, it } from 'vitest'
import {
  ballAt, checkPlay, DT, eventsOf, HAND_HEIGHT, HANDOFF_BLEND, HANDOFF_REACH, MAX_TIME, momentOf, NECK,
  parsePlay, pathOf, stateAt, suggested, type BallEvent, type Play, type Player,
} from '..'

const snap: BallEvent = { type: 'snap', to: 'qb' }
const pass = (at: number, to = 'x'): BallEvent => ({ type: 'throw', at, to })
const give = (at: number, to = 'rb'): BallEvent => ({ type: 'handoff', at, to })

function player(id: string, x: number, y: number): Player {
  return { id, label: id.toUpperCase(), start: { x, y }, team: 'offense', role: 'WR', actions: [] }
}

function play(...events: BallEvent[]): Play {
  return {
    version: 1, id: 'ball', name: 'Ball drill', ball: { events },
    players: [
      { ...player('qb', 0, -5), role: 'QB' },
      { ...player('rb', 1, -5), role: 'RB' },
      player('x', 10, 5),
      { ...player('cb', -8, 6), team: 'defense', role: 'CB' },
    ],
  }
}

const rows = (p: Play) => eventsOf(p).ball
const rest = { x: 0, y: 0, height: 0, holder: null }

it('keeps the ball on the ground without a snap and before release', () => {
  const drill = play()
  expect(ballAt(drill, 1)).toEqual(rest)
  delete drill.ball
  expect(ballAt(drill, 2)).toEqual(rest)
  expect(rows(drill)).toEqual([])
  const p = play(snap)
  p.players[0].actions = [{ do: 'wait', at: -1, for: 1 }]
  expect(ballAt(p, -0.1)).toEqual(rest)
  expect(ballAt(p, NaN)).toEqual(rest)
  expect(ballAt(p, 0)).toEqual(rest)
})

it('snaps from the origin, with a continuous rise to hand height', () => {
  const p = play(snap)
  expect(rows(p)).toEqual([{ type: 'snap', from: null, to: 'qb', at: 0, arrives: 0.25, valid: true }])
  expect(ballAt(p, 0.125)).toMatchObject({ holder: null, x: 0, y: -2.5 })
  expect(ballAt(p, 0.125).height).toBeGreaterThan(0)
  expect(ballAt(p, 0.25)).toEqual({ holder: 'qb', x: 0, y: -5, height: HAND_HEIGHT })
  expect(momentOf(p, 'qb')).toBe(0.25)
})

it('solves a moving snap and keeps the ball with a moving holder', () => {
  const p = play(snap)
  p.players[0].actions = [{ do: 'run', at: -0.5, path: [{ x: 0, y: -15 }] }]
  const { arrives } = rows(p)[0]
  expect(arrives).toBeGreaterThan(0.25)
  expect(arrives).toBeCloseTo(0.05 + 0.04 * Math.abs(stateAt(p, arrives).qb.y), 9)
  expect(ballAt(p, 1).y).toBe(stateAt(p, 1).qb.y)
  expect(ballAt(p, 1).holder).toBe('qb')
})

it('passes possession instantly at the exact snap arrival and reach boundary', () => {
  const p = play(snap, give(0.25), pass(1))
  p.players[1].start.x = HANDOFF_REACH
  expect(ballAt(p, 0.25 - DT).holder).toBeNull()
  expect(ballAt(p, 0.25)).toEqual({ x: 0, y: -5, holder: 'rb', height: HAND_HEIGHT })
  expect(momentOf(p, 'rb')).toBe(0.25)
  expect(ballAt(p, 0.25 + HANDOFF_BLEND)).toEqual({ x: 1.5, y: -5, holder: 'rb', height: HAND_HEIGHT })
  expect(rows(p)[1]).toEqual({ type: 'handoff', from: 'qb', to: 'rb', at: 0.25, arrives: 0.25, valid: true })
  expect(rows(p)[2].from).toBe('rb')
  expect(checkPlay(p)).toEqual([])
  expect(suggested(p)).toEqual([])
})

it.each([0.5, 1.2, 2.5, 5])('leads a receiver across a cut for a release at %s s', at => {
  const p = play(snap, pass(at))
  p.players[0].actions = [{ do: 'run', path: [{ x: 0, y: -9 }], backpedal: true }]
  p.players[2].actions = [{ do: 'run', path: [{ x: 10, y: 15 }, { x: -9, y: 15 }] }]
  const { arrives, valid } = rows(p)[1]
  const from = stateAt(p, at).qb, to = stateAt(p, arrives).x
  const expected = 0.1 + 0.046 * Math.hypot(to.x - from.x, to.y - from.y)
  expect(valid).toBe(true)
  expect(Math.abs(arrives - at - expected)).toBeLessThan(DT)
  expect(ballAt(p, at)).toEqual({ x: from.x, y: from.y, height: HAND_HEIGHT, holder: null })
  const middle = ballAt(p, (at + arrives) / 2)
  expect(middle.x).toBeCloseTo((from.x + to.x) / 2)
  expect(middle.y).toBeCloseTo((from.y + to.y) / 2)
  expect(middle.height).toBeGreaterThan(HAND_HEIGHT)
  expect(ballAt(p, arrives - 1e-8).height).toBeCloseTo(HAND_HEIGHT, 6)
  expect(ballAt(p, arrives)).toEqual({ x: to.x, y: to.y, height: HAND_HEIGHT, holder: 'x' })
  expect(momentOf(p, 'x')).toBe(arrives)
  expect(momentOf(p, 'qb')).toBe(rows(p)[0].arrives)
})

it('extends play length and open actions through a late authored interception', () => {
  const p = play(snap, pass(6, 'cb'))
  p.players[1].actions = [{ do: 'block' }]
  const { arrives } = rows(p)[1]
  expect(eventsOf(p).end).toBe(arrives + 1)
  expect(eventsOf(p).actions.rb[0].end).toBe(arrives + 1)
  expect(ballAt(p, 100).holder).toBe('cb')
  expect(checkPlay(p)).toEqual([])
})

it('keeps snap flight intact when a throw is too early', () => {
  const p = play(snap, pass(0.1), pass(1, 'cb'))
  expect(checkPlay(p)).toEqual([{
    level: 'error', code: 'ball-not-held', where: ['ball', 'events', 1], player: 'qb',
    message: 'QB throws at 0.1 s, but the ball is in the air.',
  }])
  expect(rows(p)[1]).toMatchObject({ valid: false, from: null })
  expect(ballAt(p, 0.2).holder).toBeNull()
  expect(ballAt(p, 0.5).holder).toBe('qb')
  expect(rows(p)[2].from).toBe('qb')
  expect(ballAt(p, 3).holder).toBe('cb')
})

it('skips a handoff during a throw without displacing the authored catch', () => {
  const p = play(snap, pass(1), give(1.1))
  expect(checkPlay(p)[0].code).toBe('ball-not-held')
  expect(ballAt(p, 1.1).holder).toBeNull()
  expect(ballAt(p, rows(p)[1].arrives).holder).toBe('x')
  expect(suggested(p)).toEqual([])
})

it('reports a distant handoff and uses the actual holder on the next throw', () => {
  const p = play(snap, give(0.9), pass(1))
  p.players[1].start.x = 3.4
  expect(checkPlay(p)).toEqual([{
    level: 'error', code: 'handoff-too-far', player: 'qb', where: ['ball', 'events', 1],
    message: 'QB hands off to RB at 0.9 s, but they are 3.4 yards apart.',
  }])
  expect(rows(p)[1].valid).toBe(false)
  expect(rows(p)[2].from).toBe('qb')
  expect(ballAt(p, 0.95).holder).toBe('qb')
  expect(suggested(p)).toEqual([])
})

it('rejects a self-transfer caused by an earlier skipped event', () => {
  const p = play(snap, give(1, 'x'), pass(2, 'qb'))
  expect(parsePlay(p).ok).toBe(true)
  expect(checkPlay(p).map(problem => problem.code)).toEqual(['handoff-too-far', 'self-pass'])
  expect(checkPlay(p)[1].message).toBe('QB throws to himself at 2.0 s.')
  expect(ballAt(p, 3).holder).toBe('qb')
})

it('skips an unreachable catch and never puts that throw in flight', () => {
  const p = play(snap, pass(19.9))
  const result = rows(p)[1]
  expect(result.valid).toBe(false)
  expect(result.arrives).toBeGreaterThan(MAX_TIME)
  expect(checkPlay(p)).toEqual([{
    code: 'catch-unreachable', player: 'qb', level: 'error', where: ['ball', 'events', 1],
    message: 'QB throws to X at 19.9 s, but the ball cannot reach X before the play ends.',
  }])
  expect(ballAt(p, MAX_TIME).holder).toBe('qb')
  expect(momentOf(p, 'x')).toBe(0)
})

it('clips settling when a catch lands exactly at the time limit', () => {
  const p = play(snap, pass(19.9))
  p.players[2].start = { ...p.players[0].start }
  expect(rows(p)[1]).toMatchObject({ valid: true, arrives: 20 })
  expect(eventsOf(p).end).toBe(20)
  expect(ballAt(p, 20).holder).toBe('x')
})

it.each([0.5, 3])('suggests the first meeting, whether before or after the bad handoff at %s', at => {
  const p = play(snap, give(at))
  p.players[1].start.x = -6
  p.players[1].actions = [{ do: 'run', path: [{ x: 6, y: -5 }] }]
  const copy = structuredClone(p)
  const [suggestion] = suggested(p)
  expect(suggestion).toMatchObject({ kind: 'handoff-timing', player: 'qb' })
  const fixed = suggestion.next
  const time = rows(fixed)[1].at
  expect(Math.abs(stateAt(p, time).rb.x)).toBeCloseTo(HANDOFF_REACH, 6)
  expect(Math.abs(stateAt(p, time - DT).rb.x)).toBeGreaterThan(HANDOFF_REACH)
  expect(parsePlay(fixed).ok).toBe(true)
  expect(checkPlay(fixed)).toEqual([])
  expect(p).toEqual(copy)
  expect(suggested(structuredClone(p))).toEqual([suggestion])
})

it('suggests snap arrival for a premature handoff only when event order permits', () => {
  const p = play(snap, give(0.1))
  expect(rows(suggested(p)[0].next)[1].at).toBe(0.25)
  expect(suggested(play(snap, give(0.1), pass(0.2)))).toEqual([])
})

it('looks at a moving throw target from one second early, then tracks the ball', () => {
  const p = play(snap, pass(2))
  p.players[2].actions = [{ do: 'run', path: [{ x: 10, y: 25 }] }]
  expect(stateAt(p, 0.9).qb.looking).toBe(0)
  const before = stateAt(p, 1.7)
  expect(before.qb.looking).toBeCloseTo(Math.atan2(before.x.x, before.x.y + 5), 5)
  expect(before.qb.facing).toBe(0)
  expect(before.rb.looking).toBe(0)
  const time = 2.6
  const ball = ballAt(p, time)
  expect(stateAt(p, time).rb.looking).toBeCloseTo(Math.atan2(ball.x - 1, ball.y + 5), 5)
  const caught = rows(p)[1].arrives + 0.3
  const after = stateAt(p, caught)
  expect(after.rb.looking).toBeCloseTo(Math.atan2(after.x.x - 1, after.x.y + 5), 5)
  expect(pathOf(p, 'x')).toEqual(pathOf({ ...p, ball: undefined }, 'x'))
})

it('turns only the snap receiver toward the airborne snap and obeys neck limits', () => {
  const p = play(snap)
  p.players[0].start = { x: 5, y: 0 }
  expect(stateAt(p, 0.2).qb.looking).toBeCloseTo(-NECK)
  expect(stateAt(p, 0.2).rb.looking).toBe(0)
})

it('returns independent results across seeks, copies and caller edits', () => {
  const p = play(snap, pass(1))
  const copy = structuredClone(p)
  rows(p)[1].valid = false
  ballAt(p, 1.1).x = 42
  expect(rows(p)).toEqual(rows(copy))
  for (const t of [2, 0.05, 1, 0.25, 1.1]) {
    expect(ballAt(p, t)).toEqual(ballAt(copy, t))
    expect(stateAt(p, t)).toEqual(stateAt(copy, t))
  }
})

it('finds a brief meeting that falls entirely between consecutive frame samples', () => {
  const p = play(snap, give(0.5))
  p.players[1].start = { x: -6, y: -3.50001 }
  p.players[1].actions = [{ do: 'run', path: [{ x: 6, y: -3.50001 }] }]
  const [suggestion] = suggested(p)
  const time = rows(suggestion.next)[1].at
  const before = 0.25 + Math.floor((time - 0.25) / DT) * DT
  for (const t of [before, before + DT]) {
    const { rb, qb } = stateAt(p, t)
    expect(Math.hypot(rb.x - qb.x, rb.y - qb.y)).toBeGreaterThan(HANDOFF_REACH)
  }
  expect(checkPlay(suggestion.next)).toEqual([])
})

it('preserves every other authored event when moving a handoff', () => {
  const p = play(snap, give(0.1), pass(1))
  const [suggestion] = suggested(p)
  expect(suggestion.next.ball?.events).toEqual([snap, give(0.25), pass(1)])
  expect(rows(suggestion.next)[2].from).toBe('rb')
  expect(parsePlay(suggestion.next).ok).toBe(true)
})

it('keeps invalid late transfers visible without extending playback past 20 s', () => {
  const p = play(snap, pass(19.9), give(22))
  expect(eventsOf(p).end).toBe(MAX_TIME)
  expect(rows(p).map(event => event.valid)).toEqual([true, false, false])
  expect(checkPlay(p).filter(problem => problem.code === 'too-long')).toHaveLength(1)
  expect(ballAt(p, MAX_TIME).holder).toBe('qb')
})

it('keeps tracking the ball after a throw even during a second passer windup', () => {
  const p = play(snap, pass(1), pass(3, 'cb'))
  const { arrives } = rows(p)[1]
  expect(rows(p)[2].from).toBe('x')
  expect(momentOf(p, 'x')).toBe(arrives)
  expect(stateAt(p, 2.8).x.looking).toBeCloseTo(0)
  expect(ballAt(p, rows(p)[2].arrives).holder).toBe('cb')
})

it('looks at the target before an early throw except during the incoming snap', () => {
  const p = play(snap, pass(0.6))
  p.players[0].actions = [{ do: 'wait', at: -1, for: 1 }]
  expect(stateAt(p, -0.6).qb.looking).toBe(0)
  expect(stateAt(p, -0.2).qb.looking).toBeCloseTo(Math.PI / 4)
  expect(stateAt(p, 0.2).qb.looking).toBeCloseTo(0)
  expect(stateAt(p, 0.5).qb.looking).toBeCloseTo(Math.PI / 4)
})

it('tracks both moving players and limits the step across a full-reach handoff', () => {
  const p = play(snap, give(1))
  p.players[1].start.x = HANDOFF_REACH
  p.players[0].actions = [{ do: 'run', at: 1, path: [{ x: 0, y: 5 }] }]
  p.players[1].actions = [{ do: 'run', at: 1, path: [{ x: HANDOFF_REACH, y: -15 }] }]
  expect(HANDOFF_BLEND).toBe(0.15)
  let previous = ballAt(p, 1 - DT)
  expect(previous.holder).toBe('qb')
  for (let frame = 0; frame <= 10; frame++) {
    const t = 1 + frame * DT
    const ball = ballAt(p, t)
    const { qb, rb } = stateAt(p, t)
    const u = Math.min(1, (t - 1) / HANDOFF_BLEND)
    expect(ball.holder).toBe('rb')
    expect(ball.height).toBe(HAND_HEIGHT)
    expect(ball.x).toBeCloseTo(qb.x * (1 - u) + rb.x * u, 9)
    expect(ball.y).toBeCloseTo(qb.y * (1 - u) + rb.y * u, 9)
    // 1.5 yd over nine frames plus the motion of the hands.
    expect(Math.hypot(ball.x - previous.x, ball.y - previous.y)).toBeLessThan(0.18)
    previous = ball
  }
})

it('keeps the ball continuous through overlapping exchanges and an immediate throw', () => {
  const p = play(snap, give(1), give(1.05, 'qb'), pass(1.1))
  expect(checkPlay(p)).toEqual([])
  for (const t of [1, 1.05, 1.1]) {
    const before = ballAt(p, t - 1e-8)
    const now = ballAt(p, t)
    expect(now.x).toBeCloseTo(before.x, 6)
    expect(now.y).toBeCloseTo(before.y, 6)
  }
  expect(ballAt(p, 1.05).holder).toBe('qb')
  expect(ballAt(p, 1.1).holder).toBeNull()
  const { arrives } = rows(p)[3]
  expect(arrives - 1.1).toBeCloseTo(0.1 + 0.046 * Math.hypot(10, 10), 9)
  expect(ballAt(p, arrives).holder).toBe('x')
})

it('names the actual passer when a skipped transfer would lead to a self-handoff', () => {
  const p = play(snap, give(0.8, 'x'), give(1, 'qb'))
  expect(parsePlay(p).ok).toBe(true)
  expect(checkPlay(p)[1]).toEqual({
    code: 'self-pass', player: 'qb', level: 'error', where: ['ball', 'events', 2],
    message: 'QB hands off to himself at 1.0 s.',
  })
})

it('names the actual passer and opponent after a skipped interception', () => {
  const p = play(snap, pass(0.1, 's'), give(1.2, 'cb'))
  p.players.push({ ...player('s', 1, 12), team: 'defense', role: 'S' })
  expect(parsePlay(p).ok).toBe(true)
  expect(checkPlay(p)[1]).toEqual({
    code: 'handoff-team', player: 'qb', level: 'error', where: ['ball', 'events', 2],
    message: 'QB hands off to CB at 1.2 s, but CB is on the other team.',
  })
  expect(ballAt(p, 1.2).holder).toBe('qb')
})
