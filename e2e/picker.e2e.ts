import { expect, test, type Locator, type Page } from '@playwright/test'
import { collectErrors, open, settled } from './support.ts'

/**
 * The player picker at every size a play can have. Every button is at least 44 × 44 px, the size of a fingertip,
 * and a row with more than fits scrolls, with a button cut by the edge to show there is more.
 * Touch is emulated by Chromium; nothing here runs on a physical phone.
 */

/** A play with `count` players standing still: half on offense, the rest on defense, each with a short label. */
function playOf(count: number) {
  const offense = Math.ceil(count / 2)
  return {
    version: 1, id: `players-${count}`, name: `${count} players`,
    players: Array.from({ length: count }, (_, i) => {
      const attack = i < offense
      const n = attack ? i : i - offense
      const across = attack ? offense : count - offense
      return {
        id: `p${i}`, team: attack ? 'offense' : 'defense', label: attack ? `O${n + 1}` : `D${n + 1}`,
        role: attack ? 'WR' : 'CB', actions: [],
        start: { x: -24 + (48 * (n + 0.5)) / across, y: attack ? -1 - (n % 2) * 3 : 4 + (n % 2) * 4 },
      }
    }),
  }
}

const row = (page: Page) => page.getByRole('group', { name: 'Players' })

/** Opens a play of `count` players and shows the first one's view, where the picker is on screen. */
async function watch(page: Page, count: number) {
  await open(page)
  await page.evaluate((play) => (window as unknown as { timeIt: { load: (p: unknown) => void } }).timeIt.load(play), playOf(count))
  await settled(page)
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Page' })).toBeVisible()
  // Measure the panel where it rests. While it slides in it sits a fraction of a pixel off, and a 44 px box measured
  // there can come out at 43.99994 px: a rounding of its edges on screen, not of its size.
  await expect(page.getByRole('region', { name: 'Job and timeline' })).toHaveCSS('transform', 'none')
}

/** How much of each button the row shows, from 0 to 1, read from the screen. */
async function shown(group: Locator) {
  const box = (await group.boundingBox())!
  const buttons = await group.getByRole('button').all()
  return Promise.all(buttons.map(async (b) => {
    const r = (await b.boundingBox())!
    const visible = Math.max(0, Math.min(r.x + r.width, box.x + box.width) - Math.max(r.x, box.x))
    return { left: r.x - box.x, right: r.x + r.width - (box.x + box.width), part: visible / r.width }
  }))
}

for (const count of [1, 11, 22, 30]) {
  test(`every player button is at least 44 × 44 px with ${count} player${count > 1 ? 's' : ''}`, async ({ page }) => {
    const noErrors = collectErrors(page)
    await watch(page, count)
    const buttons = await row(page).getByRole('button').all()
    expect(buttons).toHaveLength(count)
    for (const button of buttons) {
      const box = await button.boundingBox()
      expect(box, await button.getAttribute('aria-label') ?? '').not.toBeNull()
      expect(box!.width).toBeGreaterThanOrEqual(44)
      expect(box!.height).toBeGreaterThanOrEqual(44)
    }
    noErrors()
  })
}

test.describe('a row that scrolls shows there is more at each end', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) > 400, 'The phone width is the one that scrolls at these sizes.')
  for (const count of [22, 30]) {
    test(`with ${count} players`, async ({ page }) => {
      await watch(page, count)
      const group = row(page)
      // At the start, a button is cut by the right edge.
      expect(await group.evaluate((el) => el.scrollLeft)).toBe(0)
      expect((await shown(group)).some((b) => b.part > 0.2 && b.part < 0.8 && b.right > 0)).toBe(true)

      // Picking the last player scrolls to the end. Now a button is cut by the left edge.
      await group.getByRole('button', { pressed: true }).focus()
      await page.keyboard.press('End')
      await page.keyboard.press('Enter')
      await expect(group.getByRole('button').last()).toHaveAttribute('aria-pressed', 'true')
      await expect.poll(() => group.evaluate((el) => el.scrollWidth - el.clientWidth - el.scrollLeft)).toBeLessThan(1)
      expect((await shown(group)).some((b) => b.part > 0.2 && b.part < 0.8 && b.left < 0)).toBe(true)
    })
  }
})
