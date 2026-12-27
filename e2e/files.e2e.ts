import { expect, test } from '@playwright/test'
import { build } from 'vite'
import { collectErrors, open, press } from './support.ts'

// Exercise the real browser File and stream implementations before sharing
// controls exist. Only the existing test hook opens the validated play.
let script: string
test.beforeAll(async () => {
  const bundle = await build({
    configFile: false, logLevel: 'silent',
    build: { write: false, lib: { entry: 'src/library/transfer.ts', formats: ['iife'], name: 'transfer' } },
  })
  if (!Array.isArray(bundle)) throw new Error('Expected a browser library bundle')
  script = bundle[0].output[0].code
})

test('importing the same file twice creates distinct saves and preserves raw ink', async ({ page }, info) => {
  const check = collectErrors(page)
  await open(page)
  await page.addScriptTag({ content: script })
  const play = {
    version: 1, id: 'example', players: [{
      id: 'X', label: 'X', team: 'offense', role: 'WR', start: { x: 0, y: 1 },
      actions: [{ do: 'run', path: [{ x: 0, y: 10 }], stroke: { points: [[0, 1, 0], [0, 10, 0.5]] } }],
    }],
  }
  const records = await page.evaluate(async play => {
    const { transfer, timeIt } = window as unknown as {
      transfer: {
        exportFile(play: unknown): { ok: true; value: File } | { ok: false; problems: string[] }
        importFile(file: File): Promise<{ ok: true; value: unknown } | { ok: false; problems: string[] }>
      }
      timeIt: { load: (value: unknown) => void }
    }
    const keys = []
    for (const name of ['First', 'Second']) {
      const file = transfer.exportFile({ ...play, name })
      if (!file.ok) throw new Error(file.problems.join(' '))
      const read = await transfer.importFile(file.value)
      if (!read.ok) throw new Error(read.problems.join(' '))
      timeIt.load(read.value)
      keys.push(localStorage.getItem('time-it:current')!)
    }
    const invalid = await transfer.importFile(new File(['{'], 'bad.json'))
    const large = await transfer.importFile(new File([new Uint8Array(262145)], 'large.json'))
    return { rejected: !invalid.ok && !large.ok, current: localStorage.getItem('time-it:current'), keys,
      copies: keys.map(key => JSON.parse(localStorage.getItem(key)!)) }
  }, play)
  expect(records.rejected).toBe(true)
  expect(records.keys[0]).not.toBe(records.keys[1])
  expect(records.current).toBe(records.keys[1])
  expect(records.copies).toEqual([{ ...play, name: 'First' }, { ...play, name: 'Second' }])
  await press(page.getByRole('button', { name: 'Draw', exact: true }), info)
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled()
  check()
})
