import { expect, test, type Page } from '@playwright/test'
import { collectErrors, open, press, settled } from './support.ts'

/**
 * Sharing a play (spec §9, T18): from Watch and from the Playbook, through the system share sheet where there is one,
 * otherwise by copying the link; a play too large for a link is saved as a file. A shared link opens the same play in
 * a fresh browser. On the phone project touch is emulated by Chromium; nothing here runs on a physical phone.
 */

test.use({ reducedMotion: 'reduce' })

const DIVE = {
  version: 1, id: 'dive', name: 'Dive', players: [
    { id: 'QB', team: 'offense', label: 'QB', role: 'QB', start: { x: 0, y: -1 }, actions: [{ do: 'run', path: [{ x: 0, y: -4 }], backpedal: true }] },
    { id: 'RB', team: 'offense', label: 'RB', role: 'RB', start: { x: 0, y: -7 }, actions: [{ do: 'run', path: [{ x: 0, y: -4.5 }, { x: 0, y: 5 }] }], job: 'Take it and hit the hole.' },
    { id: 'LB', team: 'defense', label: 'LB', role: 'LB', start: { x: 0, y: 5 }, actions: [] },
  ],
  ball: { events: [{ type: 'snap', to: 'QB' }, { type: 'handoff', to: 'RB', at: 0.85 }] },
}

/** A valid play too large for a link: 30 players, each with a long run whose corners follow no pattern. */
function hugePlay() {
  let seed = 7
  const next = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  return {
    version: 1, id: 'huge', name: 'Huge', players: Array.from({ length: 30 }, (_, i) => ({
      id: `p${i}`, team: i < 15 ? 'offense' : 'defense', label: `${i < 15 ? 'O' : 'D'}${(i % 15) + 1}`,
      role: i < 15 ? 'WR' : 'CB', start: { x: -24 + (48 * i) / 29, y: i < 15 ? -1 : 4 },
      actions: [{
        do: 'run', path: Array.from({ length: 40 }, (_, k) => ({
          x: Math.round((-24 + next() * 48) * 100) / 100, y: Math.round((2 + k + next() * 3) * 100) / 100,
        })),
      }],
    })),
  }
}

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const load = (page: Page, play: unknown) => page.evaluate((p) => (window as unknown as { timeIt: { load: (p: unknown) => void } }).timeIt.load(p), play)

/**
 * A browser without a share sheet, whose clipboard keeps what is copied in `window.copied`, or, with `sheet`, one
 * whose share sheet keeps what it was given in `window.sheet`. With `clipboard: 'refuse'` copying is refused, so the
 * link is shown to copy by hand; with `'slow'` it is refused only after 1.5 s.
 */
async function browserWith(page: Page, { sheet = false, clipboard = 'copy' }: { sheet?: boolean; clipboard?: 'copy' | 'refuse' | 'slow' } = {}) {
  await page.addInitScript(([withSheet, how]) => {
    const w = window as unknown as { copied?: string; sheet?: ShareData }
    Object.defineProperty(Navigator.prototype, 'share', {
      configurable: true, value: withSheet ? async (data: ShareData) => { w.sheet = data } : undefined,
    })
    const writeText = async (text: string) => {
      if (how === 'slow') await new Promise((done) => setTimeout(done, 1500))
      if (how !== 'copy') throw new DOMException('Not allowed', 'NotAllowedError')
      w.copied = text
    }
    Object.defineProperty(Navigator.prototype, 'clipboard', { configurable: true, get: () => ({ writeText }) })
  }, [sheet, clipboard] as const)
}

const scene = (page: Page) => page.getByRole('img')
const handLink = (page: Page) => page.getByRole('textbox', { name: 'Link to the play' })
const current = (page: Page) => page.evaluate(() => (window as unknown as { timeIt: { play: () => { id: string; name: string } } }).timeIt.play())

test.describe('sharing', () => {
  let noErrors: () => void
  test.beforeEach(({ page }) => {
    noErrors = collectErrors(page)
  })
  test.afterEach(() => noErrors())

  test('from Watch, copies the link where there is no share sheet, and it opens the same play in a fresh browser', async ({ page, browser }, info) => {
    await browserWith(page)
    await open(page)
    await load(page, DIVE)
    await settled(page)
    await press(button(page, 'Share'), info)
    await expect(page.getByRole('status')).toHaveText('Link copied.')
    const link = await page.evaluate(() => (window as unknown as { copied: string }).copied)
    expect(link).toMatch(/#play=[A-Za-z0-9_-]+$/)

    // A fresh browser: no saved plays at all.
    const fresh = await browser.newContext({ viewport: page.viewportSize()!, hasTouch: info.project.name === 'phone', isMobile: info.project.name === 'phone', reducedMotion: 'reduce' })
    const other = await fresh.newPage()
    const otherErrors = collectErrors(other)
    expect(await other.evaluate(() => localStorage.length).catch(() => 0)).toBe(0)
    await other.goto(link)
    // It lands in Watch, on the page, showing the shared play.
    await expect(other.getByRole('img')).toHaveAccessibleName(/the play Dive\b/)
    await expect(other.getByRole('button', { name: 'Draw', exact: true })).toBeVisible()
    await expect.poll(() => other.evaluate(() => location.hash)).toBe('')
    const opened = await other.evaluate(() => (window as unknown as { timeIt: { play: () => unknown } }).timeIt.play())
    expect(opened).toEqual(DIVE)
    // Saved there as its own play; nothing else was there to overwrite.
    const saved = await other.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('time-it:play:')).map((k) => JSON.parse(localStorage.getItem(k)!).name))
    expect(saved).toEqual(['Dive'])
    otherErrors()
    await fresh.close()
  })

  test('a shared link is the app address and the play, never the rest of the address bar', async ({ page }, info) => {
    await browserWith(page)
    await open(page)
    // Saved here, so the Playbook lists it and the page below reopens it.
    await load(page, DIVE)
    await settled(page)
    await page.goto('/?private=sentinel-4417')
    await expect(scene(page)).toHaveAccessibleName(/the play Dive\./)
    await settled(page)
    const origin = await page.evaluate(() => location.origin)
    /** The app's origin and path, then the play: nothing from the query or the old fragment. */
    const clean = (link: string) => link.startsWith(origin + '/#play=') && /#play=[A-Za-z0-9_-]+$/.test(link)

    // From Watch.
    await press(button(page, 'Share'), info)
    await expect(page.getByRole('status')).toHaveText('Link copied.')
    const fromWatch = await page.evaluate(() => (window as unknown as { copied: string }).copied)
    expect(clean(fromWatch), fromWatch).toBe(true)
    expect(fromWatch).not.toContain('sentinel')

    // From the Playbook.
    await page.evaluate(() => ((window as unknown as { copied?: string }).copied = undefined))
    await press(button(page, 'Plays'), info)
    const book = page.getByRole('dialog', { name: 'Playbook' })
    await press(book.getByRole('button', { name: /^Dive/ }), info)
    await press(book.getByRole('button', { name: 'Share link', exact: true }), info)
    await expect(book.getByRole('status')).toHaveText('Link copied.')
    const fromBook = await page.evaluate(() => (window as unknown as { copied: string }).copied)
    expect(clean(fromBook), fromBook).toBe(true)
    expect(fromBook).not.toContain('sentinel')
  })

  test('a link shown to copy by hand goes as soon as another play is open, even one with the same id', async ({ page }, info) => {
    await browserWith(page, { clipboard: 'refuse' })
    await open(page)
    const dagger = await current(page)
    await press(button(page, 'Share'), info)
    await expect(handLink(page)).toBeVisible()
    const daggerLink = await handLink(page).inputValue()

    // Another play with the same id, opened in this tab: the link shown was Dagger's, so it goes.
    await load(page, { ...dagger, name: 'Dagger copy' })
    await expect(scene(page)).toHaveAccessibleName(/the play Dagger copy\./)
    await expect(handLink(page)).toHaveCount(0)
    await expect(page.locator('.share-said')).toHaveText('')

    // Its own link, then Dagger opened from his link, again the same id: the copy's link goes too.
    await press(button(page, 'Share'), info)
    await expect(handLink(page)).toBeVisible()
    expect(await handLink(page).inputValue()).not.toBe(daggerLink)
    await page.evaluate((link) => (location.hash = new URL(link).hash), daggerLink)
    await expect(scene(page)).toHaveAccessibleName(/the play Dagger\./)
    expect((await current(page)).id).toBe(dagger.id)
    await expect(handLink(page)).toHaveCount(0)
  })

  test('an answer that comes back late, for a play no longer open, is dropped', async ({ page }, info) => {
    await browserWith(page, { clipboard: 'slow' })
    await open(page)
    const dagger = await current(page)
    await press(button(page, 'Share'), info)
    // Before copying gives up, another play opens.
    await load(page, { ...dagger, name: 'Dagger copy' })
    await expect(scene(page)).toHaveAccessibleName(/the play Dagger copy\./)
    await page.waitForTimeout(2500)
    await expect(handLink(page)).toHaveCount(0)
    await expect(page.locator('.share-said')).toHaveText('')
  })

  test('uses the system share sheet where there is one', async ({ page }, info) => {
    await browserWith(page, { sheet: true })
    await open(page)
    await press(button(page, 'Share'), info)
    await expect.poll(() => page.evaluate(() => (window as unknown as { sheet?: ShareData }).sheet?.url ?? '')).toMatch(/#play=/)
    const sheet = await page.evaluate(() => (window as unknown as { sheet: ShareData }).sheet)
    expect(sheet.title).toBe('Dagger')
    // The share sheet says what happened itself: nothing is copied and nothing more is said.
    expect(await page.evaluate(() => (window as unknown as { copied?: string }).copied)).toBeUndefined()
    await expect(page.locator('.share-said')).toHaveText('')
  })

  test('a play too large for a link is saved as a file, with a plain message', async ({ page }, info) => {
    await browserWith(page, { sheet: true })
    await open(page)
    await load(page, hugePlay())
    await settled(page)
    const [download] = await Promise.all([page.waitForEvent('download'), press(button(page, 'Share'), info)])
    expect(download.suggestedFilename()).toBe('huge.json')
    await expect(page.getByRole('status')).toHaveText('This play is too large for a link, so share it as a file instead.')
    // The share sheet was never offered a link that would not work.
    expect(await page.evaluate(() => (window as unknown as { sheet?: ShareData }).sheet)).toBeUndefined()
  })

  test('from the Playbook, shares the open play the same way', async ({ page }, info) => {
    await browserWith(page)
    await open(page)
    // Opening a play saves it, so the Playbook lists it.
    await load(page, DIVE)
    await settled(page)
    await press(button(page, 'Plays'), info)
    const book = page.getByRole('dialog', { name: 'Playbook' })
    await expect(book).toBeVisible()
    await press(book.getByRole('button', { name: /^Dive/ }), info)
    await press(book.getByRole('button', { name: 'Share link', exact: true }), info)
    await expect(book.getByRole('status')).toHaveText('Link copied.')
    expect(await page.evaluate(() => (window as unknown as { copied: string }).copied)).toMatch(/#play=/)
  })
})
