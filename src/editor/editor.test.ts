import { describe, expect, it } from 'vitest'
import { ATTACH_REACH, eventsOf, parsePlay, setDepth, stateAt, type Action, type Play, type Stroke } from '../engine'
import {
  addAction, addPlayer, applyFormation, changeAction, commit, drawRun, historyOf, EditError, moveAction, movePlayer, relabelPlayer,
  removeAction, removePlayer, renamePlay, setActions, setBallEvents, setJob, setPath, setRole, setWhy,
} from '.'
import { origin, runOrigin } from './actions'

/** Freezes every object in `value`, so any change to it throws. */
function frozen<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const inner of Object.values(value)) frozen(inner)
    Object.freeze(value)
  }
  return value
}

const stroke: Stroke = { points: [[-12, -1, 0], [-12, 6, 0.3], [-12, 12, 0.6]] }

/** A small play with every kind of dependency: a throw, a follow, a block and a guard. */
function sample(): Play {
  return {
    version: 1, id: 'sample', name: 'Sample',
    players: [
      { id: 'QB', team: 'offense', label: 'QB', role: 'QB', start: { x: 0, y: -5 }, actions: [{ do: 'run', path: [{ x: 0, y: -8 }], backpedal: true }] },
      { id: 'X', team: 'offense', label: 'X', role: 'WR', start: { x: -20, y: -1 }, actions: [{ do: 'run', path: [{ x: -20, y: 15 }], route: { name: 'go' } }], job: 'Run deep.', why: 'You pull the corner away.' },
      { id: 'H', team: 'offense', label: 'H', role: 'WR', start: { x: -12, y: -1 }, actions: [{ do: 'run', path: [{ x: -12, y: 12 }], stroke }] },
      { id: 'LT', team: 'offense', label: 'LT', role: 'OL', start: { x: -4, y: -1.5 }, actions: [{ do: 'block', target: 'LB' }] },
      { id: 'CB', team: 'defense', label: 'CB', role: 'CB', start: { x: -20, y: 7 }, actions: [{ do: 'follow', target: 'X' }] },
      { id: 'S', team: 'defense', label: 'S', role: 'S', start: { x: -10, y: 12 }, actions: [{ do: 'follow', target: 'H', for: 2 }, { do: 'guard', area: { x: [-15, -5], y: [8, 16] }, for: 3 }] },
      { id: 'LB', team: 'defense', label: 'LB', role: 'LB', start: { x: 0, y: 5 }, actions: null },
    ],
    ball: { events: [{ type: 'snap', to: 'QB' }, { type: 'throw', to: 'H', at: 2 }] },
  }
}

/** Runs `edit` on a deep-frozen sample and checks the input is unchanged and the output passes parsePlay. */
function edited<T>(edit: (play: Play) => T, out: (result: T) => Play = r => r as Play): T {
  const play = frozen(sample())
  const result = edit(play)
  expect(play).toEqual(sample())
  const next = out(result)
  expect(next).not.toBe(play)
  expect(parsePlay(next).ok).toBe(true)
  return result
}

const firstOf = <T,>(r: { play: Play } & T) => r.play

describe('every operation leaves its input alone and gives a valid play', () => {
  const cases: [string, (play: Play) => Play][] = [
    ['renamePlay', p => renamePlay(p, 'Sample 2')],
    ['addPlayer', p => addPlayer(p, { team: 'offense', label: 'Z', role: 'WR', start: { x: 18, y: -1 } }).play],
    ['movePlayer', p => movePlayer(p, 'X', { x: -18, y: -1 })],
    ['removePlayer', p => removePlayer(p, 'LB').play],
    ['relabelPlayer', p => relabelPlayer(p, 'H', 'F')],
    ['setRole', p => setRole(p, 'H', 'TE')],
    ['setJob', p => setJob(p, 'H', 'Sprint up the seam.')],
    ['setWhy', p => setWhy(p, 'X', undefined)],
    ['addAction', p => addAction(p, 'LB', { do: 'wait', for: 1 })],
    ['changeAction', p => changeAction(p, 'X', 0, { do: 'run', path: [{ x: -20, y: 10 }, { x: -14, y: 10 }] })],
    ['moveAction', p => moveAction(p, 'S', 1, 0)],
    ['removeAction', p => removeAction(p, 'S', 0)],
    ['setActions', p => setActions(p, 'LB', [])],
    ['setPath', p => setPath(p, 'H', 0, [{ x: -12, y: 10 }])],
    ['setBallEvents', p => setBallEvents(p, [{ type: 'snap', to: 'QB' }, { type: 'throw', to: 'X', at: 2.5 }])],
    ['setBallEvents(null)', p => setBallEvents(p, null)],
    ['applyFormation', p => applyFormation(p, { team: 'offense', spots: [{ label: 'X', role: 'WR', x: -19, y: -1 }] }).play],
  ]
  it.each(cases)('%s', (_, edit) => {
    edited(edit)
  })

  it('drawRun', () => {
    const drawn = edited(p => drawRun(p, 'LB', { points: [[0, 5, 0], [0, 9, 0.4]] }), r => (r?.ok ? r.play : sample()))
    expect(drawn?.ok).toBe(true)
  })

  it('keeps everything it did not change as the same objects', () => {
    const play = frozen(sample())
    const next = relabelPlayer(play, 'X', 'W')
    expect(next.players[0]).toBe(play.players[0])
    expect(next.players[1]).not.toBe(play.players[1])
    expect(next.players[1].actions).toBe(play.players[1].actions)
    expect(next.ball).toBe(play.ball)
  })

  it('returns the same object when nothing changes', () => {
    const play = frozen(sample())
    expect(renamePlay(play, 'Sample')).toBe(play)
    expect(movePlayer(play, 'X', { x: -20, y: -1 })).toBe(play)
    expect(relabelPlayer(play, 'X', 'X')).toBe(play)
    expect(setJob(play, 'X', 'Run deep.')).toBe(play)
    expect(setJob(play, 'H', undefined)).toBe(play)
    expect(setBallEvents(play, sample().ball!.events)).toBe(play)
    expect(applyFormation(play, { team: 'offense', spots: [{ label: 'X', role: 'WR', x: -20, y: -1 }] }).play).toBe(play)
  })
})

describe('edits that would break the play throw, naming the player', () => {
  const refused: [string, (play: Play) => unknown, string][] = [
    ['a defensive role on offense', p => setRole(p, 'X', 'CB'), 'X: CB is not a role on offense.'],
    ['a start off the field', p => movePlayer(p, 'X', { x: -40, y: 0 }), 'X starts off the field.'],
    ['an action after an open-ended one', p => addAction(p, 'CB', { do: 'wait', for: 1 }), 'CB: Set a duration before adding another action.'],
    ['a follow loop', p => changeAction(changeAction(p, 'X', 0, { do: 'follow', target: 'H', for: 1 }), 'H', 0, { do: 'follow', target: 'X' }), 'H: Following X creates a loop.'],
    ['blocking a teammate', p => changeAction(p, 'LT', 0, { do: 'block', target: 'QB' }), 'LT: Choose an opponent to block.'],
    ['a throw before the snap', p => setBallEvents(p, [{ type: 'throw', to: 'X', at: 1 }]), 'Start with a snap before a throw or handoff.'],
    ['a label too long', p => relabelPlayer(p, 'X', 'WIDE'), 'Player 2: Use 1 to 3 characters for the label.'],
    ['an empty play name', p => renamePlay(p, ''), 'Use 1 to 60 characters for the play name.'],
  ]
  it.each(refused)('%s', (_, edit, message) => {
    const play = frozen(sample())
    let error: unknown
    try {
      edit(play)
    } catch (e) {
      error = e
    }
    expect(error).toBeInstanceOf(EditError)
    expect((error as EditError).problems.map(p => p.message)).toContain(message)
    expect(play).toEqual(sample())
  })

  it('removing the only player', () => {
    const one: Play = frozen({ ...sample(), players: [sample().players[0]], ball: undefined })
    expect(() => removePlayer(one, 'QB')).toThrow(EditError)
  })

  it('a player or step that is not there is a RangeError, not a user problem', () => {
    const play = frozen(sample())
    expect(() => movePlayer(play, 'nobody', { x: 0, y: 0 })).toThrow(RangeError)
    expect(() => removeAction(play, 'X', 3)).toThrow(RangeError)
    expect(() => moveAction(play, 'S', 0, 2)).toThrow(RangeError)
    expect(() => setPath(play, 'LT', 0, [{ x: 0, y: 0 }])).toThrow(RangeError)
    expect(() => addAction(play, 'X', { do: 'wait', for: 1 }, 5)).toThrow(RangeError)
  })
})

describe('removing a player', () => {
  it('removes what depended on him in the same step and says so', () => {
    const { play, removed } = edited(p => removePlayer(p, 'H'), firstOf)
    expect(removed.map(r => r.message)).toEqual([
      'S no longer follows H.',
      'Removing H also removed the throw to H.',
    ])
    expect(play.players.map(p => p.id)).not.toContain('H')
    expect(play.players.find(p => p.id === 'S')!.actions).toEqual([{ do: 'guard', area: { x: [-15, -5], y: [8, 16] }, for: 3 }])
    expect(play.ball!.events).toEqual([{ type: 'snap', to: 'QB' }])
  })

  it('removes every ball event from the first one to him, since possession after it depended on him', () => {
    const { play, removed } = edited(p => removePlayer(p, 'QB'), firstOf)
    expect(removed.map(r => r.message)).toEqual([
      'Removing QB also removed the snap to QB.',
      'Removing QB also removed the throw to H.',
    ])
    expect(play.ball!.events).toEqual([])
  })

  it('removes a block aimed at him and reports where it was', () => {
    const { removed } = edited(p => removePlayer(p, 'LB'), firstOf)
    expect(removed).toEqual([{
      kind: 'action', player: 'LT', index: 0, action: { do: 'block', target: 'LB' },
      message: 'LT no longer blocks LB.',
    }])
  })

  it('reports nothing when nobody depended on him', () => {
    expect(edited(p => removePlayer(p, 'LT'), firstOf).removed).toEqual([])
  })
})

describe('players and actions', () => {
  it('gives a new player an unused id made from his label, with his job not decided', () => {
    const { play, id } = edited(p => addPlayer(p, { team: 'offense', label: 'X', role: 'WR', start: { x: 10, y: -1 } }), firstOf)
    expect(id).toBe('X-2')
    expect(play.players.at(-1)).toEqual({ id: 'X-2', team: 'offense', label: 'X', role: 'WR', start: { x: 10, y: -1 }, actions: null })
    expect(addPlayer(play, { team: 'offense', label: '*', role: 'WR', start: { x: 12, y: -1 } }).id).toBe('P')
  })

  it('moves a player with his routes, but not his raw stroke', () => {
    // Dragging H two yards wider and one deeper: his route comes with him, and the drawing stays the record.
    const play = edited(p => movePlayer(p, 'H', { x: -14, y: -2 }))
    const h = play.players.find(p => p.id === 'H')!
    expect(h.start).toEqual({ x: -14, y: -2 })
    expect(h.actions).toEqual([{ do: 'run', path: [{ x: -14, y: 11 }], stroke }])
    expect(h.actions![0].do === 'run' && h.actions![0].stroke).toBe(stroke)
    // Every run moves, and the rest of each run is kept.
    const qb = edited(p => movePlayer(p, 'QB', { x: 1, y: -6 })).players[0]
    expect(qb.actions).toEqual([{ do: 'run', path: [{ x: 1, y: -9 }], backpedal: true }])
  })

  it('moves a named route’s depth with its break, so setDepth still finds it', () => {
    const out = [{ x: -20, y: 10 }, { x: -14, y: 10 }]
    const play = frozen(changeAction(sample(), 'X', 0, { do: 'run', path: out, route: { name: 'out', depth: 10 } }))
    const moved = movePlayer(play, 'X', { x: -20, y: 0.5 })
    expect(moved.players[1].actions).toEqual([
      { do: 'run', path: [{ x: -20, y: 11.5 }, { x: -14, y: 11.5 }], route: { name: 'out', depth: 11.5 } },
    ])
    // The break moved to 11.5 yards, so setting the depth to 12 moves that corner, not another point.
    const run = setDepth(moved, 'X', 0, 12).players[1].actions![0]
    expect(run.do === 'run' && run.path).toEqual([{ x: -20, y: 12 }, { x: -14, y: 12 }])
  })

  it('leaves guard areas and follow offsets where they are when moving a player', () => {
    const play = edited(p => movePlayer(p, 'S', { x: -8, y: 13 }))
    expect(play.players[5].actions).toEqual(sample().players[5].actions)
  })

  it('refuses a move that would push his route off the field, naming him, and never clamps', () => {
    // X's route breaks out to x = -25. Two yards wider puts it at -27, past the edge at -26.67, though he still
    // lines up on the field.
    const out = [{ x: -20, y: 10 }, { x: -25, y: 10 }]
    const play = frozen(changeAction(sample(), 'X', 0, { do: 'run', path: out, route: { name: 'out', depth: 10 } }))
    const before = structuredClone(play)
    let error: unknown
    try {
      movePlayer(play, 'X', { x: -22, y: -1 })
    } catch (e) {
      error = e
    }
    expect(error).toBeInstanceOf(EditError)
    expect((error as EditError).problems.every(p => p.player === 'X')).toBe(true)
    expect((error as EditError).problems.map(p => p.message)).toContain('X: The run goes off the field.')
    expect(play).toEqual(before)
    // One yard wider still fits, and the whole route moves with him.
    expect(movePlayer(play, 'X', { x: -21, y: -1 }).players[1].actions).toEqual([
      { do: 'run', path: [{ x: -21, y: 10 }, { x: -26, y: 10 }], route: { name: 'out', depth: 10 } },
    ])
  })

  it('reorders actions, and removing the last one leaves him staying put on purpose', () => {
    const play = edited(p => moveAction(p, 'S', 0, 1))
    expect(play.players[5].actions!.map(a => a.do)).toEqual(['guard', 'follow'])
    const cleared = removeAction(frozen(sample()), 'X', 0)
    expect(cleared.players[1].actions).toEqual([])
  })

  it('edits a run path without touching its stroke', () => {
    const play = edited(p => setPath(p, 'H', 0, [{ x: -12, y: 4 }, { x: -6, y: 9 }]))
    const run = play.players[2].actions![0]
    expect(run).toEqual({ do: 'run', path: [{ x: -12, y: 4 }, { x: -6, y: 9 }], stroke })
    // The very same stroke object, not a copy.
    expect(run.do === 'run' && run.stroke).toBe(stroke)
  })
})

describe('drawRun', () => {
  it('adds the run with its stroke, and only suggests the route name', () => {
    const go: Stroke = { points: Array.from({ length: 40 }, (_, i) => [-20, -1 + i * 0.4, i / 100] as [number, number, number]) }
    const play = frozen(setActions(sample(), 'X', null))
    const result = drawRun(play, 'X', go)
    expect(result).toMatchObject({ ok: true, route: { name: 'go' } })
    const run = result?.ok && result.play.players[1].actions![0]
    expect(run).toMatchObject({ do: 'run', stroke: go })
    expect(run && 'route' in run).toBe(false)
    // A defender's stroke is never named.
    expect(drawRun(frozen(sample()), 'LB', { points: [[0, 5, 0], [0, 15, 0.5]] })).toMatchObject({ ok: true, route: null })
  })

  it('redraws a run in place, keeping its timing and dropping the old route name', () => {
    const play = frozen(changeAction(sample(), 'X', 0, { do: 'run', at: 0.5, speed: 7, path: [{ x: -20, y: 15 }], route: { name: 'go' } }))
    const result = drawRun(play, 'X', { points: [[-20, -1, 0], [-20, 8, 0.4], [-14, 8, 0.8]] }, 0)
    expect(result?.ok).toBe(true)
    const run = result?.ok ? result.play.players[1].actions![0] : null
    expect(run).toMatchObject({ do: 'run', at: 0.5, speed: 7 })
    expect(run && 'route' in run).toBe(false)
  })

  it('refuses a stroke off the field, returning the problem, and never clamps it', () => {
    const play = frozen(sample())
    const result = drawRun(play, 'X', { points: [[-20, -1, 0], [-20, 5, 0.3], [-35, 5, 0.8]] }, 0)
    expect(result?.ok).toBe(false)
    if (result && !result.ok) {
      expect(result.problems.some(p => p.player === 'X' && p.message.startsWith('X: '))).toBe(true)
    }
    expect(play).toEqual(sample())
  })

  it('refuses a run after an open-ended action', () => {
    const result = drawRun(frozen(sample()), 'CB', { points: [[-20, 7, 0], [-20, 12, 0.4]] })
    expect(result).toMatchObject({ ok: false, problems: [{ player: 'CB', message: 'CB: Set a duration before adding another action.' }] })
  })

  describe('starts from where the engine has him when the run begins', () => {
    // H stands still at (10, 0). Each case is X's earlier timed action, then a run drawn from his original spot.
    const before: [string, Action[]][] = [
      ['a timed follow', [{ do: 'follow', target: 'H', for: 2 }]],
      ['a timed follow, then a wait', [{ do: 'follow', target: 'H', for: 2 }, { do: 'wait', for: 1 }]],
      ['a timed guard', [{ do: 'guard', area: { x: [8, 12], y: [4, 8] }, for: 2 }]],
      ['a timed block', [{ do: 'block', target: 'D', for: 2 }]],
    ]
    const base = (actions: Action[]): Play => frozen({
      version: 1, id: 'origin', name: 'Origin',
      players: [
        { id: 'X', team: 'offense', label: 'X', role: 'WR', start: { x: 0, y: 0 }, actions },
        { id: 'H', team: 'offense', label: 'H', role: 'WR', start: { x: 10, y: 0 }, actions: [] },
        { id: 'D', team: 'defense', label: 'D', role: 'LB', start: { x: 6, y: 3 }, actions: [] },
      ],
    })

    it.each(before)('after %s', (_, actions) => {
      const play = base(actions)
      // Where he is when the new run begins: after his earlier actions end.
      const ends = eventsOf(play).actions.X.at(-1)!.end
      const there = stateAt(play, ends).X
      expect(Math.hypot(there.x, there.y)).toBeGreaterThan(ATTACH_REACH)

      // Drawn from his original spot, which he has left: the drawn start is kept, so he runs to it first.
      const away = drawRun(play, 'X', { points: [[0, 0, 0], [0, 10, 1]] })
      const kept = away?.ok ? away.play.players[0].actions!.at(-1)! : null
      expect(kept?.do === 'run' && kept.path[0]).toEqual({ x: 0, y: 0 })

      // Drawn from where he really is: the stroke starts from him, so his spot is left out of the path.
      const near = drawRun(play, 'X', { points: [[there.x, there.y, 0], [there.x, there.y + 10, 1]] })
      const joined = near?.ok ? near.play.players[0].actions!.at(-1)! : null
      expect(joined?.do === 'run' && joined.path).toEqual([{ x: there.x, y: there.y + 10 }])
    })
  })

  it('attaches for a player with a facing, both at once and after a timed action', () => {
    // The second review: a stand-in run copied his facing into a path point, which failed parsePlay and skipped this.
    const play: Play = frozen({ version: 1, id: 'facing', name: 'Facing', players: [
      { id: 'X', team: 'offense', label: 'X', role: 'WR', start: { x: 0, y: 0, facing: 0.5 }, actions: [] },
      { id: 'H', team: 'offense', label: 'H', role: 'WR', start: { x: 10, y: 0 }, actions: [] },
    ] })
    const now = drawRun(play, 'X', { points: [[1, 0, 0], [1, 10, 1]] })
    expect(now?.ok && now.play.players[0].actions).toEqual([{ do: 'run', path: [{ x: 1, y: 10 }], stroke: { points: [[1, 0, 0], [1, 10, 1]] } }])

    const timed = frozen(setActions(play, 'X', [{ do: 'follow', target: 'H', for: 2 }]))
    const there = stateAt(timed, eventsOf(timed).actions.X[0].end).X
    const later = drawRun(timed, 'X', { points: [[there.x, there.y, 0], [there.x, there.y + 10, 1]] })
    const run = later?.ok ? later.play.players[0].actions![1] : null
    expect(run?.do === 'run' && run.path).toEqual([{ x: there.x, y: there.y + 10 }])
  })

  it('draws on from the end of an earlier run as drawn, when the new run carries straight on from it', () => {
    // The second review's ruling: X runs to (0, 10). Drawn from 1.4 yards off that end, it attaches to the end;
    // drawn from 1.6 yards off, beyond ATTACH_REACH of 1.5, it keeps its drawn start.
    const play: Play = frozen({ version: 1, id: 'join', name: 'Join', players: [
      { id: 'X', team: 'offense', label: 'X', role: 'WR', start: { x: 0, y: 0 }, actions: [{ do: 'run', path: [{ x: 0, y: 10 }] }] },
    ] })
    const near = drawRun(play, 'X', { points: [[-1.4, 10, 0], [10, 10, 1]] })
    const attached = near?.ok ? near.play.players[0].actions![1] : null
    expect(attached?.do === 'run' && attached.path).toEqual([{ x: 10, y: 10 }])
    const far = drawRun(play, 'X', { points: [[1.6, 10, 0], [10, 10, 1]] })
    const kept = far?.ok ? far.play.players[0].actions![1] : null
    expect(kept?.do === 'run' && kept.path).toEqual([{ x: 1.6, y: 10 }, { x: 10, y: 10 }])

    const stroke: Stroke = frozen({ points: [[0, 12.5, 0], [4, 12.5, 0.5], [10, 12.5, 1]] })
    const forced = drawRun(play, 'X', stroke, undefined, { attach: 'always' })
    expect(forced?.ok && forced.play.players[0].actions![1]).toEqual({
      do: 'run', path: [{ x: 10, y: 10 }], stroke,
    })
    expect(forced?.ok && parsePlay(forced.play).ok).toBe(true)
    const drawn = drawRun(play, 'X', { points: [[1, 10, 0], [10, 10, 1]] }, undefined, { attach: 'never' })
    expect(drawn?.ok && drawn.play.players[0].actions![1]).toMatchObject({
      path: [{ x: 1, y: 10 }, { x: 10, y: 10 }],
    })

    // The rule itself. Where the next run turns a corner, the engine rounds it and has him short of (0, 10) when
    // the next run begins; the origin is still the end as drawn. With a gap before it, he has stopped there anyway.
    const corner = frozen(addAction(play, 'X', { do: 'run', path: [{ x: 10, y: 10 }] }))
    const rounded = stateAt(corner, eventsOf(corner).actions.X[1].begin).X
    expect(Math.hypot(rounded.x - 0, rounded.y - 10)).toBeGreaterThan(0.05)
    expect(origin(corner, 'X', 1)).toEqual({ x: 0, y: 10 })
    const late = frozen(changeAction(corner, 'X', 1, { do: 'run', at: 5, path: [{ x: 10, y: 10 }] }))
    const stopped = stateAt(late, 5).X
    expect(origin(late, 'X', 1)).toEqual({ x: stopped.x, y: stopped.y })
  })

  it('returns the same play for a run drawn again exactly, so nothing is added to undo', () => {
    // The review case: runs ending at (0, 4) and (5, 4), a one-second wait, then a run drawn and drawn again.
    let play: Play = { ...sample(), players: [{ id: 'X', team: 'offense', label: 'X', role: 'WR', start: { x: 0, y: 0 }, actions: [
      { do: 'run', path: [{ x: 0, y: 4 }] }, { do: 'run', path: [{ x: 5, y: 4 }] }, { do: 'wait', for: 1 },
    ] }], ball: undefined }
    const drawn: Stroke = { points: [[5, 4, 0], [5, 14, 1]] }
    const first = drawRun(play, 'X', drawn)
    expect(first?.ok).toBe(true)
    play = frozen(first?.ok ? first.play : play)
    const again = drawRun(play, 'X', structuredClone(drawn), 3)
    expect(again?.ok && again.play).toBe(play)
    const history = historyOf(play)
    expect(commit(history, again?.ok ? again.play : play, 'Draw X')).toBe(history)
  })

  it('returns null for a tap', () => {
    expect(drawRun(frozen(sample()), 'LB', { points: [[0, 5, 0], [0.2, 5, 0.1]] })).toBeNull()
  })
})

describe('applyFormation', () => {
  const spots = [
    { label: 'X', role: 'WR', x: -19, y: -1.2 },
    { label: 'Z', role: 'WR', x: 18, y: -1.2 },
    { label: 'QB', role: 'QB', x: 0, y: -6 },
    { label: 'RB', role: 'RB', x: 3.6, y: -6.4 },
  ] as const

  it('places players by label, then by role, adds the rest and leaves unplaced players where they are', () => {
    const { play, moved, added, unplaced } = edited(p => applyFormation(p, { team: 'offense', spots }), firstOf)
    // X by label, then H fills Z by role, QB by label; nobody is left for RB.
    expect(moved).toEqual(['QB', 'X', 'H'])
    expect(added).toEqual(['RB'])
    expect(unplaced).toEqual(['LT'])
    const at = (id: string) => play.players.find(p => p.id === id)!.start
    expect(at('X')).toEqual({ x: -19, y: -1.2 })
    expect(at('H')).toEqual({ x: 18, y: -1.2 })
    expect(at('LT')).toEqual(sample().players[3].start)
    expect(play.players.find(p => p.id === 'RB')).toMatchObject({ role: 'RB', actions: null })
    // Labels and roles are kept, and each moved player's routes come with him by his own move.
    const h = play.players.find(p => p.id === 'H')!
    expect(h).toMatchObject({ label: 'H', role: 'WR' })
    const run = h.actions![0]
    expect(run.do === 'run' && run.stroke).toBe(stroke)
    expect(run.do === 'run' && run.path[0].x).toBeCloseTo(18, 9)
    expect(run.do === 'run' && run.path[0].y).toBeCloseTo(11.8, 9)
    const x = play.players.find(p => p.id === 'X')!.actions![0]
    expect(x.do === 'run' && x.path[0].x).toBeCloseTo(-19, 9)
    expect(x.do === 'run' && x.path[0].y).toBeCloseTo(14.8, 9)
    const qb = play.players.find(p => p.id === 'QB')!.actions![0]
    expect(qb).toEqual({ do: 'run', path: [{ x: 0, y: -9 }], backpedal: true })
  })

  it('refuses the whole formation if any moved route would leave the field, naming every player affected', () => {
    // X breaks out to x = -25 and H to x = -20. Lining X up 2 yards wider and H 8 yards wider takes both past -26.67.
    let play = changeAction(sample(), 'X', 0, { do: 'run', path: [{ x: -20, y: 10 }, { x: -25, y: 10 }] })
    play = frozen(changeAction(play, 'H', 0, { do: 'run', path: [{ x: -12, y: 10 }, { x: -20, y: 10 }], stroke }))
    const before = structuredClone(play)
    const wide = [
      { label: 'X', role: 'WR', x: -22, y: -1 },
      { label: 'H', role: 'WR', x: -20, y: -2 },
      { label: 'QB', role: 'QB', x: 0, y: -6 },
    ] as const
    let error: unknown
    try {
      applyFormation(play, { team: 'offense', spots: wide })
    } catch (e) {
      error = e
    }
    expect(error).toBeInstanceOf(EditError)
    const problems = (error as EditError).problems
    expect(new Set(problems.map(p => p.player))).toEqual(new Set(['X', 'H']))
    expect(problems.map(p => p.message)).toEqual(expect.arrayContaining([
      'X: The run goes off the field.', 'H: The run goes off the field.',
    ]))
    // Nothing was applied, not even the quarterback's move, which on its own would fit.
    expect(play).toEqual(before)
    expect(applyFormation(play, { team: 'offense', spots: [wide[2]] }).moved).toEqual(['QB'])
  })

  it('changes nothing when the same formation is applied again, even with repeated labels', () => {
    // The review case: two cornerbacks labelled S and B, then a nickel-style secondary with two "CB" spots.
    const secondary = {
      team: 'defense' as const,
      spots: [
        { label: 'NB', role: 'CB', x: -10.6, y: 5.8 },
        { label: 'CB', role: 'CB', x: -22.2, y: 8 },
        { label: 'CB', role: 'CB', x: 21, y: 8 },
      ] as const,
    }
    const play: Play = { version: 1, id: 'again', name: 'Again', players: [
      { id: 'S', team: 'defense', label: 'S', role: 'CB', start: { x: -5, y: 6 }, actions: [] },
      { id: 'B', team: 'defense', label: 'B', role: 'CB', start: { x: -15, y: 6 }, actions: [] },
    ] }
    const once = frozen(applyFormation(play, secondary).play)
    const twice = applyFormation(once, secondary)
    expect(twice.play).toBe(once)
    expect(twice.moved).toEqual([])
    expect(twice.added).toEqual([])
    // And for the offense in the sample.
    const offense = frozen(applyFormation(sample(), { team: 'offense', spots }).play)
    expect(applyFormation(offense, { team: 'offense', spots })).toMatchObject({ play: offense, moved: [], added: [] })
  })

  it('touches only the formation team', () => {
    const { play } = edited(p => applyFormation(p, { team: 'defense', spots: [{ label: 'CB', role: 'CB', x: -19, y: 8 }] }), firstOf)
    expect(play.players.filter(p => p.team === 'offense')).toEqual(sample().players.filter(p => p.team === 'offense'))
  })
})

describe('explicit attachment at a joined run', () => {
  const play = frozen(setActions(sample(), 'X', [{ do: 'run', path: [{ x: -10, y: 5 }] }]))
  it.each(['go', 'out', 'in'])('shifts a dense %s from a handle but keeps distant ink', name => {
    const dx = name === 'go' ? 0 : name === 'out' ? -6 : 6
    function stroke(offset: number): Stroke {
      const points: Stroke['points'] = []
      for (let i = 0; i <= 80; i++) points.push([-10, 5 + offset + 0.15 * i, i / 100])
      if (dx) for (let i = 1; i <= 40; i++) points.push([-10 + dx * i / 40, 17 + offset, (80 + i) / 100])
      return frozen({ points })
    }
    const reference = drawRun(play, 'X', stroke(0))
    expect(reference).toMatchObject({ ok: true, route: { name } })
    if (!reference?.ok) throw new Error('Missing reference route')
    for (const offset of [2.5, 15]) {
      const raw = stroke(offset)
      const result = drawRun(play, 'X', raw, undefined, { attach: 'always' })
      if (!result?.ok) throw new Error('Expected a valid joined run')
      const run = result.play.players[1].actions![1]
      expect(parsePlay(result.play).ok).toBe(true)
      expect(run).toMatchObject({ stroke: raw })
      expect(result.reached).toBe(offset === 2.5)
      if (result.reached) {
        expect(result.shift).toEqual({ x: 0, y: -2.5 })
        expect(result.route).toEqual(reference.route)
        expect(run).toEqual({ ...reference.play.players[1].actions![1], stroke: raw })
      } else {
        expect(result.shift).toEqual({ x: 0, y: 0 })
        expect(run.do === 'run' && run.path[0]).toEqual({ x: -10, y: 20 })
      }
    }
  })

  it('passes the handle reach in yards through to a joined run', () => {
    const stroke: Stroke = frozen({ points: [[-4.4, 5, 0], [-4.4, 15, 1]] })
    const result = drawRun(play, 'X', stroke, undefined, { attach: 'always', reach: 7 })
    expect(result).toMatchObject({ ok: true, reached: true, shift: { x: -5.6, y: 0 } })
    expect(result?.ok && result.play.players[1].actions![1]).toEqual({ do: 'run', path: [{ x: -10, y: 15 }], stroke })
  })

  it.each(['auto', 'always', 'never'] as const)('retains an unresolved start under %s', attach => {
    // An open-ended action leaves no usable origin. Only the first sample
    // is outside the field, so dropping it would hide the path problem.
    const stroke: Stroke = { points: [[-28, 7, 0], [-20, 12, 1]] }
    const result = drawRun(frozen(sample()), 'CB', stroke, undefined, { attach })
    expect(result).toMatchObject({ ok: false, problems: [
      { player: 'CB', code: 'invalid-field', where: ['players', expect.any(Number), 'actions', 1, 'path', 0, 'x'] },
    ] })
  })
})

describe('runOrigin', () => {
  // H stands still at (10, 0); D is a linebacker at (6, 3). X's earlier actions vary by case.
  const base = (actions: Action[]): Play => frozen({
    version: 1, id: 'origin', name: 'Origin',
    players: [
      { id: 'X', team: 'offense', label: 'X', role: 'WR', start: { x: 0, y: 0 }, actions },
      { id: 'H', team: 'offense', label: 'H', role: 'WR', start: { x: 10, y: 0 }, actions: [] },
      { id: 'D', team: 'defense', label: 'D', role: 'LB', start: { x: 6, y: 3 }, actions: [] },
    ],
  })
  const cases: [string, Action[]][] = [
    ['a first run', []],
    ['a run joined on to an earlier run', [{ do: 'run', path: [{ x: 0, y: 8 }] }]],
    ['a run after a timed follow', [{ do: 'follow', target: 'H', for: 2 }]],
    ['a run after a timed block', [{ do: 'block', target: 'D', for: 2 }]],
    ['a run after a timed guard', [{ do: 'guard', area: { x: [8, 12], y: [4, 8] }, for: 2 }]],
  ]

  it.each(cases)('is where drawRun starts %s', (_, actions) => {
    const play = base(actions)
    const from = runOrigin(play, 'X')!
    expect(from).not.toBeNull()
    // A stroke begun a yard and a half off, within reach of attach 'always': the run is moved to start exactly there.
    const first = { x: from.x + 1, y: from.y + 1.2 }
    const stroke: Stroke = { points: Array.from({ length: 20 }, (_, i) => [first.x, first.y + i * 0.5, i / 60] as [number, number, number]) }
    const drawn = drawRun(play, 'X', stroke, undefined, { attach: 'always' })
    expect(drawn?.ok).toBe(true)
    if (!drawn?.ok) return
    expect(drawn.reached).toBe(true)
    expect(first.x + drawn.shift.x).toBeCloseTo(from.x, 9)
    expect(first.y + drawn.shift.y).toBeCloseTo(from.y, 9)
  })

  it('is the start, unmoved, for a player with no actions, and nothing after an open-ended action', () => {
    expect(runOrigin(base([]), 'X')).toEqual({ x: 0, y: 0 })
    expect(runOrigin(base([{ do: 'follow', target: 'H' }]), 'X')).toBeNull()
  })

  it('never changes the play it is given', () => {
    const play = base([{ do: 'follow', target: 'H', for: 2 }])
    runOrigin(play, 'X')
    expect(play).toEqual(base([{ do: 'follow', target: 'H', for: 2 }]))
  })
})
