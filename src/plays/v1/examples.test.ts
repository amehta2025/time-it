import { expect, it } from 'vitest'
import { ballAt, checkPlay, CONTACT_GAP, DT, eventsOf, HANDOFF_REACH, parsePlay, stateAt, suggested, type Play } from '../../engine'
import { gunDoubles, nickel } from '../formations'
import { counter } from './counter'
import { dagger } from './dagger'
import { mesh } from './mesh'

function read(example: Play) {
  const result = parsePlay(example)
  if (!result.ok) throw new Error(JSON.stringify(result.problems))
  return result.play
}

it.each([dagger, mesh, counter])('$name has two complete teams and a clean simulation', example => {
  const play = read(example)
  expect(checkPlay(play)).toEqual([])
  expect(suggested(play)).toEqual([])
  const starts = stateAt(play, 0)
  for (const id of ['LE', 'LDT', 'WLB', 'NB', 'LCB']) expect(starts[id].x).toBeLessThan(0)
  for (const id of ['RE', 'RDT', 'MLB', 'SS', 'RCB']) expect(starts[id].x).toBeGreaterThan(0)
  expect(starts.FS.x).toBe(0)
  for (const formation of [gunDoubles, nickel]) {
    const team = play.players.filter(p => p.team === formation.team)
    expect(team).toHaveLength(11)
    expect(team.map(({ label, role, start }) => ({ label, role, ...start }))).toEqual(formation.spots)
  }
  for (const [i, player] of play.players.entries()) {
    expect(player.actions?.length).toBeGreaterThan(0)
    if (player.team === 'offense') {
      expect(player.job).toMatch(/^[^.?!]+\.$/)
      expect(player.why).toMatch(/^[^.?!]+\.$/)
    }
    for (const { start } of play.players.slice(0, i)) {
      expect(Math.hypot(start.x - player.start.x, start.y - player.start.y)).toBeGreaterThanOrEqual(CONTACT_GAP)
    }
  }
  expect(eventsOf(play).ball).toEqual([
    expect.objectContaining({ type: 'snap', to: 'QB', valid: true }),
    expect.objectContaining({ from: 'QB', valid: true }),
  ])
})

it.each([
  { example: dagger, to: 'X', at: 2.2904721820641116, min: 3, max: 6 },
  { example: mesh, to: 'Z', at: 1.5375883180134071, min: 1, max: 3 },
])('$example.name preserves the legacy throw to $to and completes it in stride', ({ example, to, at, min, max }) => {
  const play = read(example)
  const { ball, end } = eventsOf(play)
  expect(ball[1]).toMatchObject({ type: 'throw', at, to })
  const { arrives } = ball[1]
  expect(ballAt(play, at - 0.01).holder).toBe('QB')
  expect(ballAt(play, (at + arrives) / 2).holder).toBeNull()
  expect(ballAt(play, arrives).holder).toBe(to)
  expect(ballAt(play, end).holder).toBe(to)
  const catchFrame = stateAt(play, arrives)
  const receiver = catchFrame[to]
  const separation = Math.min(...play.players.filter(p => p.team === 'defense').map(({ id }) =>
    Math.hypot(catchFrame[id].x - receiver.x, catchFrame[id].y - receiver.y)))
  expect(separation).toBeGreaterThanOrEqual(min)
  expect(separation).toBeLessThanOrEqual(max)
  expect(receiver.speed).toBeGreaterThan(0)
  expect(receiver.x).toBeGreaterThan(to === 'X' ? -20 : 18.5)
  expect(receiver.y).toBeGreaterThan(to === 'X' ? 14 : 18)
})

it('Dagger sends four rushers under three deep thirds and four underneath zones', () => {
  const defense = read(dagger).players.filter(p => p.team === 'defense')
  const zones = defense.flatMap(p => {
    const first = p.actions?.[0]
    if (first?.do === 'guard') return [first.area]
    expect(p.role).toBe('DL')
    expect(first).toMatchObject({ do: 'follow', target: 'QB' })
    return []
  })
  const bands = (deep: boolean) => zones.filter(area => (area.y[0] >= 12) === deep)
    .map(area => area.x).sort((a, b) => a[0] - b[0])
  expect(bands(true)).toEqual([[-26.67, -13], [-13, 9], [9, 26.67]])
  expect(bands(false)).toEqual([[-26.67, -9], [-9, 0], [0, 9], [9, 26.67]])
})

it('Dagger draws the middle safety toward H as H enters the deep zone', () => {
  const play = read(dagger)
  const before = stateAt(play, 2)
  const { FS, H } = stateAt(play, eventsOf(play).ball[1].arrives)
  expect(before.H.y).toBeLessThan(12)
  expect(H.y).toBeGreaterThan(12)
  expect(FS.x).toBeLessThan(before.FS.x - 3)
  expect(Math.abs(FS.x - H.x)).toBeLessThan(6)
})

it('Mesh keeps both outside defenders ahead of their receivers on the initial sprint', () => {
  const play = read(mesh)
  for (const time of [1, 1.5, 2]) {
    const { LCB, RCB, X, Z } = stateAt(play, time)
    expect(LCB.y).toBeGreaterThan(X.y)
    expect(RCB.y).toBeGreaterThan(Z.y)
  }
})

it('Mesh crosses H and Y at different depths', () => {
  const play = read(mesh)
  const before = stateAt(play, 2)
  const { H, Y } = stateAt(play, 2.8)
  const after = stateAt(play, 3.2)
  expect(before.H.x).toBeLessThan(before.Y.x)
  expect(Math.abs(H.x - Y.x)).toBeLessThan(1)
  expect(Y.y - H.y).toBeGreaterThan(1)
  expect(after.H.x).toBeGreaterThan(after.Y.x)
})

it('Counter hands off after a step left, then runs right as both pullers block', () => {
  const play = read(counter)
  const { ball, end } = eventsOf(play)
  expect(ball[1]).toMatchObject({ type: 'handoff', at: 0.8, to: 'RB' })
  const { at } = ball[1]
  const { QB, RB } = stateAt(play, at)
  expect(RB.x).toBeLessThan(stateAt(play, 0).RB.x)
  expect(Math.hypot(QB.x - RB.x, QB.y - RB.y)).toBeLessThanOrEqual(HANDOFF_REACH)
  expect(ballAt(play, at - 0.01).holder).toBe('QB')
  expect(ballAt(play, at).holder).toBe('RB')
  for (const { id, role } of play.players) {
    if (role === 'DL' || role === 'LB') {
      const [first] = eventsOf(play).actions[id]
      expect(first.begin).toBeGreaterThanOrEqual(0.2)
      expect(first.begin).toBeLessThanOrEqual(0.5)
    }
  }
  const crossing = stateAt(play, 2.5)
  expect(crossing.RB.y).toBeGreaterThan(0)
  expect(crossing.RB.x).toBeGreaterThan(crossing.LT.x)
  expect(crossing.RB.x).toBeLessThan(crossing.LG.x)
  expect(crossing.LG.x).toBeLessThan(crossing.RE.x)
  const { LT, LG } = stateAt(play, 2.8)
  expect(LT.engaged).toBe('MLB')
  expect(LG.engaged).toBe('RE')
  expect(LT.x).toBeGreaterThan(0)
  expect(LG.x).toBeGreaterThan(LT.x)
  expect(ballAt(play, end)).toMatchObject({ holder: 'RB', x: 9, y: 15 })
})

it('Counter leads through the gap and meets the play-side linebacker at the line', () => {
  const play = read(counter)
  const [pull, block] = eventsOf(play).actions.LT
  expect(pull.do).toBe('run')
  expect(block.do).toBe('block')
  const { LT, RB } = stateAt(play, block.begin)
  expect(LT.y).toBeGreaterThan(RB.y)
  const crossing = stateAt(play, 2.5)
  expect(crossing.LT.engaged).toBe('MLB')
  expect(Math.abs(crossing.LT.y)).toBeLessThanOrEqual(1)
  expect(crossing.LG.engaged).toBe('RE')
})

it('Counter brings both safeties toward the runner by 2.5 seconds and closes from either side', () => {
  const play = read(counter)
  const start = stateAt(play, 0)
  const crossing = stateAt(play, 2.5)
  const finish = stateAt(play, eventsOf(play).end)
  for (const id of ['SS', 'FS']) {
    const { RB } = crossing
    const initial = Math.hypot(start[id].x - RB.x, start[id].y - RB.y)
    const closing = Math.hypot(crossing[id].x - RB.x, crossing[id].y - RB.y)
    expect(closing).toBeLessThan(initial - 1)
    expect(crossing[id].y).toBeGreaterThan(RB.y)
    expect(Math.hypot(finish[id].x - finish.RB.x, finish[id].y - finish.RB.y)).toBeLessThan(3)
  }
  expect(finish.SS.x).toBeGreaterThan(finish.RB.x)
  expect(finish.FS.x).toBeLessThan(finish.RB.x)
})

it('Counter sends every defensive lineman toward the line without backing off', () => {
  const play = read(counter)
  const line = play.players.filter(p => p.role === 'DL')
  let previous = stateAt(play, 0)
  for (let frame = 1; frame * DT <= 1; frame++) {
    const current = stateAt(play, frame * DT)
    for (const { id } of line) expect(current[id].y, id).toBeLessThanOrEqual(previous[id].y)
    previous = current
  }
  for (const { id, start } of line) expect(previous[id].y, id).toBeLessThan(start.y)
  const blocked = stateAt(play, 2.5)
  expect(blocked.C.engaged).toBe('LE')
  expect(blocked.RG.engaged).toBe('LDT')
  expect(blocked.RT.engaged).toBe('RDT')
})

it('Counter keeps every free defender moving through the first three seconds', () => {
  const play = read(counter)
  const defense = play.players.filter(p => p.team === 'defense')
  const idle: Record<string, number> = {}
  for (let frame = 0; frame * DT < 3; frame++) {
    const states = stateAt(play, frame * DT)
    for (const { id } of defense) {
      const { engaged, speed } = states[id]
      idle[id] = engaged === null && speed < 0.5 ? (idle[id] ?? 0) + 1 : 0
      expect(idle[id] * DT, id).toBeLessThanOrEqual(0.5)
    }
  }
})

it('Counter gets Y to the crossing linebacker before the runner passes him', () => {
  const play = read(counter)
  const before = stateAt(play, 2.6)
  expect(before.WLB.x).toBeGreaterThan(0)
  expect(before.RB.y).toBeLessThan(before.WLB.y)
  expect(before.Y.engaged).toBe('WLB')
  const after = stateAt(play, 3)
  expect(after.RB.y).toBeGreaterThan(after.WLB.y)
  expect(after.Y.engaged).toBe('WLB')
})
