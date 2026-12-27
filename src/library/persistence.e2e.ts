import { expect, test, type Page } from '@playwright/test'
import { collectErrors, drag, open, press, settled, spotOnPage, tapAt } from '../../e2e/support.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const saved = (page: Page) => page.evaluate(() => localStorage.getItem(localStorage.getItem('time-it:current')!)!)

test('only committed moves, undo and redo save, and reload shows the moved player', async ({ page }, info) => {
  const check = collectErrors(page)
  await open(page)
  const monitor = await page.context().newCDPSession(page)
  await monitor.send('DOMStorage.enable')
  const writes: string[] = []
  monitor.on('DOMStorage.domStorageItemAdded', ({ key }) => writes.push(key))
  monitor.on('DOMStorage.domStorageItemUpdated', ({ key }) => writes.push(key))
  await press(button(page, 'Draw'), info)
  await settled(page)
  const from = await spotOnPage(page, 'X', { draw: true })
  const to = { x: from.x + 40, y: from.y - 30 }
  expect(await saved(page)).toBeNull()
  await drag(page, from, to, info)
  await expect(button(page, 'Undo Move X')).toBeEnabled()
  const moved = await saved(page)
  expect(JSON.parse(moved).version).toBe(1)
  expect(writes.filter(key => key.startsWith('time-it:play:'))).toHaveLength(1)
  await monitor.detach()
  await press(button(page, 'Undo Move X'), info)
  expect(await saved(page)).not.toBe(moved)
  await press(button(page, 'Redo Move X'), info)
  expect(await saved(page)).toBe(moved)
  await page.reload()
  await press(button(page, 'Draw'), info)
  await settled(page)
  await tapAt(page, to, info)
  await expect(page.getByRole('textbox', { name: 'Label' })).toHaveValue('X')
  await expect(button(page, 'Undo')).toBeDisabled()
  check()
})

test('shows the saved problem as text and edits a separate copy after a failed restore', async ({ page }, info) => {
  const check = collectErrors(page)
  await open(page)
  const raw = await page.evaluate(() => {
    const data = JSON.stringify({ version: 1, id: 'dagger', name: 'Dagger', players: [
      { id: 'X', label: '<b>', team: 'offense', role: 'WR', start: { x: 100, y: 0 }, actions: [] },
    ] })
    localStorage.setItem('time-it:play:bad', data)
    localStorage.setItem('time-it:current', 'time-it:play:bad')
    return data
  })
  await page.reload()
  const alert = page.getByRole('alert')
  await expect(alert).toContainText('<b>')
  await expect(alert).toContainText('field')
  await expect(alert.locator('b')).toHaveCount(0)
  expect(await saved(page)).toBe(raw)
  await press(button(page, 'Dismiss'), info)
  await press(button(page, 'Draw'), info)
  await settled(page)
  await tapAt(page, await spotOnPage(page, 'X', { draw: true }), info)
  const label = page.getByRole('textbox', { name: 'Label' })
  await label.fill('W')
  await label.press('Enter')
  await expect(button(page, 'Undo Relabel X')).toBeEnabled()
  await page.reload()
  await press(button(page, 'Draw'), info)
  await settled(page)
  await tapAt(page, await spotOnPage(page, 'X', { draw: true }), info)
  await expect(label).toHaveValue('W')
  await expect(alert).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('time-it:play:bad'))).toBe(raw)
  check()
})

test('a full browser keeps the last good save and reports the failed edit', async ({ page }, info) => {
  const check = collectErrors(page)
  await open(page)
  await press(button(page, 'Draw'), info)
  await settled(page)
  await tapAt(page, await spotOnPage(page, 'X', { draw: true }), info)
  const label = page.getByRole('textbox', { name: 'Label' })
  await label.fill('W')
  await label.press('Enter')
  await expect(button(page, 'Undo Relabel X')).toBeEnabled()
  const good = await saved(page)
  // Fill actual origin storage down to a single character. A longer label no longer fits.
  await page.evaluate(() => {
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
  await label.fill('WWW')
  await label.press('Enter')
  await expect(page.getByRole('alert')).toContainText('Could not save')
  expect(await saved(page)).toBe(good)
  await page.reload()
  await press(button(page, 'Draw'), info)
  await settled(page)
  await tapAt(page, await spotOnPage(page, 'X', { draw: true }), info)
  await expect(label).toHaveValue('W')
  check()
})
