import { expect, test } from '@playwright/test'
import { deflateRawSync } from 'node:zlib'
import { collectErrors, open, press } from './support.ts'

const shared = {
  version: 1, id: 'shared', name: 'Shared play',
  players: [{ id: 'Q', label: 'QB', team: 'offense', role: 'QB', start: { x: 0, y: -4 }, actions: [] }],
}

test('a shared link opens in Watch, saves separately and reloads without the fragment', async ({ page, baseURL }, info) => {
  const check = collectErrors(page)
  const link = baseURL + '/?source=share#play=' + deflateRawSync(JSON.stringify(shared)).toString('base64url')
  await page.addInitScript(play => {
    if (localStorage.getItem('time-it:current')) return
    localStorage.setItem('time-it:play:original', JSON.stringify(play))
    localStorage.setItem('time-it:current', 'time-it:play:original')
  }, { ...shared, name: 'Original' })
  await page.goto(link)
  await expect(page).toHaveURL(baseURL + '/?source=share')
  await expect(page.getByRole('button', { name: 'Draw', exact: true })).toBeVisible()
  const key = await page.evaluate(() => localStorage.getItem('time-it:current')!)
  expect(key).not.toBe('time-it:play:original')
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('time-it:play:original')!).name)).toBe('Original')
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), key)).toEqual(shared)
  await page.reload()
  await press(page.getByRole('button', { name: 'Draw', exact: true }), info)
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled()
  expect(await page.evaluate(() => localStorage.getItem('time-it:current'))).toBe(key)
  check()
})

test('opening a valid link replaces a link error without hiding a storage warning', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('time-it:current', 'time-it:play:bad')
    localStorage.setItem('time-it:play:bad', '{')
  })
  await page.goto('/#play=!!')
  const alert = page.getByRole('alert')
  await expect(alert).toContainText('This play link is incomplete or damaged.')
  await page.evaluate(token => { location.hash = 'play=' + token }, deflateRawSync(JSON.stringify(shared)).toString('base64url'))
  await expect(alert).not.toContainText('This play link is incomplete or damaged.')
  await expect(alert).toContainText('kept on this device')
  expect(await page.evaluate(() => localStorage.getItem('time-it:play:bad'))).toBe('{')
  expect(await page.evaluate(() => location.hash)).toBe('')
})

test('bad links leave the current play intact and show plain text', async ({ page }, info) => {
  const check = collectErrors(page)
  await open(page)
  const original = await page.evaluate(play => {
    (window as unknown as { timeIt: { load: (p: unknown) => void } }).timeIt.load(play)
    return JSON.stringify(localStorage)
  }, shared)
  const invalid = structuredClone(shared)
  invalid.players[0].label = '<b>'
  invalid.players[0].start.x = 100
  const compressed = (raw: string) => deflateRawSync(raw).toString('base64url')
  for (const [token, message] of [['!!', 'damaged'], [compressed(' '.repeat(262145)), '256 KB'],
    [compressed(JSON.stringify(invalid)), '<b>'], ['x'.repeat(8000), 'too long']]) {
    await page.evaluate(value => { location.hash = 'play=' + value }, token)
    await expect(page.getByRole('alert')).toContainText(message)
    await expect(page.getByRole('alert').locator('b')).toHaveCount(0)
    await press(page.getByRole('button', { name: 'Dismiss' }), info)
    expect(await page.evaluate(() => JSON.stringify(localStorage))).toBe(original)
  }
  check()
})
