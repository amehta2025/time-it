import { parsePlay, type Play } from '../engine'

export const CURRENT = 'time-it:current'
export const PREFIX = 'time-it:play:'
const DAMAGED = 'time-it:damaged'
const KEPT = 'Your last play could not be opened, so it was kept on this device.'
const BLOCKED = "Plays can't be saved on this device right now."
type StorageAccess = Pick<Storage, 'getItem' | 'setItem'>
type RecordOnDisk = { key: string; json: string; id: string }
type Restore = { play?: Play; problems: string[]; damaged?: string; record?: RecordOnDisk }

function read(storage: StorageAccess): Restore {
  const key = storage.getItem(CURRENT)
  if (key === null) return { problems: [] }
  const json = key.startsWith(PREFIX) ? storage.getItem(key) : null
  if (json === null) return { problems: ['The last saved play could not be found.'] }

  return decodeRecord(key, json)
}

export function decodeRecord(key: string, json: string): Restore {
  try {
    const result = parsePlay(JSON.parse(json))
    if (!result.ok) return { damaged: key, problems: [KEPT, ...result.problems.map(p => p.message)] }
    return { play: result.play, record: { key, json, id: result.play.id }, problems: [] }
  } catch {
    return { damaged: key, problems: [KEPT, 'The saved play could not be read.'] }
  }
}

// Use the first intact recovery list. Never repair a damaged list in place.
// A new list doubles as the marker that we already reported the damage.
export function protectedKeys(storage: StorageAccess, damaged?: string, notices?: string[]) {
  for (let i = 0; ; i++) {
    const key = i ? DAMAGED + ':' + i : DAMAGED
    const raw = storage.getItem(key)
    let keys: unknown
    try {
      keys = JSON.parse(raw ?? '[]')
    } catch {
      continue
    }
    if (!Array.isArray(keys) || !keys.every(item => typeof item === 'string')) continue
    const add = damaged && !keys.includes(damaged)
    if (add) keys.push(damaged)
    const fresh = i > 0 && raw === null
    if (fresh || add) storage.setItem(key, JSON.stringify(keys))
    if (fresh) notices?.push('The recovery list was damaged, so a new list was started.')
    return { keys, key }
  }
}

// Dates are separate so that the saved bytes remain a versioned play.
// A full disk must never prevent publication of an otherwise successful save.
export const dateKey = (key: string) => 'time-it:updated:' + key
export function markEdited(storage: StorageAccess, key: string) {
  try {
    storage.setItem(dateKey(key), String(Date.now()))
  } catch {
    // Older records and saves without room for a date sort after dated ones.
  }
}

/** Startup can index a damaged play, but never writes a play or changes the current pointer. */
export function autosave(access: () => StorageAccess = () => window.localStorage) {
  let restored: Restore
  let readable = false
  try {
    restored = read(access())
    readable = true
  } catch {
    restored = { problems: [BLOCKED] }
  }
  let { record, damaged } = restored
  let index = DAMAGED
  if (readable) {
    try {
      index = protectedKeys(access(), damaged, restored.problems).key
      // The unreadable list might have protected this key.
      if (index !== DAMAGED) record = undefined
      damaged = undefined
    } catch {
      restored.problems.push('Could not list this play for recovery. Check browser storage.')
    }
  }

  // The browser sends storage events only to other documents. An edit to
  // the currently loaded record can occur without a pointer change.
  function watch(notify: () => void) {
    function changed(event: StorageEvent) {
      if (record && (event.key === record.key || event.key === null) && event.newValue !== record.json) notify()
    }
    window.addEventListener('storage', changed)
    return () => window.removeEventListener('storage', changed)
  }

  /** Only committed, validated plays enter here. A fresh open may reuse an existing play id. */
  function save(play: Play, opened = false): string | null {
    if (opened || record?.id !== play.id) record = undefined
    try {
      const storage = access()
      const { keys: protectedList, key: activeIndex } = protectedKeys(storage, damaged)
      if (activeIndex !== index) record = undefined
      index = activeIndex
      damaged = undefined
      const json = JSON.stringify(play)
      // Never replace another tab's edits, even before its storage event arrives.
      let key: string
      if (record && !protectedList.includes(record.key) && storage.getItem(record.key) === record.json) {
        key = record.key
      } else {
        key = PREFIX + crypto.getRandomValues(new Uint32Array(4)).join('-')
        if (protectedList.includes(key) || storage.getItem(key) !== null) {
          return 'Could not create a new save. Try editing again.'
        }
      }

      const current = storage.getItem(CURRENT)
      storage.setItem(key, json)
      record = { key, json, id: play.id }
      // Publish only after the play is safely stored. Keep its key for retries on quota failure.
      if (key !== current) storage.setItem(CURRENT, key)
      markEdited(storage, key)
      return null
    } catch {
      return 'Could not save your changes. Check browser storage before leaving this page.'
    }
  }

  function select(key: string, json: string) {
    const storage = access()
    const next = decodeRecord(key, json)
    if (!key.startsWith(PREFIX) || !next.record || !next.play || storage.getItem(key) !== json) {
      throw new Error('The saved play changed.')
    }
    // A longer key may not fit at quota. The record is already safe on disk.
    // Bind edits to it now and retry the pointer with the next successful save.
    record = next.record
    try {
      storage.setItem(CURRENT, key)
      return { play: next.play, remembered: true }
    } catch {
      return { play: next.play, remembered: false }
    }
  }

  return { play: restored.play, problems: restored.problems, save, watch, select, active: () => record?.key, detach: () => { record = undefined } }
}
