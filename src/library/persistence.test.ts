import { describe, expect, it } from 'vitest'
import type { Play } from '../engine'
import { autosave } from './persistence'

const play: Play = {
  version: 1, id: 'test', name: 'Practice',
  players: [
    { id: 'Q', team: 'offense', role: 'QB', label: 'QB', start: { x: 0, y: -4 }, actions: [] },
    { id: 'X', team: 'offense', role: 'WR', label: 'X', start: { x: 5, y: 0 }, actions: [
      { do: 'run', path: [{ x: 5, y: 8 }], stroke: { points: [[5, 0, 0], [5, 8, 1]] } },
    ] },
    { id: 'D', team: 'defense', role: 'CB', label: 'CB', start: { x: 5, y: 5 }, actions: null },
  ],
  ball: { events: [{ type: 'snap', to: 'Q' }] },
}
const edit = { ...play, name: 'Changed' }
const current = 'time-it:current'

function disk() {
  const data = new Map<string, string>()
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value) },
  }
  const start = () => autosave(() => storage)
  const key = () => data.get(current)!
  return { data, storage, start, key }
}

describe('autosave', () => {
  it('starts read-only and restores raw play JSON, including strokes and undecided actions', () => {
    const { start, key, data } = disk()
    const first = start()
    expect(first.play).toBeUndefined()
    expect(data.size).toBe(0)
    expect(first.save(play)).toBeNull()
    expect(data.get(key())).toBe(JSON.stringify(play))
    const second = start()
    expect(second.play).toEqual(play)
    expect(second.save(edit)).toBeNull()
    expect(data.size).toBe(2)
    expect(start().play).toEqual(edit)
  })

  it.each([
    ['{', 'could not be read'],
    [JSON.stringify({ ...play, version: 99 }), 'newer version'],
    [JSON.stringify({ ...play, players: [{ ...play.players[0], start: { x: 88, y: 0 } }] }), 'QB'],
  ])('keeps a rejected record untouched even after editing the fallback', (raw, reason) => {
    const { start, key, data } = disk()
    start().save(play)
    const damaged = key()
    data.set(damaged, raw)
    const fallback = start()
    expect(fallback.play).toBeUndefined()
    expect(fallback.problems.join(' ')).toContain(reason)
    expect(key()).toBe(damaged)
    expect(fallback.save(play)).toBeNull()
    expect(fallback.save(edit)).toBeNull()
    expect(data.get(damaged)).toBe(raw)
    expect(start().play).toEqual(edit)
  })

  it('does not follow a pointer outside the play namespace', () => {
    const { start, data } = disk()
    data.set(current, 'other')
    data.set('other', JSON.stringify(play))
    const session = start()
    expect(session.problems).toHaveLength(1)
    session.save(edit)
    expect(data.get('other')).toBe(JSON.stringify(play))
  })

  it('preserves a record changed while this tab was open', () => {
    const { start, data, key } = disk()
    const session = start()
    session.save(play)
    const changed = key()
    data.set(changed, 'broken')
    session.save(edit)
    expect(data.get(changed)).toBe('broken')
    expect(start().play).toEqual(edit)
  })

  it('opens a separate copy even if another play has the same id', () => {
    const { start, data, key } = disk()
    const session = start()
    session.save(play)
    const original = key()
    session.save(edit, true)
    expect(key()).not.toBe(original)
    expect(data.get(original)).toBe(JSON.stringify(play))
  })

  it('reports inaccessible storage both at startup and on edits', () => {
    const session = autosave(() => { throw new Error('denied') })
    expect(session.problems).toHaveLength(1)
    expect(session.save(play)).toMatch(/could not save/i)
  })

  it('retains the previous play on quota failure and retries a failed pointer without leaking copies', () => {
    const { start, data, storage } = disk()
    const session = start()
    session.save(play)
    const write = storage.setItem
    storage.setItem = () => { throw new Error('full') }
    expect(session.save(edit)).toMatch(/could not save/i)
    expect(start().play).toEqual(play)
    storage.setItem = (key, value) => {
      if (key === current) throw new Error('full')
      write(key, value)
    }
    expect(session.save(edit, true)).toMatch(/could not save/i)
    expect(start().play).toEqual(play)
    storage.setItem = write
    expect(session.save(edit)).toBeNull()
    expect(data.size).toBe(3)
    expect(start().play).toEqual(edit)
  })
})
