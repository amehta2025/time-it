import { expect, test, type Page } from '@playwright/test'
import { collectErrors, open, pointOnPage, press, settled, spotOnPage, storedPlay, tapAt, trace } from './support.ts'

/**
 * The chosen player's panel in Draw mode (spec §10): his job and why, his steps one line each, and each step's options.
 * Every field edit is one step to undo. On the phone project touch is emulated by Chromium; nothing here runs on a
 * physical phone.
 */

// With reduced motion a change of view lands exactly, so screen points convert to yards without a camera settling.
test.use({ reducedMotion: 'reduce' })

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const note = (page: Page) => page.locator('.draw-note')
const field = (page: Page, name: string | RegExp) => page.getByRole('textbox', { name })
const step = (page: Page, text: string) => page.getByRole('list', { name: 'Steps' }).getByRole('button', { name: text })

/** Draw mode with `who` chosen. */
async function choose(page: Page, who: 'X' | 'LT', info: Parameters<typeof tapAt>[2]) {
  await open(page)
  await button(page, 'Draw').click()
  await settled(page)
  await tapAt(page, await spotOnPage(page, who, { draw: true }), info)
  await expect(field(page, 'Label')).toHaveValue(who)
}

/** Writes `text` into a field and finishes with Enter, as a person would. */
async function write(page: Page, name: string | RegExp, text: string) {
  await field(page, name).fill(text)
  await field(page, name).press('Enter')
}

test.describe('the player panel', () => {
  let noErrors: () => void
  test.beforeEach(({ page }) => {
    noErrors = collectErrors(page)
    // Each edit simulates the play again, which software WebGL then draws slowly on the desktop canvas.
    test.slow()
  })
  test.afterEach(() => noErrors())

  test('writes his job and why, each one step to undo', async ({ page }, info) => {
    await choose(page, 'X', info)
    const before = (await storedPlay(page)).players.find((p) => p.id === 'X') as unknown as { job: string; why: string }
    await expect(field(page, 'Job')).toHaveValue(before.job)

    await write(page, 'Job', 'Run deep, then sit down in the gap.')
    await expect(button(page, "Undo Write X's job")).toBeEnabled()
    await write(page, 'Why', 'The safety has to choose.')
    await expect(button(page, 'Undo Write why for X')).toBeEnabled()
    const after = (await storedPlay(page)).players.find((p) => p.id === 'X') as unknown as { job: string; why: string }
    expect(after).toMatchObject({ job: 'Run deep, then sit down in the gap.', why: 'The safety has to choose.' })

    // One undo each, in order.
    await press(button(page, 'Undo Write why for X'), info)
    await expect(field(page, 'Why')).toHaveValue(before.why)
    await press(button(page, "Undo Write X's job"), info)
    await expect(field(page, 'Job')).toHaveValue(before.job)
    expect((await storedPlay(page)).players.find((p) => p.id === 'X')).toMatchObject({ job: before.job, why: before.why })
  })

  test('shows his steps one line each, and a step opens its options', async ({ page }, info) => {
    await choose(page, 'LT', info)
    await expect(page.getByRole('list', { name: 'Steps' }).getByRole('listitem')).toHaveCount(2)
    await press(step(page, 'Block DE to the end'), info)
    await expect(page.locator('.player-step-title')).toHaveText('Block DE to the end')
    await expect(field(page, /^Starts at/)).toBeVisible()
    await expect(field(page, /^How long/)).toBeVisible()
    await expect(page.getByRole('group', { name: 'Who he blocks' })).toBeVisible()
    // Dagger has two DEs, both labelled DE: who he blocks is said in full under the row, so they are told apart.
    await expect(page.locator('.player-target')).toHaveText('Left defensive end')
    // Chosen in ink, underlined: the accent belongs to the selected player alone.
    const row = page.getByRole('group', { name: 'Who he blocks' })
    const [chosen, other] = await Promise.all([
      row.getByRole('button', { pressed: true }).evaluate((e) => getComputedStyle(e).color),
      row.getByRole('button', { pressed: false }).first().evaluate((e) => getComputedStyle(e).color),
    ])
    expect(chosen).toBe(other)
    // A block has no rare options, so no More; and while a step is open, only the step's Remove shows.
    await expect(button(page, 'More')).toHaveCount(0)
    await expect(button(page, 'Remove')).toHaveCount(0)
    await expect(button(page, 'Remove step')).toBeVisible()
    await press(button(page, 'All steps'), info)
    // A run's rare options wait behind More.
    await press(step(page, 'Run straight, backpedalling'), info)
    await expect(page.locator('.player-more')).toHaveCount(0)
    await press(button(page, 'More'), info)
    await expect(page.locator('.player-more')).toHaveCount(1)
    await press(button(page, 'All steps'), info)
    await expect(page.getByRole('list', { name: 'Steps' })).toBeVisible()
    await expect(button(page, 'Remove')).toBeVisible()
  })

  test('a wait needs a number: an empty duration is refused, and nothing changes', async ({ page }, info) => {
    await open(page)
    const play = {
      version: 1, id: 'wait', name: 'Wait', players: [
        { id: 'W', team: 'offense', label: 'W', role: 'WR', start: { x: -10, y: -1 }, actions: [{ do: 'wait', for: 0.5 }, { do: 'run', path: [{ x: -10, y: 10 }] }] },
      ],
    }
    await page.evaluate((p) => (window as unknown as { timeIt: { load: (p: unknown) => void } }).timeIt.load(p), play)
    await button(page, 'Draw').click()
    await settled(page)
    await tapAt(page, await pointOnPage(page, -10, -1, { draw: true }), info)
    await press(step(page, 'Wait 0.5 s'), info)
    await write(page, /^How long/, '')
    await expect(page.locator('.player-problem')).toHaveText('Write a number.')
    await expect(page.locator('.player-step-title')).toHaveText('Wait 0.5 s')
    await expect(button(page, 'Undo')).toBeDisabled()
  })

  test('job and why wrap onto more lines, and Enter finishes instead of starting a new line', async ({ page }, info) => {
    await choose(page, 'X', info)
    const texts = {
      Job: 'Run hard off the line, sell the go to the safety, then break inside at fifteen yards.',
      Why: 'The safety has to choose between you and the post, and either way the window opens.',
    }
    // Each is a field that wraps: as tall as its text, and Enter finishes it as one step, with no new line.
    for (const name of ['Job', 'Why'] as const) {
      const box = field(page, name)
      expect(await box.evaluate((e) => e.tagName)).toBe('TEXTAREA')
      const before = (await box.boundingBox())!.height
      await box.fill(texts[name])
      expect((await box.boundingBox())!.height, `${name} grows with its text`).toBeGreaterThan(before)
      await box.press('Enter')
      await expect(button(page, name === 'Job' ? "Undo Write X's job" : 'Undo Write why for X')).toBeEnabled()
      await expect(box).toHaveValue(texts[name])
    }
    expect((await storedPlay(page)).players.find((p) => p.id === 'X')).toMatchObject({ job: texts.Job, why: texts.Why })
  })

  test('shows a time exactly as written', async ({ page }, info) => {
    await choose(page, 'LT', info)
    await press(step(page, 'Block DE to the end'), info)
    await write(page, /^How long/, '1.25')
    await expect(page.locator('.player-step-title')).toHaveText('Block DE for 1.25 s')
    await expect(field(page, /^How long/)).toHaveValue('1.25')
    // More than two decimals could not be shown as written: refused, and nothing changes.
    await write(page, /^How long/, '1.255')
    await expect(page.locator('.player-problem')).toHaveText('Use at most two decimals.')
    await expect(page.locator('.player-step-title')).toHaveText('Block DE for 1.25 s')
    await expect(button(page, "Undo Set how long for LT's step 2")).toBeEnabled()
    // Who he blocks, named the way it reads.
    await press(page.getByRole('group', { name: 'Who he blocks' }).getByRole('button', { name: 'Whoever comes' }), info)
    await expect(button(page, 'Undo Set who LT blocks in step 2')).toBeEnabled()
  })

  test('a duration on an open-ended block brings back the pen, and draws his next run', async ({ page }, info) => {
    await choose(page, 'LT', info)
    // He blocks to the end of the play, so no run can follow: no pen, and the panel does not offer one.
    await expect(note(page)).toHaveText('Left tackle. Drag him to move him.')
    await press(step(page, 'Block DE to the end'), info)
    await write(page, /^How long/, '2')
    await expect(page.locator('.player-step-title')).toHaveText('Block DE for 2 s')
    await expect(button(page, "Undo Set how long for LT's step 2")).toBeEnabled()
    await expect(note(page)).toHaveText('Left tackle. Drag him to move him, or draw from the pen.')

    // The pen sits past where the block leaves him, the way his drop went: draw a run from it.
    const origin = await page.evaluate(() => (window as unknown as { timeIt: { origin: (id: string) => { x: number; y: number } } }).timeIt.origin('LT'))
    const [a, b] = [await pointOnPage(page, 0, 0, { draw: true }), await pointOnPage(page, 1, 0, { draw: true })]
    const gap = Math.max(2.5, 44 / Math.hypot(b.x - a.x, b.y - a.y))
    const [dx, dy] = [-5 - -4.4, -2.8 - -1.6]
    const len = Math.hypot(dx, dy)
    const pen = { x: origin.x + (dx / len) * gap, y: origin.y + (dy / len) * gap }
    await settled(page)
    // The finger rests before it lifts, so the tap on Undo that follows is not taken for stopping a fling.
    await trace(page, await Promise.all(Array.from({ length: 21 }, (_, i) => pointOnPage(page, pen.x - i * 0.3, pen.y, { draw: true }))), info, { hold: 150 })
    await expect(button(page, "Undo Draw LT's run")).toBeEnabled()
    const lt = (await storedPlay(page)).players.find((p) => p.id === 'LT')!
    expect(lt.actions!.map((a) => a.do)).toEqual(['run', 'block', 'run'])

    // Undo the run and the duration: the block is open-ended again, and the pen is gone.
    await press(button(page, "Undo Draw LT's run"), info)
    await press(button(page, "Undo Set how long for LT's step 2"), info)
    await expect(note(page)).toHaveText('Left tackle. Drag him to move him.')
  })

  test('shows a warning on the step it belongs to, in ink, and undo takes it away', async ({ page }, info) => {
    await choose(page, 'LT', info)
    await press(step(page, 'Block DE to the end'), info)
    // Asking the block to start at 0.1 s, before his drop back ends, makes him start late.
    await write(page, /^Starts at/, '0.1')
    await expect(page.locator('.player-problem')).toHaveCount(1)
    await press(button(page, 'All steps'), info)
    const flagged = page.locator('.player-flagged')
    await expect(flagged).toHaveCount(1)
    await expect(flagged).toHaveText('At 0.1 s, block DE to the end')
    // Underlined in ink: the same colour as every other line, never a new one.
    const [mark, plain] = await Promise.all([
      flagged.evaluate((e) => getComputedStyle(e).color),
      step(page, 'Run straight, backpedalling').evaluate((e) => getComputedStyle(e).color),
    ])
    expect(mark).toBe(plain)
    await press(button(page, "Undo Set the start for LT's step 2"), info)
    await expect(page.locator('.player-flagged')).toHaveCount(0)
  })

  test('a pasted job longer than one sentence is refused with a message, and nothing is cut', async ({ page }, info) => {
    await choose(page, 'X', info)
    const before = (await storedPlay(page)).players.find((p) => p.id === 'X') as unknown as { job: string }
    const long = 'Run hard off the line, sell the go, then break flat inside at fifteen yards and settle in the window.'.padEnd(120, '.')
    expect(long).toHaveLength(120)
    await field(page, 'Job').fill(long)
    // A quiet count, in ink, near and past the limit.
    await expect(page.locator('.kit-count')).toHaveText('120 of 90')
    await field(page, 'Job').press('Enter')
    await expect(note(page)).toContainText('X: Use 1 to 90 characters for job.')
    // Nothing was cut and nothing changed: the whole text is still in the field, and the play keeps the old job.
    await expect(field(page, 'Job')).toHaveValue(long)
    await expect(button(page, 'Undo')).toBeDisabled()
    expect((await storedPlay(page)).players.find((p) => p.id === 'X')).toMatchObject({ job: before.job })
  })

  test('refuses a time that is not a number, and changes nothing', async ({ page }, info) => {
    await choose(page, 'LT', info)
    await press(step(page, 'Block DE to the end'), info)
    await write(page, /^How long/, 'soon')
    await expect(page.locator('.player-problem')).toHaveText(/Write a number/)
    await expect(button(page, 'Undo')).toBeDisabled()
  })
})
