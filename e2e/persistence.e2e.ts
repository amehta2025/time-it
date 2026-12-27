import { expect, test, type Page } from '@playwright/test'
import { collectErrors, drag, open, press, settled, spotOnPage, tapAt } from './support.ts'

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
  await expect(alert.locator('strong')).toHaveText('Your last play could not be opened, so it was kept on this device.')
  const dismiss = button(page, 'Dismiss')
  const box = await dismiss.boundingBox()
  expect(box?.height).toBeGreaterThanOrEqual(44)
  expect(box?.width).toBeGreaterThanOrEqual(44)
  expect(await alert.evaluate(node => parseFloat(getComputedStyle(node).fontSize))).toBeGreaterThanOrEqual(16)
  await expect(alert).toContainText('<b>')
  await expect(alert).toContainText('field')
  await expect(alert.locator('b')).toHaveCount(0)
  expect(await saved(page)).toBe(raw)
  await press(button(page, 'Draw'), info)
  await expect(alert).toBeVisible()
  await press(button(page, 'Watch'), info)
  await expect(alert).toBeVisible()
  await press(dismiss, info)
  expect(await saved(page)).toBe(raw)
  await press(button(page, 'Draw'), info)
  await settled(page)
  await tapAt(page, await spotOnPage(page, 'X', { draw: true }), info)
  const label = page.getByRole('textbox', { name: 'Label' })
  await label.fill('W')
  await label.press('Enter')
  await expect(button(page, 'Undo Relabel X')).toBeEnabled()
  expect(await page.evaluate(() => localStorage.getItem('time-it:play:bad'))).toBe(raw)
  expect(await page.evaluate(() => localStorage.getItem('time-it:current'))).not.toBe('time-it:play:bad')
  await page.reload()
  await press(button(page, 'Draw'), info)
  await settled(page)
  await tapAt(page, await spotOnPage(page, 'X', { draw: true }), info)
  await expect(label).toHaveValue('W')
  await expect(alert).toHaveCount(0)
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('time-it:damaged')!))).toEqual(['time-it:play:bad'])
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
  await press(button(page, 'Watch'), info)
  await expect(button(page, 'Draw')).toBeVisible()
  expect(await saved(page)).toBe(good)
  await page.reload()
  await press(button(page, 'Draw'), info)
  await settled(page)
  await tapAt(page, await spotOnPage(page, 'X', { draw: true }), info)
  await expect(label).toHaveValue('W')
  check()
})

test('two tabs keep both edited saves without notices for pointer switches', async ({ page, context }, info) => {
  const other = await context.newPage()
  for (const tab of [page, other]) {
    await open(tab)
    await press(button(tab, 'Draw'), info)
    await settled(tab)
    await tapAt(tab, await spotOnPage(tab, 'X', { draw: true }), info)
  }
  async function edit(tab: Page, value: string, peer: Page) {
    await tab.bringToFront()
    const label = tab.getByRole('textbox', { name: 'Label' })
    await label.fill(value)
    await label.press('Enter')
    await peer.bringToFront()
    await settled(peer)
    await expect(peer.getByRole('alert')).toHaveCount(0)
    return tab.evaluate(() => localStorage.getItem('time-it:current'))
  }
  const a = await edit(page, 'A1', other)
  const b = await edit(other, 'B1', page)
  expect(a).not.toBe(b)
  expect(await edit(page, 'A2', other)).toBe(a)
  const first = await saved(page)
  expect(await edit(other, 'B2', page)).toBe(b)
  const second = await saved(other)
  await page.evaluate(key => localStorage.setItem('time-it:current', key!), a)
  await settled(other)
  await expect(other.getByRole('alert')).toHaveCount(0)
  const records = await page.evaluate(() => Object.keys(localStorage)
    .filter(key => key.startsWith('time-it:play:')).map(key => localStorage.getItem(key)))
  expect(records).toHaveLength(2)
  expect(records).toEqual(expect.arrayContaining([first, second]))
  expect(records).toEqual(expect.arrayContaining([expect.stringContaining('"A2"'), expect.stringContaining('"B2"')]))
})

test('blocked storage gives a direct notice even on a first visit', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'localStorage', {
    get() { throw new DOMException('Denied', 'SecurityError') },
  }))
  await open(page)
  await expect(page.getByRole('alert')).toContainText("Plays can't be saved on this device right now.")
  await expect(page.getByRole('alert')).not.toContainText('last play')
})
