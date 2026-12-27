import { parsePlay, type Play } from '../engine'
import { CURRENT, PREFIX, dateKey, decodeRecord, markEdited, protectedKeys } from './persistence'

export type Entry = {
  key: string
  json: string
  play?: Play
  problems: string[]
  protected: boolean
}

// Discover records independently of the pointer and recovery list, including orphaned saves.
export async function listPlays(storage: Storage, signal?: AbortSignal) {
  const keys = []
  const current = storage.getItem(CURRENT)
  // Recovery metadata may itself be corrupt and storage too full to repair it.
  // Keep every record readable and exportable even then.
  let protectedList: Set<string> | undefined
  try {
    protectedList = new Set(protectedKeys(storage).keys)
  } catch {
    protectedList = undefined
  }
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i)
    if (key?.startsWith(PREFIX)) keys.push({ key, date: Number(storage.getItem(dateKey(key))) || 0 })
  }
  keys.sort((a, b) => b.date - a.date || Number(b.key === current) - Number(a.key === current)
    || a.key.localeCompare(b.key))
  const entries: Entry[] = []
  let start = performance.now()
  for (const { key } of keys) {
    if (signal?.aborted) break
    const json = storage.getItem(key)
    if (json === null) continue
    const { play, problems } = decodeRecord(key, json)
    entries.push({ key, json, play, problems: problems.slice(1), protected: protectedList?.has(key) ?? true })
    if (performance.now() - start > 6) {
      await new Promise(resolve => setTimeout(resolve, 0))
      start = performance.now()
    }
  }
  return entries
}

export function checkRecord(storage: Storage, entry: Entry) {
  if (!entry.key.startsWith(PREFIX) || storage.getItem(entry.key) !== entry.json) {
    throw new Error('This play changed in another tab. Reopen Plays to see it.')
  }
}

export function renamed(storage: Storage, entry: Entry, name: string): Entry {
  checkRecord(storage, entry)
  if (!entry.play || protectedKeys(storage).keys.includes(entry.key)) {
    throw new Error('This copy is protected. Duplicate it to make changes.')
  }
  const result = parsePlay({ ...entry.play, name: name.trim() })
  if (!result.ok) throw new Error('Give the play a name of 1 to 60 characters.')
  const json = JSON.stringify(result.play)
  storage.setItem(entry.key, json)
  markEdited(storage, entry.key)
  return { ...entry, play: result.play, json }
}

// Called when the undo window ends. A pending deletion never touches storage.
export function removePlay(storage: Storage, entry: Entry) {
  checkRecord(storage, entry)
  if (storage.getItem(CURRENT) === entry.key) storage.removeItem(CURRENT)
  storage.removeItem(entry.key)
  storage.removeItem(dateKey(entry.key))
}

export function copyOf(play: Play, duplicate = false) {
  const id = crypto.getRandomValues(new Uint32Array(4)).join('-')
  const name = duplicate ? ('Copy of ' + play.name).slice(0, 60) : play.name
  const result = parsePlay({ ...play, id, name })
  if (!result.ok) throw new Error(result.problems[0].message)
  return result.play
}
