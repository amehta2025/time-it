import { beforeEach, describe, expect, it } from 'vitest'
import { EditError, movePlayer, removePlayer } from './editor'
import { eventsOf } from './engine'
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

describe('Draw mode', () => {
  it('opens on the flat page with the clock stopped, and Watch comes back to the page', () => {
    s().select('X')
    s().seek(2)
    s().draw()
    expect(s()).toMatchObject({ mode: 'draw', view: 'page', clock: 'stopped', t: 0, chosen: null })
    s().watch()
    expect(s()).toMatchObject({ mode: 'watch', view: 'page' })
  })

  it('shows a draft without keeping it, and a drag commits once, as one step', () => {
    s().draw()
    const before = s().play
    for (let x = -20; x <= -16; x += 0.5) s().preview(movePlayer(s().history.present, 'X', { x, y: -1.2 }))
    expect(s().history.past).toHaveLength(0)
    expect(s().play).not.toBe(before)
    s().edit(s().play, 'Move X')
    expect(s().history.past).toHaveLength(1)
    s().undo()
    expect(s().play).toBe(before)
    s().redo()
    expect(s().play.players.find((p) => p.id === 'X')!.start.x).toBe(-16)
  })

  it('drops a draft that is not committed', () => {
    s().draw()
    const before = s().play
    s().preview(movePlayer(before, 'X', { x: -18, y: -1.2 }))
    s().cancel()
    expect(s().play).toBe(before)
  })

  it('lets go of a chosen or watched player who is removed, and finds him again on undo', () => {
    s().draw()
    s().choose('X')
    s().edit(removePlayer(s().history.present, 'X').play, 'Remove X')
    // X was the first pick in Watch; the view falls back to another player who is still there.
    expect(s().chosen).toBeNull()
    expect(s().play.players.some((p) => p.id === s().selected)).toBe(true)
    s().undo()
    expect(s().play.players.some((p) => p.id === 'X')).toBe(true)
  })

  it('refuses an edit that would break the play, and keeps the play as it was', () => {
    s().draw()
    const before = s().play
    expect(() => s().edit({ ...before, players: [] }, 'Break')).toThrow(EditError)
    expect(s().play).toBe(before)
    expect(s().history.past).toHaveLength(0)
  })

  it('opening a play starts a fresh history', () => {
    s().draw()
    s().edit(movePlayer(s().history.present, 'X', { x: -18, y: -1.2 }), 'Move X')
    const play = s().play
    s().open(play)
    expect(s().history.past).toHaveLength(0)
    expect(s()).toMatchObject({ mode: 'watch', play })
  })
})
