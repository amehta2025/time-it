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
    expect(data.size).toBe(3) // one play, its date and the pointer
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
    expect(data.size).toBe(5) // two plays, their dates and the pointer
    expect(start().play).toEqual(edit)
  })

  it('indexes a failed restore once and protects the record even if its contents are later repaired', () => {
    const { start, key, data } = disk()
    start().save(play)
    const bad = key()
    data.set(bad, '{')
    expect(start().problems[0]).toBe('Your last play could not be opened, so it was kept on this device.')
    start()
    expect(JSON.parse(data.get('time-it:damaged')!)).toEqual([bad])
    data.set(bad, JSON.stringify(play))
    expect(start().save(edit)).toBeNull()
    expect(key()).not.toBe(bad)
    expect(data.get(bad)).toBe(JSON.stringify(play))
  })

  it('keeps the pointer on the damaged save until indexing succeeds', () => {
    const { start, key, data, storage } = disk()
    start().save(play)
    const bad = key()
    data.set(bad, '{')
    const write = storage.setItem
    storage.setItem = () => { throw new Error('full') }
    const fallback = start()
    expect(fallback.problems.join(' ')).toMatch(/recovery/)
    expect(fallback.save(edit)).toMatch(/could not save/i)
    expect(key()).toBe(bad)
    storage.setItem = write
    expect(fallback.save(edit)).toBeNull()
    expect(JSON.parse(data.get('time-it:damaged')!)).toEqual([bad])
    expect(data.get(bad)).toBe('{')
    expect(start().play).toEqual(edit)
  })

  it.each(['{}', '"x"', '[1]', 'null', '{'])('preserves index %s and starts a new recovery list once', raw => {
    const { start, key, data } = disk()
    start().save(play)
    const original = key()
    data.set('time-it:damaged', raw)
    const missing = disk()
    missing.data.set('time-it:current', original)
    missing.data.set('time-it:damaged', raw)
    expect(missing.start().problems).toEqual([
      'The last saved play could not be found.',
      'The recovery list was damaged, so a new list was started.',
    ])
    expect(missing.start().problems).toEqual(['The last saved play could not be found.'])
    const recovered = start()
    expect(recovered.problems).toEqual(['The recovery list was damaged, so a new list was started.'])
    expect(recovered.play).toEqual(play)
    expect(recovered.save(edit)).toBeNull()
    expect(data.get(original)).toBe(JSON.stringify(play))
    expect(start()).toMatchObject({ play: edit, problems: [] })
    const bad = key()
    data.set(bad, '{')
    start()
    expect(JSON.parse(data.get('time-it:damaged:1')!)).toEqual([bad])
    expect(data.get('time-it:damaged')).toBe(raw)
  })

  it('forks a stale edit even when two tabs originally restored the same play', () => {
    const { start, data, key } = disk()
    start().save(play)
    const a = start(), b = start()
    a.save({ ...play, name: 'A1' })
    const first = key()
    b.save({ ...play, name: 'B1' })
    const second = key()
    a.save({ ...play, name: 'A2' })
    b.save({ ...play, name: 'B2' })
    expect(JSON.parse(data.get(first)!).name).toBe('A2')
    expect(JSON.parse(data.get(second)!).name).toBe('B2')
  })
})
