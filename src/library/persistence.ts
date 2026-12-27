import { parsePlay, type Play } from '../engine'

const CURRENT = 'time-it:current'
const PREFIX = 'time-it:play:'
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

  try {
    const result = parsePlay(JSON.parse(json))
    if (!result.ok) return { damaged: key, problems: [KEPT, ...result.problems.map(p => p.message)] }
    return { play: result.play, record: { key, json, id: result.play.id }, problems: [] }
  } catch {
    return { damaged: key, problems: [KEPT, 'The saved play could not be read.'] }
  }
}

// Never replace a damaged index with an empty one. A failed write keeps
// the old pointer in place until we can record the damaged key.
function protectedKeys(storage: StorageAccess, damaged?: string): string[] {
  const keys: unknown = JSON.parse(storage.getItem(DAMAGED) ?? '[]')
  if (!Array.isArray(keys) || !keys.every(key => typeof key === 'string')) {
    throw new Error('Cannot read the damaged play list.')
  }
  if (damaged && !keys.includes(damaged)) {
    keys.push(damaged)
    storage.setItem(DAMAGED, JSON.stringify(keys))
  }
  return keys
}

/** Startup can index a damaged play, but never writes a play or changes the current pointer. */
export function autosave(access: () => StorageAccess = () => window.localStorage) {
  let restored: Restore
  try {
    restored = read(access())
  } catch {
    restored = { problems: [BLOCKED] }
  }
  let { record, damaged } = restored
  if (damaged) {
    try {
      protectedKeys(access(), damaged)
      damaged = undefined
    } catch {
      restored.problems.push('Could not list this play for recovery. Check browser storage.')
    }
  }

  // The browser sends storage events only to other documents. An edit to
  // the currently loaded record can occur without a pointer change.
  function watch(notify: () => void) {
    function changed(event: StorageEvent) {
      if (event.key === CURRENT || event.key === record?.key) notify()
    }
    window.addEventListener('storage', changed)
    return () => window.removeEventListener('storage', changed)
  }

  /** Only committed, validated plays enter here. A fresh open may reuse an existing play id. */
  function save(play: Play, opened = false): string | null {
    if (opened || record?.id !== play.id) record = undefined
    try {
      const storage = access()
      const protectedList = protectedKeys(storage, damaged)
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
      return null
    } catch {
      return 'Could not save your changes. Check browser storage before leaving this page.'
    }
  }

  return { play: restored.play, problems: restored.problems, save, watch }
}
