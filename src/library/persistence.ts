import { parsePlay, type Play } from '../engine'

const CURRENT = 'time-it:current'
const PREFIX = 'time-it:play:'
type StorageAccess = Pick<Storage, 'getItem' | 'setItem'>
type RecordOnDisk = { key: string; json: string; id: string }
type Restore = { play?: Play; problems: string[] }

function read(storage: StorageAccess): Restore & { record?: RecordOnDisk } {
  const key = storage.getItem(CURRENT)
  if (key === null) return { problems: [] }
  const json = key.startsWith(PREFIX) ? storage.getItem(key) : null
  if (json === null) return { problems: ['The last saved play could not be found.'] }

  try {
    const result = parsePlay(JSON.parse(json))
    if (!result.ok) return { problems: result.problems.map((problem) => problem.message) }
    return { play: result.play, record: { key, json, id: result.play.id }, problems: [] }
  } catch {
    return { problems: ['The saved play could not be read. Its original text is still on this device.'] }
  }
}

/** One tab's autosave. Startup is read-only, even when the saved play needs repair. */
export function autosave(access: () => StorageAccess = () => window.localStorage) {
  let record: RecordOnDisk | undefined
  let restored: Restore
  try {
    const loaded = read(access())
    record = loaded.record
    restored = loaded
  } catch {
    restored = { problems: ['This browser blocked access to saved plays.'] }
  }

  /** Only committed, validated plays enter here. A fresh open may reuse an existing play id. */
  function save(play: Play, opened = false): string | null {
    if (opened || record?.id !== play.id) record = undefined
    try {
      const storage = access()
      const json = JSON.stringify(play)
      // Never write back to an unreadable record or one changed under us by another tab.
      // A play id is authored data, not permission to replace a previous save.
      let key: string
      if (record && storage.getItem(record.key) === record.json) {
        key = record.key
      } else {
        key = PREFIX + crypto.getRandomValues(new Uint32Array(4)).join('-')
        if (storage.getItem(key) !== null) return 'Could not create a new save. Try editing again.'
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

  return { ...restored, save }
}
