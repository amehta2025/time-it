import { beforeEach, describe, expect, it } from 'vitest'
import { eventsOf, type Play } from './engine'
import { gunDoubles } from './plays/formations'
import { dagger } from './plays/v1/dagger'
import { BEFORE_SNAP, useStore } from './store'

const s = () => useStore.getState()
const start = useStore.getInitialState()
beforeEach(() => useStore.setState(start, true))

it('tapping a player starts the play just before the snap', () => {
  s().select('H')
  expect(s()).toMatchObject({ view: 'player', selected: 'H', clock: 'playing', t: BEFORE_SNAP })
})
it('switching player keeps the moment you were watching', () => {
  s().select('H')
  s().seek(2)
  s().select('X')
  expect(s()).toMatchObject({ selected: 'X', t: 2 })
})
it('stops at the end, and play again rewinds first', () => {
  s().select('X')
  s().tick(100)
  expect(s()).toMatchObject({ clock: 'stopped', t: eventsOf(s().play).end })
  s().togglePlay()
  expect(s().clock).toBe('rewinding')
  s().tick(100)
  expect(s()).toMatchObject({ clock: 'playing', t: BEFORE_SNAP })
})
it('going back to the page rewinds to the start and stops', () => {
  s().select('X')
  s().seek(3)
  s().showPage()
  s().tick(0.1)
  expect(s().t).toBeCloseTo(2.5)
  s().tick(100)
  expect(s()).toMatchObject({ view: 'page', clock: 'stopped', t: 0 })
})
it('ignores the timeline while the page is flat', () => {
  s().seek(2)
  s().togglePlay()
  expect(s()).toMatchObject({ t: 0, clock: 'stopped' })
})


const x = () => s().play.players.find((p) => p.id === 'X')!

describe('Draw mode', () => {
  it('opens on the flat page with the clock stopped, and Watch comes back to the page', () => {
    s().select('X')
    s().seek(2)
    s().draw()
    expect(s()).toMatchObject({ mode: 'draw', view: 'page', clock: 'stopped', t: 0, chosen: null })
    s().watch()
    expect(s()).toMatchObject({ mode: 'watch', view: 'page' })
  })

  it('shows a drag as drafts, out of history, and commits the drop once, as one step', () => {
    s().draw()
    const before = s().play
    for (let x = -20; x <= -16; x += 0.5) s().drag('X', { x, y: -1.2 })
    expect(s().history.past).toHaveLength(0)
    expect(s().play).not.toBe(before)
    expect(s().drop('X', { x: -16, y: -1.2 })).toBe(true)
    expect(s().history.past).toHaveLength(1)
    expect(s()).toMatchObject({ chosen: 'X', undoing: 'Move X', redoing: null })
    s().undo()
    expect(s().play).toBe(before)
    expect(s().redoing).toBe('Move X')
    s().redo()
    expect(x().start.x).toBe(-16)
  })

  it('keeps the last draft that fits while dragging past the edge of the field', () => {
    s().draw()
    s().drag('X', { x: -18, y: -1.2 })
    const fits = s().play
    s().drag('X', { x: -40, y: -1.2 })
    expect(s().play).toBe(fits)
  })

  it('refuses a drop that does not fit, even after drafts that did: no step, no draft, every problem named', () => {
    // The review case: a valid draft, then the finger lets go beyond the back of the field.
    s().draw()
    const before = s().play
    s().drag('X', { x: -18, y: -6 })
    expect(s().play).not.toBe(before)
    expect(s().drop('X', { x: -18, y: -38 })).toBe(false)
    expect(s().play).toBe(before)
    expect(s().history.past).toHaveLength(0)
    expect(s().undoing).toBeNull()
    expect(s().report).toMatchObject({ refused: true })
    expect(s().report!.details).toContain('X starts off the field.')
  })

  it('drops a draft that is abandoned', () => {
    s().draw()
    const before = s().play
    s().drag('X', { x: -18, y: -1.2 })
    s().cancel()
    expect(s().play).toBe(before)
  })

  it('adds a player with a free label, chooses him, and undo takes him away', () => {
    s().draw()
    s().add('offense', { x: 6, y: 20 })
    const added = s().play.players.at(-1)!
    expect(added).toMatchObject({ label: 'F', team: 'offense', start: { x: 6, y: 20 }, actions: null })
    expect(s()).toMatchObject({ chosen: added.id, undoing: 'Add F' })
    s().undo()
    expect(s().chosen).toBeNull()
    expect(s().play.players.some((p) => p.id === added.id)).toBe(false)
  })

  it('reports what went with a removed player, and undo clears the report with the removal', () => {
    s().draw()
    s().choose('X')
    s().remove('X')
    expect(s().chosen).toBeNull()
    expect(s().report).toMatchObject({ summary: 'Removed X.', refused: false })
    expect(s().report!.details).toContain('FS no longer follows X.')
    // X was the first pick in Watch; the view falls back to another player who is still there.
    expect(s().play.players.some((p) => p.id === s().selected)).toBe(true)
    s().undo()
    expect(s().report).toBeNull()
    expect(s().play.players.some((p) => p.id === 'X')).toBe(true)
    s().redo()
    expect(s().report).toBeNull()
  })

  it('clears the report when someone or somewhere new is chosen', () => {
    s().draw()
    s().remove('X')
    s().choose('H')
    expect(s().report).toBeNull()
    s().remove('H')
    s().offerAdd({ x: 0, y: 20 })
    expect(s().report).toBeNull()
  })

  it('relabels as one step, and refuses a label that is too long', () => {
    s().draw()
    s().relabel('X', 'W')
    expect(x().label).toBe('W')
    expect(s().undoing).toBe('Relabel X')
    s().relabel('X', 'WIDE')
    expect(x().label).toBe('W')
    expect(s().history.past).toHaveLength(1)
    expect(s().report).toMatchObject({ refused: true })
  })

  it('names every player a refused formation would break, and changes nothing', () => {
    // The review case: X and H stand together near the ball with runs out to the far left side. Gun doubles would
    // carry both runs off the field.
    const play: Play = { version: 1, id: 'two', name: 'Two', players: [
      { id: 'X', team: 'offense', label: 'X', role: 'WR', start: { x: 0, y: 0 }, actions: [{ do: 'run', path: [{ x: -24, y: 10 }] }] },
      { id: 'H', team: 'offense', label: 'H', role: 'WR', start: { x: 1, y: 0 }, actions: [{ do: 'run', path: [{ x: -24, y: 10 }] }] },
    ] }
    s().open(play)
    s().draw()
    s().lineUp(gunDoubles)
    expect(s().play).toBe(play)
    expect(s().history.past).toHaveLength(0)
    expect(s().report).toMatchObject({ refused: true, summary: expect.stringMatching(/^Not changed: \d+ problems\.$/) })
    const named = s().report!.details.map((d) => d.split(':')[0])
    expect(new Set(named)).toEqual(new Set(['X', 'H']))
  })

  it('lines a team up as one step, and says how many moved', () => {
    s().draw()
    s().lineUp(gunDoubles)
    // Dagger already stands in gun doubles.
    expect(s().history.past).toHaveLength(0)
    s().open({ ...s().play, players: s().play.players.map((p) => (p.id === 'X' ? { ...p, start: { x: -18, y: -1.2 } } : p)) })
    s().draw()
    s().lineUp(gunDoubles)
    expect(s()).toMatchObject({ undoing: 'Line up in Gun doubles', report: { summary: 'Gun doubles: 1 moved, 0 added.' } })
  })

  it('opening a play starts a fresh history', () => {
    s().draw()
    s().drop('X', { x: -18, y: -1.2 })
    const play = s().play
    s().open(play)
    expect(s().history.past).toHaveLength(0)
    expect(s()).toMatchObject({ mode: 'watch', play, undoing: null, report: null })
  })
})

describe('drawing a run with the pen', () => {
  /** A player with no job yet, standing at (5, -1), for drawing on. */
  const fresh = () => {
    s().draw()
    s().add('offense', { x: 5, y: -1 })
    return s().chosen!
  }
  /** A stroke from (5, -1) straight up the field to y = 15, as the finger gave it. */
  const samples = (): [number, number, number][] => Array.from({ length: 33 }, (_, i) => [5 + i * 0.0003, -1 + i * 0.5, i / 60])

  it('stores the stroke exactly as drawn, as one step, and offers the route without storing it', () => {
    const id = fresh()
    const steps = s().history.past.length
    const [first, ...rest] = samples()
    s().penDown(id, first)
    for (const sample of rest) s().penMove([sample])
    expect(s().history.past).toHaveLength(steps)
    s().penUp()
    expect(s().history.past).toHaveLength(steps + 1)
    expect(s().undoing).toMatch(/'s run$/)
    const run = s().play.players.find((p) => p.id === id)!.actions![0]
    expect(run.do === 'run' && run.stroke).toEqual({ points: samples() })
    // Recognition guesses a go. It is offered, and not on the run.
    expect(s().suggestion).toMatchObject({ id, action: 0, route: { name: 'go' } })
    expect(run.do === 'run' && 'route' in run).toBe(false)
  })

  it('stores the route only when accepted, as its own step', () => {
    const id = fresh()
    const [first, ...rest] = samples()
    s().penDown(id, first)
    s().penMove(rest)
    s().penUp()
    const steps = s().history.past.length
    s().acceptRoute()
    expect(s().history.past).toHaveLength(steps + 1)
    expect(s().suggestion).toBeNull()
    const run = s().play.players.find((p) => p.id === id)!.actions![0]
    expect(run.do === 'run' && run.route).toEqual({ name: 'go' })
    s().undo()
    const back = s().play.players.find((p) => p.id === id)!.actions![0]
    expect(back.do === 'run' && 'route' in back).toBe(false)
  })

  it('turning the guess down, undoing, or choosing someone else stores nothing', () => {
    const id = fresh()
    const [first, ...rest] = samples()
    const draw = () => {
      s().penDown(id, first)
      s().penMove(rest)
      s().penUp()
    }
    draw()
    const steps = s().history.past.length
    s().dismissRoute()
    expect(s().suggestion).toBeNull()
    expect(s().history.past).toHaveLength(steps)
    s().undo()
    s().choose(id)
    draw()
    s().undo()
    expect(s().suggestion).toBeNull()
    draw()
    s().choose('X')
    expect(s().suggestion).toBeNull()
  })

  it('draws nothing for a tap with the pen, or a pen put away', () => {
    const id = fresh()
    const steps = s().history.past.length
    s().penDown(id, [5, -1, 0])
    s().penMove([[5.2, -1, 0.1]])
    s().penUp()
    expect(s().history.past).toHaveLength(steps)
    s().penDown(id, [5, -1, 0])
    s().penMove(samples())
    s().penCancel()
    expect(s().pen).toBeNull()
    expect(s().history.past).toHaveLength(steps)
  })

  it('refuses a run the play cannot take, naming the player, and changes nothing', () => {
    s().draw()
    // The free safety ends Dagger following X with no end: nothing can come after that.
    const before = s().play
    s().penDown('FS', [0, 13, 0])
    s().penMove([[0, 18, 0.2], [0, 22, 0.4]])
    s().penUp()
    expect(s().play).toBe(before)
    expect(s().history.past).toHaveLength(0)
    expect(s().report).toMatchObject({ refused: true })
    expect(s().report!.details[0]).toMatch(/^FS: /)
  })

  it('never names a defender’s run', () => {
    s().draw()
    s().add('defense', { x: 5, y: 8 })
    const id = s().chosen!
    s().penDown(id, [5, 8, 0])
    s().penMove(Array.from({ length: 20 }, (_, i) => [5, 8 + (i + 1) * 0.5, (i + 1) / 60] as [number, number, number]))
    s().penUp()
    expect(s().undoing).toMatch(/'s run$/)
    expect(s().suggestion).toBeNull()
  })
})

describe('from the T11 review', () => {
  it('undo after a formation does not open the formation list again', () => {
    s().open({ ...s().play, players: s().play.players.map((p) => (p.id === 'X' ? { ...p, start: { x: -18, y: -1.2 } } : p)) })
    s().draw()
    s().showFormations(true)
    expect(s().listing).toBe(true)
    s().lineUp(gunDoubles)
    expect(s().listing).toBe(false)
    s().undo()
    expect(s().listing).toBe(false)
    s().showFormations(true)
    s().choose('X')
    expect(s().listing).toBe(false)
  })

  it('redo alone clears the report', () => {
    s().draw()
    s().remove('X')
    s().undo()
    // A refused change leaves a report and the redo still there.
    s().relabel('H', 'WIDE')
    expect(s().report).toMatchObject({ refused: true })
    expect(s().redoing).toBe('Remove X')
    s().redo()
    expect(s().report).toBeNull()
  })
})

describe('the pen begun on its handle', () => {
  /** A new receiver F at (5, -1) with no job yet, chosen. */
  const fresh = () => {
    s().draw()
    s().add('offense', { x: 5, y: -1 })
    return s().chosen!
  }
  /** A stroke straight up from `from`, 12 yards in 30 moves. */
  const up = (from: [number, number]): [number, number, number][] =>
    Array.from({ length: 31 }, (_, i) => [from[0], from[1] + i * 0.4, i / 60])

  it('shows the ink moved onto where his run begins, and stores the stroke unmoved', () => {
    const id = fresh()
    // The finger comes down on the handle, 2.5 yards up and a little right of where he stands.
    const [first, ...rest] = up([5.3, 1.5])
    s().penDown(id, first)
    expect(s().originOf(id)).toEqual({ x: 5, y: -1 })
    expect(s().pen!.far).toBe(false)
    expect(s().pen!.shift.x).toBeCloseTo(-0.3, 9)
    expect(s().pen!.shift.y).toBeCloseTo(-2.5, 9)
    s().penMove(rest)
    s().penUp()
    const run = s().play.players.find((p) => p.id === id)!.actions![0]
    expect(run.do === 'run' && run.stroke!.points).toEqual(up([5.3, 1.5]))
  })

  it("commits the drawn line moved by the same shift, so the run starts at the player (attach 'always')", () => {
    const id = fresh()
    const [first, ...rest] = up([5.3, 1.5])
    s().penDown(id, first)
    s().penMove(rest)
    s().penUp()
    const run = s().play.players.find((p) => p.id === id)!.actions![0]
    if (run.do !== 'run') throw new Error('not a run')
    // The stroke ends at (5.3, 13.5); moved by (-0.3, -2.5) the path ends at (5, 11). It attached, so it leaves out his
    // own spot and keeps nothing back where the finger came down.
    expect(run.path.at(-1)!.x).toBeCloseTo(5, 9)
    expect(run.path.at(-1)!.y).toBeCloseTo(11, 9)
    expect(run.path.every((p) => Math.hypot(p.x - 5.3, p.y - 1.5) > 0.5)).toBe(true)
    expect(s().report).toBeNull()
  })

  it('keeps the drawn start beyond the reach, and says so: from where he stands, with no run yet', () => {
    const id = fresh()
    const [first, ...rest] = up([5, 4])
    s().penDown(id, first)
    expect(s().pen).toMatchObject({ shift: { x: 0, y: 0 }, far: true })
    s().penMove(rest)
    s().penUp()
    expect(s().report).toMatchObject({
      refused: false, summary: "F's run starts where it was drawn: the pen began more than 4 yards from where he stands.",
    })
    expect(s().suggestion).toBeNull()
  })

  it('says "from the end of his line" for a run after another one', () => {
    const id = fresh()
    const [a, ...more] = up([5, 0])
    s().penDown(id, a)
    s().penMove(more)
    s().penUp()
    // His first run ends near (5, 11). A pen put down 6 yards past that is out of reach.
    const [b, ...rest] = up([5, 17])
    s().penDown(id, b)
    s().penMove(rest)
    s().penUp()
    expect(s().report?.summary).toBe("F's run starts where it was drawn: the pen began more than 4 yards from the end of his line.")
  })

  it('takes the reach the pen handle gives it: 5.6 yards out with a 7.2-yard reach starts at the player', () => {
    // A 390 px phone: the handle is 44 px (about 5.6 yards) out, and its reach adds a 12 px finger's slack.
    const id = fresh()
    const [first, ...rest] = up([5, 4.6])
    s().penDown(id, first, 7.2)
    expect(s().pen).toMatchObject({ far: false, reach: 7.2 })
    expect(s().pen!.shift.y).toBeCloseTo(-5.6, 9)
    s().penMove(rest)
    s().penUp()
    const run = s().play.players.find((p) => p.id === id)!.actions![0]
    if (run.do !== 'run') throw new Error('not a run')
    expect(run.path.at(-1)!.y).toBeCloseTo(-1 + 12, 9)
    expect(s().report).toBeNull()
  })

  it('says the reach it was given when the pen is beyond it', () => {
    const id = fresh()
    const [first, ...rest] = up([5, 7])
    s().penDown(id, first, 7.2)
    s().penMove(rest)
    s().penUp()
    expect(s().report?.summary).toBe("F's run starts where it was drawn: the pen began more than 7.2 yards from where he stands.")
  })

  it('has nowhere to start a run after an open-ended action', () => {
    s().draw()
    // The free safety ends Dagger following X with no end.
    expect(s().originOf('FS')).toBeNull()
    expect(s().originOf('H')).not.toBeNull()
  })
})

describe('from the T13 review', () => {
  it("moves the ink by runOrigin for a second run: from the end of his first, not from where he stands", () => {
    s().draw()
    s().add('offense', { x: 5, y: -1 })
    const id = s().chosen!
    s().penDown(id, [5, -1, 0])
    s().penMove(Array.from({ length: 20 }, (_, i) => [5, -1 + (i + 1) * 0.5, (i + 1) / 60] as [number, number, number]))
    s().penUp()
    // His first run ends at (5, 9). The pen comes down 2 yards past it: the ink moves back by those 2 yards.
    expect(s().originOf(id)).toEqual({ x: 5, y: 9 })
    s().penDown(id, [5, 11, 0])
    expect(s().pen!.shift.x).toBeCloseTo(0, 9)
    expect(s().pen!.shift.y).toBeCloseTo(-2, 9)
  })

  it('moves the ink by runOrigin after a timed follow: from where the follow leaves him', () => {
    s().draw()
    s().add('offense', { x: 5, y: -1 })
    const id = s().chosen!
    // Two seconds following X, who runs up the left: he ends somewhere else than where he stood.
    s().open({ ...s().play, players: s().play.players.map((p) => (p.id === id ? { ...p, actions: [{ do: 'follow', target: 'X', for: 2 }] } : p)) })
    s().draw()
    const from = s().originOf(id)!
    expect(Math.hypot(from.x - 5, from.y + 1)).toBeGreaterThan(1)
    s().penDown(id, [from.x + 1, from.y + 1, 0])
    expect(s().pen!.shift.x).toBeCloseTo(-1, 9)
    expect(s().pen!.shift.y).toBeCloseTo(-1, 9)
  })

  it('says "where he will be when this run begins" when something comes before his first run', () => {
    s().open({ ...s().play, players: s().play.players.map((p) => (p.id === 'X' ? { ...p, actions: [{ do: 'wait', for: 1 }] } : p)) })
    s().draw()
    s().penDown('X', [-20, 15, 0], 7)
    s().penMove(Array.from({ length: 20 }, (_, i) => [-20, 15 + (i + 1) * 0.5, (i + 1) / 60] as [number, number, number]))
    s().penUp()
    expect(s().report?.summary).toBe("X's run starts where it was drawn: the pen began more than 7 yards from where he will be when this run begins.")
  })
})

describe('the player panel', () => {
  it('writes his job and why, each as one step to undo, and clears them with an empty text', () => {
    s().draw()
    s().writeJob('X', '  Run deep and wait.  ')
    expect(x().job).toBe('Run deep and wait.')
    expect(s().undoing).toBe("Write X's job")
    s().writeWhy('X', 'It pulls the safety.')
    expect(x().why).toBe('It pulls the safety.')
    s().writeJob('X', '')
    expect(x().job).toBeUndefined()
    s().undo()
    expect(x().job).toBe('Run deep and wait.')
    s().undo()
    s().undo()
    expect(x().job).toBe(dagger.players.find((p) => p.id === 'X')!.job)
  })

  it('refuses a job longer than one short sentence, with a plain message, and cuts nothing', () => {
    s().draw()
    const before = x().job
    expect(s().writeJob('X', 'x'.repeat(120))).toBe(false)
    expect(s().report).toMatchObject({ refused: true, details: ['X: Use 1 to 90 characters for job.'] })
    expect(s().history.past).toHaveLength(0)
    expect(x().job).toBe(before)
    expect(s().writeWhy('X', 'x'.repeat(90))).toBe(true)
    expect(x().why).toHaveLength(90)
  })

  it('changes a step as one step to undo, and removes a step', () => {
    s().draw()
    const lt = () => s().play.players.find((p) => p.id === 'LT')!
    s().editStep('LT', 1, { do: 'block', target: 'LE', for: 2 }, "Set how long for LT's step 2")
    expect(lt().actions![1]).toEqual({ do: 'block', target: 'LE', for: 2 })
    expect(s().undoing).toBe("Set how long for LT's step 2")
    s().removeStep('LT', 1)
    expect(lt().actions).toHaveLength(1)
    s().undo()
    s().undo()
    expect(lt().actions![1]).toEqual({ do: 'block', target: 'LE' })
  })

  it('a duration on an open-ended block gives him a pen', () => {
    s().draw()
    expect(s().originOf('LT')).toBeNull()
    s().editStep('LT', 1, { do: 'block', target: 'LE', for: 2 }, 'Set how long')
    expect(s().originOf('LT')).not.toBeNull()
  })

  it('puts a starts-late warning on the step it belongs to', () => {
    s().draw()
    // LT's block asks to start at 0.1 s, before his drop back ends.
    s().editStep('LT', 1, { do: 'block', target: 'LE', at: 0.1 }, 'Set the start')
    const found = s().problemsOf('LT')
    expect(found.get(1)?.map((p) => p.code)).toContain('starts-late')
    expect(found.get(0)).toBeUndefined()
    // The same object each time for the same play, so the panel does not render again for nothing.
    expect(s().problemsOf('LT')).toBe(found)
  })

  it('opens a step and closes it when someone else is chosen', () => {
    s().draw()
    s().choose('LT')
    s().openStep(1)
    expect(s().step).toBe(1)
    s().choose('LT')
    expect(s().step).toBe(1)
    s().choose('X')
    expect(s().step).toBeNull()
  })
})

describe('the ball', () => {
  /** A dive: the quarterback drops, the back runs past him, and the handoff is set too early, before they meet. */
  const dive: Play = {
    version: 1, id: 'dive', name: 'Dive', players: [
      { id: 'QB', team: 'offense', label: 'QB', role: 'QB', start: { x: 0, y: -1 }, actions: [{ do: 'run', path: [{ x: 0, y: -4 }], backpedal: true }] },
      { id: 'RB', team: 'offense', label: 'RB', role: 'RB', start: { x: 0, y: -7 }, actions: [{ do: 'run', path: [{ x: 0, y: -4.5 }, { x: 0, y: 5 }] }] },
      { id: 'LB', team: 'defense', label: 'LB', role: 'LB', start: { x: 0, y: 5 }, actions: [] },
    ],
    ball: { events: [{ type: 'snap', to: 'QB' }, { type: 'handoff', to: 'RB', at: 0.2 }] },
  }
  const events = () => s().play.ball?.events ?? []

  it('gives the snap to the player tapped, as one step, when there is no ball yet', () => {
    s().open({ ...dive, ball: undefined })
    s().draw()
    s().showBall(true)
    s().tapPlayer('QB')
    expect(events()).toEqual([{ type: 'snap', to: 'QB' }])
    expect(s().undoing).toBe('Snap to QB')
    s().undo()
    expect(s().play.ball).toBeUndefined()
  })

  it('adds a handoff only once the user says who gets it, as one step', () => {
    s().open({ ...dive, ball: { events: [{ type: 'snap', to: 'QB' }] } })
    s().draw()
    s().showBall(true)
    s().startAdding('handoff')
    // Nothing is stored while it waits for who gets it.
    expect(s().history.past).toHaveLength(0)
    s().tapPlayer('RB')
    expect(events()).toEqual([{ type: 'snap', to: 'QB' }, { type: 'handoff', to: 'RB', at: 1 }])
    expect(s()).toMatchObject({ undoing: "Add QB's handoff to RB", adding: null, event: 1 })
    expect(s().history.past).toHaveLength(1)
  })

  it('adds a handoff before a later throw, in time order, at the time the user chose', () => {
    s().draw()
    s().showBall(true)
    // By default it comes after the throw is caught, when someone has the ball again.
    s().startAdding('handoff')
    const throwRow = eventsOf(s().play).ball[1]
    expect(s().adding!.at).toBeGreaterThan(throwRow.arrives)
    s().timeAdding('0.8')
    s().tapPlayer('RB')
    expect(events()).toEqual([{ type: 'snap', to: 'QB' }, { type: 'handoff', to: 'RB', at: 0.8 }, { type: 'throw', to: 'X', at: throwRow.at }])
    expect(s()).toMatchObject({ undoing: "Add QB's handoff to RB", event: 1, adding: null })
    expect(s().history.past).toHaveLength(1)
  })

  it('uses the time written for an add when a receiver is tapped before the field is finished', () => {
    s().draw()
    s().showBall(true)
    s().startAdding('handoff')
    // Written, never finished with Enter or by leaving the field: the finger lifts on RB first.
    s().writeAdding('0.8')
    s().tapPlayer('RB')
    expect(events().map((e) => [e.type, e.to])).toEqual([['snap', 'QB'], ['handoff', 'RB'], ['throw', 'X']])
    expect(events()[1]).toMatchObject({ at: 0.8 })
    expect(s().history.past).toHaveLength(1)
  })

  it.each([['-2', 'Use more than 0 and at most 20 seconds.'], ['21', 'Use more than 0 and at most 20 seconds.'], ['soon', 'Write a number.'], ['0.805', 'Use at most two decimals.']])(
    'refuses %s written for an add, keeps the add open, and changes nothing', (text, why) => {
      s().draw()
      s().showBall(true)
      s().startAdding('throw')
      const before = s().history
      s().writeAdding(text)
      s().tapPlayer('Z')
      s().giveTo('H')
      expect(s().history).toBe(before)
      expect(s().adding).toMatchObject({ type: 'throw', error: why })
    })

  it('when the time written is put back (Escape), the receiver gets the time shown', () => {
    s().draw()
    s().showBall(true)
    s().startAdding('handoff')
    const shown = s().adding!.at
    s().writeAdding('0.8')
    s().writeAdding(null)
    s().tapPlayer('RB')
    expect(events()[events().length - 1]).toMatchObject({ type: 'handoff', to: 'RB', at: shown })
  })

  it('a refused time goes with its add: cancelling or starting another clears it', () => {
    s().draw()
    s().showBall(true)
    s().startAdding('throw')
    expect(s().timeAdding('21')).toBe(false)
    expect(s().adding!.error).toMatch(/at most 20/)
    s().startAdding(null)
    s().startAdding('handoff')
    expect(s().adding).toMatchObject({ error: null, text: null })
  })

  it('a tap on the paper while choosing who gets the ball only stops choosing, and stays in the ball panel', () => {
    s().draw()
    s().showBall(true)
    s().startAdding('throw')
    s().tapPaper({ x: -20, y: 30 })
    expect(s()).toMatchObject({ ballOpen: true, adding: null, addAt: null, chosen: null })
    s().openEvent(1)
    s().tapPaper({ x: -20, y: 30 })
    expect(s()).toMatchObject({ ballOpen: true, event: null, addAt: null })
    expect(s().history.past).toHaveLength(0)
    // Outside the ball panel, the same tap offers to add a player there, as before.
    s().showBall(false)
    s().tapPaper({ x: -20, y: 30 })
    expect(s().addAt).toEqual({ x: -20, y: 30 })
  })

  it('keeps an event with a problem, and says what is wrong on that event', () => {
    s().open(dive)
    // The handoff is too early: they are too far apart. The engine skips it; the play keeps it.
    expect(events()).toHaveLength(2)
    expect(eventsOf(s().play).ball[1].valid).toBe(false)
    expect(s().ballProblems().get(1)!.map((p) => p.code)).toEqual(['handoff-too-far'])
    expect(s().ballProblems().has(0)).toBe(false)
  })

  it('offers a better handoff time, applies nothing until it is accepted, and accepting is one step', () => {
    s().open(dive)
    s().draw()
    s().showBall(true)
    const offer = s().ballOffers().get(1)!
    expect(offer.kind).toBe('handoff-timing')
    expect(events()[1]).toMatchObject({ at: 0.2 })
    s().acceptOffer(1)
    expect(s().history.past).toHaveLength(1)
    expect(s().play).toBe(offer.next)
    expect(s().undoing).toMatch(/^Move QB's handoff to 0\.82 s$/)
    expect(s().ballProblems().size).toBe(0)
    s().undo()
    expect(events()[1]).toMatchObject({ at: 0.2 })
    expect(s().history.past).toHaveLength(0)
  })

  it('moves an event while dragging as a draft, and commits it once on release', () => {
    s().open(dive)
    s().draw()
    s().showBall(true)
    s().dragEvent(1, 0.5)
    s().dragEvent(1, 0.64)
    expect(events()[1]).toMatchObject({ at: 0.65 })
    expect(s().history.past).toHaveLength(0)
    s().dropEvent(1, 0.8)
    expect(events()[1]).toMatchObject({ at: 0.8 })
    expect(s()).toMatchObject({ undoing: "Move QB's handoff to 0.8 s" })
    expect(s().history.past).toHaveLength(1)
  })

  it('gives the open event to a player tapped on the page, and removes an event', () => {
    s().open(dive)
    s().draw()
    s().showBall(true)
    s().openEvent(1)
    s().tapPlayer('LB')
    // A handoff goes to a teammate: the editor refuses one to the other team, and says why.
    expect(s().report).toMatchObject({ refused: true })
    expect(events()[1]).toMatchObject({ to: 'RB' })
    s().removeEvent(1)
    expect(events()).toEqual([{ type: 'snap', to: 'QB' }])
    expect(s().undoing).toBe("Remove QB's handoff")
  })
})
