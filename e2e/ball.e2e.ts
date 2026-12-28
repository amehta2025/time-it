import { expect, test, type Page } from '@playwright/test'
import { collectErrors, open, pointOnPage, press, settled, spotOnPage, storedPlay, tapAt, trace } from './support.ts'

/**
 * Setting the ball in Draw mode (spec §4 "Ball", §10): who gets the snap, handoffs and throws, their times, an event
 * with a problem and the engine's offer of a better time. On the phone project touch is emulated by Chromium; nothing
 * here runs on a physical phone.
 */

test.use({ reducedMotion: 'reduce' })

/** A dive: the quarterback drops, the back runs past him. The handoff at 0.2 s is too early: they have not met. */
const DIVE = {
  version: 1, id: 'dive', name: 'Dive', players: [
    { id: 'QB', team: 'offense', label: 'QB', role: 'QB', start: { x: 0, y: -1 }, actions: [{ do: 'run', path: [{ x: 0, y: -4 }], backpedal: true }] },
    { id: 'RB', team: 'offense', label: 'RB', role: 'RB', start: { x: 0, y: -7 }, actions: [{ do: 'run', path: [{ x: 0, y: -4.5 }, { x: 0, y: 5 }] }] },
    { id: 'Z', team: 'offense', label: 'Z', role: 'WR', start: { x: 15, y: -1 }, actions: [{ do: 'run', path: [{ x: 15, y: 12 }] }] },
    { id: 'LB', team: 'defense', label: 'LB', role: 'LB', start: { x: 0, y: 5 }, actions: [] },
  ],
  ball: { events: [{ type: 'snap', to: 'QB' }, { type: 'handoff', to: 'RB', at: 0.2 }] },
}

type Ball = { ball?: { events: { type: string; to: string; at?: number }[] } }

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const events = async (page: Page) => ((await storedPlay(page)) as unknown as Ball).ball?.events
const lines = (page: Page) => page.getByRole('list', { name: 'Ball events' }).locator('.player-step-line')
const marks = (page: Page) => page.getByRole('group', { name: 'The ball in time' }).getByRole('slider')

/** Draw mode on `play` (Dagger with `null`), with the ball's panel open. */
async function ballOf(page: Page, play: unknown, info: Parameters<typeof tapAt>[2]) {
  await open(page)
  if (play) await page.evaluate((p) => (window as unknown as { timeIt: { load: (p: unknown) => void } }).timeIt.load(p), play)
  await button(page, 'Draw').click()
  await settled(page)
  await press(button(page, 'Ball'), info)
  await expect(page.getByRole('group', { name: 'The ball', exact: true })).toBeVisible()
}

test.describe('the ball', () => {
  let noErrors: () => void
  test.beforeEach(({ page }) => {
    noErrors = collectErrors(page)
    // Each edit simulates the play again, which software WebGL then draws slowly on the desktop canvas.
    test.slow()
  })
  test.afterEach(() => noErrors())

  test('gives the snap to the player tapped on the page, as one step', async ({ page }, info) => {
    await ballOf(page, { ...DIVE, ball: undefined }, info)
    await tapAt(page, await pointOnPage(page, 0, -1, { draw: true }), info)
    await expect(lines(page)).toHaveText(['Snap to QB'])
    expect(await events(page)).toEqual([{ type: 'snap', to: 'QB' }])
    await press(button(page, 'Undo Snap to QB'), info)
    expect(await events(page)).toBeUndefined()
  })

  test('adds a handoff once you say who gets it, and moves it by dragging its mark', async ({ page }, info) => {
    await ballOf(page, { ...DIVE, ball: { events: [{ type: 'snap', to: 'QB' }] } }, info)
    await press(button(page, 'Add a handoff'), info)
    // Nothing is stored while it waits for who gets the ball.
    await expect(button(page, 'Undo')).toBeDisabled()
    await tapAt(page, await pointOnPage(page, 0, -7, { draw: true }), info)
    await expect(button(page, "Undo Add QB's handoff to RB")).toBeEnabled()
    expect(await events(page)).toEqual([{ type: 'snap', to: 'QB' }, { type: 'handoff', to: 'RB', at: 1 }])

    // Drag the handoff's mark to the left, earlier in the play: one step, committed when the finger lifts.
    const mark = marks(page).nth(1)
    const box = (await mark.boundingBox())!
    const from = { x: box.x + box.width / 2, y: box.y + box.height - 12 }
    await trace(page, Array.from({ length: 10 }, (_, i) => ({ x: from.x - i * 4, y: from.y })), info, { hold: 150 })
    await expect(button(page, /^Undo Move QB's handoff to [\d.]+ s$/)).toBeEnabled()
    const moved = (await events(page))![1].at!
    expect(moved).toBeLessThan(1)
    expect(moved).toBeGreaterThan(0)
    await press(button(page, /^Undo Move QB's handoff/), info)
    expect((await events(page))![1].at).toBe(1)
  })

  test('adds a throw to a player chosen in the panel, and sets when it happens', async ({ page }, info) => {
    await ballOf(page, { ...DIVE, ball: { events: [{ type: 'snap', to: 'QB' }] } }, info)
    await press(button(page, 'Add a throw'), info)
    await press(page.getByRole('group', { name: 'Who he throws to' }).getByRole('button', { name: 'Receiver Z' }), info)
    await expect(button(page, "Undo Add QB's throw to Z")).toBeEnabled()
    // The receiver is chosen in ink, underlined: the accent belongs to the selected player alone.
    const row = page.getByRole('group', { name: 'Who he throws to' })
    await expect(row.getByRole('button', { pressed: true })).toHaveAccessibleName('Receiver Z')
    const [chosen, other] = await Promise.all([
      row.getByRole('button', { pressed: true }).evaluate((e) => getComputedStyle(e).color),
      row.getByRole('button', { pressed: false }).first().evaluate((e) => getComputedStyle(e).color),
    ])
    expect(chosen).toBe(other)
    const when = page.getByRole('textbox', { name: 'When, in seconds after the snap' })
    await expect(when).toHaveValue('1')
    await when.fill('1.75')
    await when.press('Enter')
    await expect(page.locator('.player-step-title')).toHaveText('At 1.75 s, QB throws to Z')
    await expect(button(page, 'Undo Set when QB throws')).toBeEnabled()
    expect((await events(page))![1]).toEqual({ type: 'throw', to: 'Z', at: 1.75 })
  })

  test('marks an event with a problem, in ink, and never drops it', async ({ page }, info) => {
    await ballOf(page, DIVE, info)
    await expect(lines(page)).toHaveText(['Snap to QB', 'At 0.2 s, QB hands off to RB'])
    const flagged = page.locator('.player-flagged')
    await expect(flagged).toHaveText('At 0.2 s, QB hands off to RB')
    await expect(page.locator('.player-problem')).toContainText(['QB hands off to RB at 0.2 s, but they are'])
    // On the line in time too: the handoff's mark is underlined by hand, and in the same ink as the others.
    await expect(marks(page).nth(1)).toHaveClass(/kit-flagged/)
    const [bad, good] = await Promise.all([
      marks(page).nth(1).evaluate((e) => getComputedStyle(e).color),
      marks(page).nth(0).evaluate((e) => getComputedStyle(e).color),
    ])
    expect(bad).toBe(good)
    expect((await events(page))!).toHaveLength(2)

    // Watch mode's timeline shows it too, marked, instead of leaving it out.
    await press(button(page, 'Watch'), info)
    await settled(page)
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    await expect(page.locator('.kit-mark.kit-flagged')).toHaveText('Handoff')
  })

  test('adds a handoff before a later throw, at the time chosen while adding', async ({ page }, info) => {
    // Dagger: the snap to QB, then his throw to X.
    await ballOf(page, null, info)
    await press(button(page, 'Add a handoff'), info)
    const when = page.getByRole('textbox', { name: 'When, in seconds after the snap' })
    await when.fill('0.8')
    await when.press('Enter')
    await expect(when).toHaveValue('0.8')
    await press(page.getByRole('group', { name: 'Who gets the handoff' }).getByRole('button', { name: 'Running back' }), info)
    await expect(button(page, "Undo Add QB's handoff to RB")).toBeEnabled()
    const stored = (await events(page))!
    expect(stored.map((e) => [e.type, e.to, e.at])).toEqual([['snap', 'QB', undefined], ['handoff', 'RB', 0.8], ['throw', 'X', stored[2].at]])
  })

  for (const [type, who] of [['handoff', 'RB'], ['throw', 'Z']] as const) {
    test(`a ${type} uses the time written when its receiver is tapped on the page, without Enter`, async ({ page }, info) => {
      await ballOf(page, null, info)
      await press(button(page, type === 'handoff' ? 'Add a handoff' : 'Add a throw'), info)
      // Written, then straight to the receiver on the page: the field is never finished with Enter.
      await page.getByRole('textbox', { name: 'When, in seconds after the snap' }).fill('0.8')
      await tapAt(page, await spotOnPage(page, who, { draw: true }), info)
      await expect(button(page, `Undo Add QB's ${type} to ${who}`)).toBeEnabled()
      // At 0.8 s it lands before Dagger's throw at 2.29 s.
      const stored = (await events(page))!
      expect(stored.map((e) => [e.type, e.to])).toEqual([['snap', 'QB'], [type, who], ['throw', 'X']])
      expect(stored[1].at).toBe(0.8)
    })

    for (const bad of ['-2', '21']) {
      test(`a ${type} written at ${bad} s is refused when its receiver is tapped, and nothing changes`, async ({ page }, info) => {
        await ballOf(page, null, info)
        const before = await events(page)
        await press(button(page, type === 'handoff' ? 'Add a handoff' : 'Add a throw'), info)
        await page.getByRole('textbox', { name: 'When, in seconds after the snap' }).fill(bad)
        await tapAt(page, await spotOnPage(page, who, { draw: true }), info)
        await expect(page.locator('.player-problem')).toHaveText('Use more than 0 and at most 20 seconds.')
        // Still choosing who gets it; no step to undo; the play as it was.
        await expect(page.getByRole('group', { name: type === 'handoff' ? 'Add a handoff' : 'Add a throw', exact: true })).toBeVisible()
        await expect(button(page, 'Undo')).toBeDisabled()
        expect(await events(page)).toEqual(before)
        // Cancelling takes the refusal with it; a new add starts clean.
        await press(button(page, 'Cancel'), info)
        await press(button(page, 'Add a handoff'), info)
        await expect(page.locator('.player-problem')).toHaveCount(0)
      })
    }
  }

  test('a time written and then put back with Escape is not used: the receiver gets the time shown', async ({ page }, info) => {
    await ballOf(page, null, info)
    await press(button(page, 'Add a handoff'), info)
    const when = page.getByRole('textbox', { name: 'When, in seconds after the snap' })
    const shown = await when.inputValue()
    expect(shown).toBe('4.2')
    await when.fill('0.8')
    await when.press('Escape')
    await expect(when).toHaveValue('4.2')
    await tapAt(page, await spotOnPage(page, 'RB', { draw: true }), info)
    await expect(button(page, "Undo Add X's handoff to RB")).toBeEnabled()
    // After the throw, at the time shown, not before it at the 0.8 s that was put back.
    const stored = (await events(page))!
    expect(stored.map((e) => [e.type, e.to])).toEqual([['snap', 'QB'], ['throw', 'X'], ['handoff', 'RB']])
    expect(stored[2].at).toBe(4.2)
  })

  test('the open mark always shows its word, even where it would give way to another', async ({ page }, info) => {
    await ballOf(page, null, info)
    // A handoff at 2.2 s, right before the throw at 2.29 s: their words cannot both fit.
    await press(button(page, 'Add a handoff'), info)
    const when = page.getByRole('textbox', { name: 'When, in seconds after the snap' })
    await when.fill('2.2')
    await when.press('Enter')
    await press(page.getByRole('group', { name: 'Who gets the handoff' }).getByRole('button', { name: 'Running back' }), info)
    await press(button(page, 'All events'), info)
    const word = (i: number) => marks(page).nth(i).locator('.kit-line-word')
    // With nothing open, the later word gives way.
    await expect(word(2)).toHaveClass(/kit-quiet/)
    // Open the throw, the one that gave way: now its word shows, in ink, and the handoff's gives way instead.
    await press(lines(page).nth(2), info)
    await expect(marks(page).nth(2)).toHaveClass(/kit-open/)
    await expect(word(2)).not.toHaveClass(/kit-quiet/)
    expect(await word(2).evaluate((e) => getComputedStyle(e).color)).not.toBe('rgba(0, 0, 0, 0)')
    await expect(word(1)).toHaveClass(/kit-quiet/)
  })

  test('a tap on empty paper while choosing who gets the ball only stops choosing', async ({ page }, info) => {
    await ballOf(page, null, info)
    await press(button(page, 'Add a throw'), info)
    await expect(page.getByRole('group', { name: 'Add a throw', exact: true })).toBeVisible()
    // Empty paper, far from every player.
    await tapAt(page, await pointOnPage(page, -20, 30, { draw: true }), info)
    await expect(page.getByRole('group', { name: 'Add a throw', exact: true })).toHaveCount(0)
    await expect(page.getByRole('group', { name: 'The ball', exact: true })).toBeVisible()
    await expect(page.getByRole('group', { name: 'Add a player here' })).toHaveCount(0)
    await expect(button(page, 'Undo')).toBeDisabled()
  })

  test('offers a better time, changes nothing until tapped, and accepting is one step to undo', async ({ page }, info) => {
    await ballOf(page, DIVE, info)
    const offer = page.getByRole('group', { name: 'Suggestion' })
    // Said to two decimals, the value that is stored, shown on the line and named in the step to undo.
    await expect(offer).toContainText('Move the handoff to 0.82 s, when QB and RB meet.')
    expect((await events(page))![1].at).toBe(0.2)
    await expect(button(page, 'Undo')).toBeDisabled()
    await press(offer.getByRole('button', { name: 'Move it' }), info)
    await expect(button(page, "Undo Move QB's handoff to 0.82 s")).toBeEnabled()
    await expect(page.locator('.player-flagged')).toHaveCount(0)
    await expect(offer).toHaveCount(0)
    // One step: a single undo puts the early handoff and its problem back.
    await press(button(page, "Undo Move QB's handoff to 0.82 s"), info)
    await expect(button(page, 'Undo')).toBeDisabled()
    expect((await events(page))![1].at).toBe(0.2)
    await expect(page.locator('.player-flagged')).toHaveCount(1)
  })
})
