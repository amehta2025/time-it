import { beforeEach, expect, it } from 'vitest'
import { eventsOf } from './engine/legacy'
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
