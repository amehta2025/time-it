import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { deflateRawSync } from 'node:zlib'
import { open, press, settled, spotOnPage, tapAt } from './support.ts'

test.use({ acceptDownloads: true })

const controls = (page: Page, info: TestInfo) => (name: string | RegExp) =>
  press(page.getByRole('button', { name, exact: typeof name === 'string' }), info)

function saves(page: Page) {
  return page.evaluate(() => Object.keys(localStorage)
    .filter(key => key.startsWith('time-it:play:')).map(key => localStorage.getItem(key)))
}

test('create, rename, duplicate, undo deletion, reopen and finalize deletion on exit', async ({ page }, info) => {
  const tap = controls(page, info)
  await open(page)
  await tap('Plays')
  await tap('+ New play')
  await tap('Mesh')
  await expect(page.getByRole('button', { name: 'Watch', exact: true })).toBeVisible()
  await tap('Plays')
  await tap(/^Mesh /)
  await tap('Rename')
  await page.getByLabel('Play name').fill('Two crossers')
  await tap('Save name')
  await tap('Undo rename')
  await expect(page.getByRole('button', { name: /^Mesh Open now/ })).toBeVisible()
  await tap('Rename')
  await page.getByLabel('Play name').fill('Two crossers')
  await tap('Save name')
  await tap('Duplicate')
  const both = await saves(page)
  expect(both).toHaveLength(2)
  await tap('Plays')
  await tap(/^Copy of Two crossers/)
  await tap('Delete')
  expect(await saves(page)).toEqual(both)
  await tap('Undo')
  await tap('Watch')
  await tap('Plays')
  await tap(/^Two crossers/)
  await tap('Draw')
  expect(await saves(page)).toEqual(both)
  await page.reload()
  await tap('Plays')
  await tap(/^Two crossers Open/)
  await tap('Delete')
  await tap('Back')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await tap('Plays')
  await expect(page.getByRole('button', { name: /^Copy of Two crossers Open now/ })).toBeVisible()
  expect(await saves(page)).toHaveLength(1)
  await tap('+ New play')
  await tap('Empty page')
  expect(await saves(page)).toHaveLength(2)
  const play = await page.evaluate(() => JSON.parse(localStorage.getItem(localStorage.getItem('time-it:current')!)!))
  expect(play.name).toBe('New play')
  expect(play.players).toHaveLength(1)
  expect(play.players[0]).toMatchObject({ role: 'QB', actions: null, start: { x: 0, y: -5 } })
})

test('broken links clear once and a damaged play can be exported intact', async ({ page }, info) => {
  const tap = controls(page, info)
  await open(page)
  await page.evaluate(() => {
    localStorage.setItem('time-it:play:bad', '{bad')
    localStorage.setItem('time-it:damaged', '["time-it:play:bad"]')
    location.hash = 'play=!!!'
  })
  await expect(page.getByRole('alert')).toBeVisible()
  expect(new URL(page.url()).hash).toBe('')
  await page.reload()
  await tap('Plays')
  await tap(/^Damaged play/)
  await expect(page.getByText('The saved play could not be read.')).toBeVisible()
  const download = page.waitForEvent('download')
  await tap('Export file')
  const stream = await (await download).createReadStream()
  let text = ''
  for await (const chunk of stream) text += chunk
  expect(text).toBe('{bad')
  await tap('Delete')
  await tap('Undo')
  expect(await saves(page)).toEqual(['{bad'])
})

test('100 saves are reachable in newest-first order', async ({ page }, info) => {
  await open(page)
  await page.evaluate(() => {
    const play = { version: 1, id: 'example', players: [
      { id: 'Q', label: 'QB', role: 'QB', team: 'offense', start: { x: 0, y: -5 }, actions: null },
    ] }
    for (let i = 1; i <= 100; i++) {
      const key = 'time-it:play:' + i
      localStorage.setItem(key, JSON.stringify({ ...play, name: 'Practice ' + i }))
      localStorage.setItem('time-it:updated:' + key, String(i))
    }
  })
  const tap = controls(page, info)
  await tap('Plays')
  const rows = page.getByRole('button', { name: /^Practice / })
  await expect(rows).toHaveCount(100)
  await expect(rows.first()).toHaveText(/Practice 100/)
  await press(rows.last(), info)
  await expect(rows.last()).toHaveAttribute('aria-pressed', 'true')
  // An address too long for any link. Shared links carry the app's path but never its query (PR #50 review), so the
  // length goes in the path.
  await page.evaluate(() => history.replaceState(null, '', '/' + 'a'.repeat(7999)))
  await tap('Share link')
  await expect(page.getByRole('status')).toContainText('too large for a link, so share it as a file instead.')
  await expect(page.getByRole('button', { name: 'Export file' })).toBeVisible()
  await tap('Watch')
  expect(await saves(page)).toHaveLength(100)
  await tap('Plays')
  await tap(/^Practice 100 /)
  await tap('Delete')
  await tap(/^Practice 99 /)
  await tap('Delete')
  expect(await saves(page)).toHaveLength(99)
  await tap('Undo')
  await expect(page.getByRole('button', { name: /^Practice 100 / })).toHaveCount(0)
  await tap('Delete')
  await tap(/^Practice 98 /)
  await tap('Watch')
  expect(await saves(page)).toHaveLength(98)
})

test('rename keeps Draw, selection and the previous undo step', async ({ page }, info) => {
  const tap = controls(page, info)
  await open(page)
  await tap('Draw')
  await settled(page)
  await tapAt(page, await spotOnPage(page, 'X', { draw: true }), info)
  const label = page.getByRole('textbox', { name: 'Label' })
  await label.fill('W')
  await label.press('Enter')
  await tap('Plays')
  await tap(/^Dagger Open now/)
  await tap('Rename')
  await page.getByLabel('Play name').fill('Practice')
  await tap('Save name')
  await tap('Back')
  await expect(label).toHaveValue('W')
  await tap('Undo Rename play')
  expect(JSON.parse((await saves(page))[0]!).name).toBe('Dagger')
  await tap('Undo Relabel X')
  await expect(label).toHaveValue('X')
})

test('leaving after deleting the only play starts a blank page but reload keeps a pending delete', async ({ page }, info) => {
  const tap = controls(page, info)
  await open(page)
  await tap('Plays')
  await tap('+ New play')
  await tap('Mesh')
  for (const exit of ['reload', 'Back']) {
    await tap('Plays')
    const row = page.getByRole('button', { name: 'Mesh Open now \u00b7 22 players' })
    await press(row, info)
    await expect(row).toHaveText('MeshOpen now \u00b7 22 players')
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('heading')).toHaveCount(1)
    const back = dialog.getByRole('button', { name: 'Back' })
    expect((await back.boundingBox())!.x).toBeLessThan((await dialog.getByRole('heading').boundingBox())!.x)
    for (const button of await dialog.locator('footer button').all()) {
      await expect(button).toHaveCSS('text-decoration-line', 'underline')
    }
    await tap('Delete')
    await expect(row).toHaveCount(0)
    await expect(page.getByRole('status')).toHaveText('Mesh deleted.')
    await expect(page.getByText('No plays saved yet')).toBeVisible()
    await expect(page.getByText(/Saved here/)).toHaveCount(0)
    if (exit === 'reload') await page.reload()
    else await tap('Back')
  }
  const records = await saves(page)
  expect(records).toHaveLength(1)
  expect(JSON.parse(records[0]!).name).toBe('New play')
})

test('another tab can open a different play silently but changing this record gives notice', async ({ page, context }, info) => {
  const tap = controls(page, info)
  await open(page)
  await tap('Plays')
  await tap('+ New play')
  await tap('Mesh')
  const other = await context.newPage()
  await open(other)
  const otherTap = controls(other, info)
  await otherTap('Plays')
  await otherTap('+ New play')
  await otherTap('Counter')
  await page.bringToFront()
  await settled(page)
  await expect(page.getByRole('alert')).toHaveCount(0)
  await other.bringToFront()
  await otherTap('Plays')
  await otherTap(/^Mesh /)
  await otherTap('Rename')
  await other.getByLabel('Play name').fill('New name')
  await otherTap('Save name')
  await page.bringToFront()
  await expect(page.getByRole('alert')).toContainText('This play was changed in another tab.')
})

test('a quota failure protects the live edit through open, duplicate, templates and links', async ({ page }, info) => {
  const tap = controls(page, info)
  await open(page)
  await tap('Plays')
  await tap('+ New play')
  await tap('Mesh')
  await tap('Plays')
  await tap('+ New play')
  await tap('Dagger')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await settled(page)
  await tapAt(page, await spotOnPage(page, 'X', { draw: true }), info)
  const label = page.getByRole('textbox', { name: 'Label' })
  await page.evaluate(() => {
    // Make Mesh's key strictly longer than Dagger's regardless of the random digits.
    const key = Object.keys(localStorage).find(k => k.startsWith('time-it:play:') &&
      k !== localStorage.getItem('time-it:current'))!
    localStorage.setItem(key + '-'.repeat(64), localStorage.getItem(key)!)
    localStorage.removeItem(key)
  })
  const fillStorage = () => page.evaluate(() => {
    let length = 0
    for (let size = 8 * 1024 * 1024; size >= 1; size /= 2) {
      try {
        localStorage.setItem('fill', 'x'.repeat(length + size))
        length += size
      } catch (error) {
        if (!(error instanceof DOMException && error.name === 'QuotaExceededError')) throw error
      }
    }
  })
  await fillStorage()
  await label.fill('WWW')
  await label.press('Enter')
  await expect(page.getByRole('alert')).toContainText('Could not save')
  const prompt = page.getByRole('dialog', { name: 'Unsaved play' })
  async function cancel() {
    await expect(prompt).toContainText('This play is not saved on this device.')
    await press(prompt.getByRole('button', { name: 'Cancel' }), info)
    await expect(prompt).toHaveCount(0)
  }
  await tap('Plays')
  await tap(/^Mesh /)
  for (const path of ['Watch', 'Draw', 'Duplicate']) {
    await tap(path)
    await cancel()
  }
  await tap(/^Mesh /)
  await tap('+ New play')
  for (const template of ['Dagger', 'Counter', 'Mesh', 'Empty page']) {
    await tap(template)
    await cancel()
  }
  await tap('Back')
  await expect(label).toHaveValue('WWW')
  const token = deflateRawSync((await saves(page)).find(json => json?.includes('"name":"Mesh"'))!).toString('base64url')
  await page.evaluate(value => { location.hash = 'play=' + value }, token)
  const download = page.waitForEvent('download')
  await press(prompt.getByRole('button', { name: 'Export file' }), info)
  const stream = await (await download).createReadStream()
  let bytes = ''
  for await (const chunk of stream) bytes += chunk
  expect(bytes).toContain('"label":"WWW"')
  await cancel()
  await expect(label).toHaveValue('WWW')
  await tap('Plays')
  await tap(/^Mesh /)
  await tap('Watch')
  await tap('Open anyway')
  await expect(page.getByRole('alert')).toHaveText('This play opened, but reloading may reopen the previous play.')
  await expect(page.getByRole('img', { name: /notebook.*Mesh/ })).toBeVisible()
  await page.evaluate(() => localStorage.removeItem('fill'))
  await tap('Plays')
  await tap(/^Mesh Open now/)
  await tap('Rename')
  await page.getByLabel('Play name').fill('Saved again')
  await tap('Save name')
  await tap('Back')
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(await saves(page)).toContainEqual(expect.stringContaining('"name":"Saved again"'))
  // The next switch is to the shorter key. Only the edit fails, so no notice remains after discard.
  await fillStorage()
  await tap('Plays')
  await tap(/^Saved again Open now/)
  await tap('Rename')
  await page.getByLabel('Play name').fill('This longer name will not fit')
  await tap('Save name')
  await expect(page.getByRole('alert')).toContainText('Could not save')
  await tap('Plays')
  await tap(/^Dagger /)
  await tap('Watch')
  await tap('Open anyway')
  await expect(page.getByRole('img', { name: /notebook.*Dagger/ })).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
})
