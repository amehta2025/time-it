import { expect, test } from '@playwright/test'
import { drag, press } from './support.ts'

test.use({ acceptDownloads: true })

test('capture restores raw ink without reading, changing or indexing saved plays', async ({ page }, info) => {
  const saved = {
    'time-it:current': 'time-it:play:broken',
    'time-it:play:broken': '{broken',
    'time-it:damaged': '["time-it:play:older"]',
    'time-it:play:other': JSON.stringify({
      version: 1, id: 'keep', name: 'Keep these bytes',
      players: [{ id: 'QB', label: 'QB', team: 'offense', role: 'QB', start: { x: 0, y: -5 }, actions: null }],
    }, null, 2),
  }
  await page.addInitScript(records => {
    if (!sessionStorage.getItem('seeded')) {
      for (const [key, value] of Object.entries(records)) localStorage.setItem(key, value)
      sessionStorage.setItem('seeded', '1')
    }
    const read = Storage.prototype.getItem
    const write = Storage.prototype.setItem
    const remove = Storage.prototype.removeItem
    const clear = Storage.prototype.clear
    Storage.prototype.removeItem = function (key) {
      observe(key)
      remove.call(this, key)
    }
    Storage.prototype.clear = function () {
      clear.call(this)
      write.call(sessionStorage, 'unexpected', 'clear')
    }
    function observe(key: string) {
      if (key.startsWith('time-it:') && key !== 'time-it:capture:v1') write.call(sessionStorage, 'unexpected', key)
    }
    Storage.prototype.getItem = function (key) {
      observe(key)
      return read.call(this, key)
    }
    Storage.prototype.setItem = function (key, value) {
      observe(key)
      write.call(this, key, value)
    }
  }, saved)
  await page.goto('/#capture')
  const dot = page.locator('circle[stroke-dasharray]')
  await expect(dot).toBeVisible()
  async function draw() {
    const box = (await dot.boundingBox())!
    const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    await drag(page, start, { x: start.x - 28, y: start.y - 70 }, info)
  }
  await draw()
  const keep = page.getByRole('button', { name: 'Keep' })
  await expect(keep).toBeEnabled()
  const draft = () => page.evaluate(() => localStorage.getItem('time-it:capture:v1'))
  const raw = await draft()
  await page.reload()
  await expect(keep).toBeEnabled()
  expect(await draft()).toBe(raw)
  await press(keep, info)
  await expect(page.getByText('1 kept')).toBeVisible()
  // Advance over unused prompts without making 106 more gestures in software.
  await page.evaluate(() => {
    const key = 'time-it:capture:v1'
    const state = JSON.parse(localStorage.getItem(key)!)
    while (state.kept.length < 107) state.kept.push(null)
    localStorage.setItem(key, JSON.stringify(state))
  })
  await page.reload()
  await expect(dot).toBeVisible()
  await draw()
  await expect(keep).toBeEnabled()
  await page.reload()
  await press(keep, info)
  const downloading = page.waitForEvent('download')
  await press(page.getByRole('button', { name: 'Export file' }), info)
  const stream = await (await downloading).createReadStream()
  let data = ''
  for await (const chunk of stream) data += chunk
  const exported = JSON.parse(data)
  expect(exported).toHaveLength(2)
  expect(exported[0]).toEqual(JSON.parse(raw!).draft)
  const viewport = page.viewportSize()!
  for (const item of exported) {
    expect(item.author).toBe('owner-phone')
    expect(item.device.secure).toBe(true)
    expect(item.device.coalesced).toBe(true)
    expect(item.device.pixelsPerYard).toBeCloseTo(Math.min(viewport.width / 50, (viewport.height - 440) / 51))
    expect(item.device.userAgent).toBeTruthy()
    expect(item.device.width).toBeGreaterThan(0)
    expect(item.device.height).toBeGreaterThan(0)
    expect(item.origin).toMatchObject({ x: expect.any(Number), y: expect.any(Number) })
    expect(item.stroke.points[0][2]).toBe(0)
    expect(item.stroke.points.at(-1)[2]).toBeGreaterThan(0)
  }
  const result = await page.evaluate(() => {
    const records = Object.entries(localStorage).filter(([key]) => key.startsWith('time-it:') && key !== 'time-it:capture:v1')
    return { unexpected: sessionStorage.getItem('unexpected'), records: Object.fromEntries(records) }
  })
  expect(result.unexpected).toBeNull()
  expect(result.records).toEqual(saved)
})

for (const secure of [true, false]) {
  test('requires an explicit choice without full sampling, secure=' + secure, async ({ page }, info) => {
    await page.addInitScript(isSecure => {
      if (!isSecure) Object.defineProperty(window, 'isSecureContext', { value: false })
      else Object.defineProperty(PointerEvent.prototype, 'getCoalescedEvents', { value: undefined })
    }, secure)
    await page.setViewportSize({ width: 390, height: 620 })
    await page.goto('/#capture')
    await expect(page.getByRole('alert')).toHaveText("This page can't record every touch sample. Open the https:// address instead.")
    const pen = page.locator('circle[stroke-dasharray]')
    await expect(pen).toBeVisible()
    const box = (await pen.boundingBox())!
    const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    const to = { x: from.x - 20, y: from.y - 40 }
    const stored = () => page.evaluate(() => localStorage.getItem('time-it:capture:v1'))
    await drag(page, from, to, info)
    expect(await stored()).toBeNull()
    await page.reload()
    await expect(page.getByRole('alert')).toBeVisible()
    await press(page.getByRole('button', { name: 'Draw anyway' }), info)
    await expect(page.getByRole('alert')).toHaveCount(0)
    await drag(page, from, to, info)
    await expect(page.getByRole('button', { name: 'Keep' })).toBeEnabled()
    const device = JSON.parse((await stored())!).draft.device
    expect(device).toMatchObject({ secure, coalesced: false })
    expect(device.pixelsPerYard).toBeCloseTo((620 - 440) / 51)
  })
}
