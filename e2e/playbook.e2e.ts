import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { open, press } from './support.ts'

test.use({ acceptDownloads: true })

const controls = (page: Page, info: TestInfo) => (name: string | RegExp) =>
  press(page.getByRole('button', { name, exact: typeof name === 'string' }), info)

function saves(page: Page) {
  return page.evaluate(() => Object.keys(localStorage)
    .filter(key => key.startsWith('time-it:play:')).map(key => localStorage.getItem(key)))
}

test('create, rename, duplicate, undo deletion, reopen and confirm deletion', async ({ page }, info) => {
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
  await expect(page.getByRole('heading', { name: 'Mesh' })).toBeVisible()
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
  await tap('Confirm delete')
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
  await expect(page.getByRole('heading', { name: 'Practice 1', exact: true })).toBeVisible()
  await page.evaluate(() => history.replaceState(null, '', '?' + 'a'.repeat(7999)))
  await tap('Share link')
  await expect(page.getByRole('status')).toContainText('too large for a link')
  await expect(page.getByRole('button', { name: 'Export file' })).toBeVisible()
  await tap('Watch')
  expect(await saves(page)).toHaveLength(100)
})
