import { expect, it } from 'vitest'
import type { Play } from '../engine'
import { copyOf, listPlays, removePlay, renamed } from './book'
import { autosave, CURRENT, dateKey, PREFIX } from './persistence'

const original: Play = {
  version: 1, id: 'one', name: 'First',
  players: [{ id: 'Q', team: 'offense', label: 'QB', role: 'QB', start: { x: 0, y: -5 }, actions: null }],
}

function disk(): Storage {
  const data = new Map<string, string>()
  return {
    get length() { return data.size },
    key: i => [...data.keys()][i] ?? null,
    clear: () => data.clear(),
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value) },
    removeItem: key => { data.delete(key) },
  }
}

it('orders edits independently of the open pointer and binds edits to the selected record', async () => {
  const storage = disk()
  const session = autosave(() => storage)
  session.save(original)
  const first = session.active()!
  session.save({ ...original, name: 'Second' }, true)
  const second = session.active()!
  storage.setItem(dateKey(first), '1')
  storage.setItem(dateKey(second), '2')
  session.select(first, JSON.stringify(original))
  expect(storage.getItem(CURRENT)).toBe(first)
  expect((await listPlays(storage)).map(e => e.key)).toEqual([second, first])
  session.save({ ...original, name: 'Changed' })
  const list = await listPlays(storage)
  expect(list.map(e => e.play?.name)).toEqual(['Changed', 'Second'])
  removePlay(storage, list[1])
  expect(storage.getItem(CURRENT)).toBe(first)
  expect(storage.getItem(dateKey(second))).toBeNull()
})

it('never overwrites or deletes changes made in another tab or renames a protected save', async () => {
  const storage = disk()
  const session = autosave(() => storage)
  session.save(original)
  const [entry] = await listPlays(storage)
  storage.setItem('time-it:damaged', JSON.stringify([entry.key]))
  expect(() => renamed(storage, entry, 'Change')).toThrow(/protected/)
  storage.setItem(entry.key, '{')
  expect(() => renamed(storage, entry, 'Change')).toThrow(/changed/)
  expect(() => removePlay(storage, entry)).toThrow(/changed/)
  expect(() => session.select(entry.key, entry.json)).toThrow()
  expect(storage.getItem(entry.key)).toBe('{')
  session.save(original)
  expect(session.active()).not.toBe(entry.key)
})

it('still lists damaged and orphaned saves if the recovery list cannot be repaired', async () => {
  const storage = disk()
  storage.setItem('time-it:damaged', 'false')
  storage.setItem(PREFIX + 'a', 'bad')
  storage.setItem(PREFIX + 'b', JSON.stringify(original))
  storage.setItem = () => { throw new Error('Quota exceeded') }
  const entries = await listPlays(storage)
  expect(entries[0].json).toBe('bad')
  expect(entries[0].problems).toEqual(['The saved play could not be read.'])
  expect(entries[1].play).toEqual(original)
  expect(entries[1].protected).toBe(true)
})

it('copies a maximum length name into a distinct valid record without changing the original', () => {
  const source = { ...original, name: 'a'.repeat(60) }
  const copy = copyOf(source, true)
  expect(copy.name).toHaveLength(60)
  expect(copy.id).not.toBe(source.id)
  expect(copy.players).toEqual(source.players)
  expect(copy.players).not.toBe(source.players)
  expect(source.name).toBe('a'.repeat(60))
})

it('opens a saved record when its pointer cannot fit and retries on the next save', () => {
  const storage = disk()
  const session = autosave(() => storage)
  session.save(original)
  const first = session.active()!
  const key = first + '-longer'
  const second = { ...original, name: 'Second' }
  const json = JSON.stringify(second)
  storage.setItem(key, json)
  const write = storage.setItem
  storage.setItem = () => { throw new Error('Quota') }
  expect(session.select(key, json)).toEqual({ play: second, remembered: false })
  expect(session.active()).toBe(key)
  expect(storage.getItem(CURRENT)).toBe(first)
  storage.setItem = write
  expect(session.save({ ...second, name: 'Edited' })).toBeNull()
  expect(storage.getItem(CURRENT)).toBe(key)
  expect(storage.getItem(first)).toBe(JSON.stringify(original))
  expect(autosave(() => storage).play?.name).toBe('Edited')
})
