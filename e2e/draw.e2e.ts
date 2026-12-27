import { expect, test, type Page } from '@playwright/test'
import { collectErrors, drag, expectPage, open, pointOnPage, press, settled, spotOnPage, tapAt } from './support.ts'

/**
 * Draw mode: placing players on the page (spec §10). Every edit goes through the editor and is one step to undo.
 * On the phone project touch is emulated by Chromium; nothing here runs on a physical phone.
 */

/** What the panel says with nothing chosen and nothing to report. */
const HINT = 'Tap a player to choose him, drag to move him. Tap the paper to add one.'
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const note = (page: Page) => page.locator('.draw-note')
const label = (page: Page) => page.getByRole('textbox', { name: 'Label' })
const offer = (page: Page) => page.getByRole('group', { name: 'Add a player here' })
/** A spot on the page with nobody near it and no route through it: 20 yards downfield, 6 to the right. */
const empty = (page: Page) => pointOnPage(page, 6, 20, { draw: true })

async function startDrawing(page: Page) {
  await open(page)
  await button(page, 'Draw').click()
  await expect(page.getByRole('region', { name: 'Draw' })).toBeVisible()
  await settled(page)
}

test.describe('Draw mode', () => {
  let noErrors: () => void
  test.beforeEach(({ page }) => {
    noErrors = collectErrors(page)
  })
  test.afterEach(() => noErrors())

  test('undo and redo are always there, and leaving goes back to Watch as it was', async ({ page }, info) => {
    await startDrawing(page)
    await expect(button(page, 'Undo')).toBeDisabled()
    await expect(button(page, 'Redo')).toBeDisabled()
    await press(button(page, 'Watch'), info)
    await expectPage(page)
    await expect(button(page, 'Draw')).toBeVisible()
  })

  test('tapping a player chooses him, and tapping the paper lets him go', async ({ page }, info) => {
    await startDrawing(page)
    await tapAt(page, await spotOnPage(page, 'X', { draw: true }), info)
    await expect(label(page)).toHaveValue('X')
    await expect(note(page)).toHaveText('Receiver X. Drag him to move him, or draw from the pen.')
    await tapAt(page, await empty(page), info)
    await expect(label(page)).toHaveCount(0)
    await expect(offer(page)).toHaveCount(0)
  })

  test('adds a player where the paper is tapped, as one step to undo', async ({ page }, info) => {
    await startDrawing(page)
    const spot = await empty(page)
    await tapAt(page, spot, info)
    await expect(offer(page)).toBeVisible()
    await press(button(page, 'Offense'), info)
    // The first free letter after X, Z, Y and H.
    await expect(label(page)).toHaveValue('F')
    await expect(button(page, 'Undo Add F')).toBeEnabled()
    await settled(page)
    // He is there: let him go, and tapping the spot chooses him again.
    await tapAt(page, spot, info)
    await expect(label(page)).toHaveValue('F')

    await press(button(page, 'Undo Add F'), info)
    await expect(button(page, 'Undo')).toBeDisabled()
    await expect(button(page, 'Redo Add F')).toBeEnabled()
    await settled(page)
    // Gone: the same spot offers to add a player again.
    await tapAt(page, spot, info)
    await expect(offer(page)).toBeVisible()
    await press(button(page, 'Redo Add F'), info)
    await expect(button(page, 'Undo Add F')).toBeEnabled()
  })

  test('a drag moves a player, and the whole drag is one step to undo', async ({ page }, info) => {
    await startDrawing(page)
    const from = await spotOnPage(page, 'X', { draw: true })
    const to = { x: from.x + 40, y: from.y - 30 }
    await drag(page, from, to, info)
    await expect(button(page, 'Undo Move X')).toBeEnabled()
    await settled(page)
    // He is where the finger let go.
    await tapAt(page, await empty(page), info)
    await tapAt(page, to, info)
    await expect(label(page)).toHaveValue('X')

    // Twelve finger moves, one step: a single undo takes it all back, and there is nothing more to undo.
    await press(button(page, 'Undo Move X'), info)
    await expect(button(page, 'Undo')).toBeDisabled()
    await expect(button(page, 'Redo Move X')).toBeEnabled()
    await settled(page)
    await tapAt(page, await empty(page), info)
    await tapAt(page, from, info)
    await expect(label(page)).toHaveValue('X')
  })

  test('removing a player says what went with him, and undo brings it all back', async ({ page }, info) => {
    await startDrawing(page)
    await tapAt(page, await spotOnPage(page, 'X', { draw: true }), info)
    await press(button(page, 'Remove'), info)
    // The free safety follows X, and the quarterback throws to him.
    await expect(note(page)).toContainText('Removed X.')
    await expect(note(page)).toContainText('FS no longer follows X.')
    await expect(note(page)).toContainText('Removing X also removed the throw to X.')
    await press(button(page, 'Undo Remove X'), info)
    // The report went with the removal: the panel no longer says X was removed.
    await expect(note(page)).not.toContainText('Removed X')
    await expect(note(page)).toHaveText(HINT)
    await settled(page)
    await tapAt(page, await spotOnPage(page, 'X', { draw: true }), info)
    await expect(label(page)).toHaveValue('X')
  })

  test('a drop that does not fit moves nobody, even after a drag that did, and says why', async ({ page }, info) => {
    await startDrawing(page)
    // Thirty yards to the right is fine for X himself, but carries the end of his route past the sideline. The drag
    // passes through places that fit first, so the page shows drafts before the finger lets go.
    const from = await spotOnPage(page, 'X', { draw: true })
    await drag(page, from, await pointOnPage(page, 10, -1.2, { draw: true }), info)
    await expect(note(page)).toContainText('Not changed.')
    await expect(page.getByRole('list', { name: 'Problems' })).toContainText('X: The run goes off the field.')
    await expect(button(page, 'Undo')).toBeDisabled()
    await settled(page)
    await tapAt(page, await empty(page), info)
    await tapAt(page, from, info)
    await expect(label(page)).toHaveValue('X')
  })

  test('undo after a relabel shows the old label, and leaving the field does not write the new one again', async ({ page }, info) => {
    await startDrawing(page)
    await tapAt(page, await spotOnPage(page, 'X', { draw: true }), info)
    await label(page).fill('H')
    await label(page).press('Enter')
    await expect(button(page, 'Undo Relabel X')).toBeEnabled()
    await press(button(page, 'Undo Relabel X'), info)
    await expect(label(page)).toHaveValue('X')
    // Into the field and out again without writing: nothing is committed, and Redo is still there.
    await label(page).focus()
    await label(page).blur()
    await expect(label(page)).toHaveValue('X')
    await expect(button(page, 'Redo Relabel X')).toBeEnabled()
    await expect(button(page, 'Undo')).toBeDisabled()
  })

  test('a long report scrolls in its own space, and undo and redo stay on screen', async ({ page }, info) => {
    await open(page)
    // X, followed by ten defenders: removing him removes ten follows, each reported.
    const play = {
      version: 1, id: 'followed', name: 'Followed',
      players: [
        { id: 'X', team: 'offense', label: 'X', role: 'WR', start: { x: 0, y: -1 }, actions: [] },
        ...Array.from({ length: 10 }, (_, i) => ({
          id: `D${i + 1}`, team: 'defense', label: `D${i + 1}`, role: 'CB', start: { x: -20 + i * 4, y: 6 },
          actions: [{ do: 'follow', target: 'X' }],
        })),
      ],
    }
    await page.evaluate((p) => (window as unknown as { timeIt: { load: (p: unknown) => void } }).timeIt.load(p), play)
    await button(page, 'Draw').click()
    await settled(page)
    await tapAt(page, await pointOnPage(page, 0, -1, { draw: true }), info)
    await press(button(page, 'Remove'), info)
    const list = page.getByRole('list', { name: 'Also removed' })
    await expect(list.getByRole('listitem')).toHaveCount(10)
    const viewport = page.viewportSize()!
    for (const control of [button(page, 'Undo Remove X'), button(page, 'Redo')]) {
      const box = (await control.boundingBox())!
      expect(box.y).toBeGreaterThanOrEqual(0)
      expect(box.y + box.height).toBeLessThanOrEqual(viewport.height)
      expect(box.height).toBeGreaterThanOrEqual(44)
    }
    // The list keeps to the panel, and the last item can be scrolled to.
    const panel = (await page.getByRole('region', { name: 'Draw' }).boundingBox())!
    const listBox = (await list.boundingBox())!
    expect(listBox.y + listBox.height).toBeLessThanOrEqual(panel.y + panel.height)
    await list.getByRole('listitem').last().scrollIntoViewIfNeeded()
    await expect(list.getByRole('listitem').last()).toBeInViewport()
    await expect(button(page, 'Undo Remove X')).toBeInViewport()
  })

  test('a refused formation names every player it would break, and changes nothing', async ({ page }) => {
    await open(page)
    // The review case: X and H by the ball, both running to the far left. Gun doubles carries both runs off the field.
    const play = {
      version: 1, id: 'two', name: 'Two',
      players: ['X', 'H'].map((id, i) => ({
        id, team: 'offense', label: id, role: 'WR', start: { x: i, y: 0 }, actions: [{ do: 'run', path: [{ x: -24, y: 10 }] }],
      })),
    }
    await page.evaluate((p) => (window as unknown as { timeIt: { load: (p: unknown) => void } }).timeIt.load(p), play)
    await button(page, 'Draw').click()
    await button(page, 'Formation').click()
    await button(page, 'Gun doubles').click()
    await expect(note(page)).toContainText(/Not changed: \d+ problems\./)
    const problems = page.getByRole('list', { name: 'Problems' })
    await expect(problems.getByRole('listitem').filter({ hasText: /^X: / }).first()).toBeVisible()
    await expect(problems.getByRole('listitem').filter({ hasText: /^H: / }).first()).toBeVisible()
    await expect(button(page, 'Undo')).toBeDisabled()
  })

  test('relabels a player when the writing is finished, and undo puts the old label back', async ({ page }, info) => {
    await startDrawing(page)
    await tapAt(page, await spotOnPage(page, 'X', { draw: true }), info)
    await label(page).fill('w')
    await label(page).press('Enter')
    await expect(button(page, 'Undo Relabel X')).toBeEnabled()
    await expect(note(page)).toHaveText('Receiver W. Drag him to move him, or draw from the pen.')
    await expect(label(page)).toHaveValue('W')
    // A label is at most three characters: the field takes no more.
    await label(page).fill('WIDE')
    await expect(label(page)).toHaveValue('WID')
    await label(page).press('Escape')
    await expect(label(page)).toHaveValue('W')
    await press(button(page, 'Undo Relabel X'), info)
    await expect(label(page)).toHaveValue('X')
  })

  test('lines the offense up in a formation, as one step to undo', async ({ page }, info) => {
    await startDrawing(page)
    await press(button(page, 'Formation'), info)
    await press(button(page, 'Gun trips right'), info)
    await expect(note(page)).toHaveText(/^Gun trips right: \d+ moved, 0 added\.$/)
    await expect(button(page, 'Undo Line up in Gun trips right')).toBeEnabled()
    await settled(page)
    // Trips moves H from the left side to the right, so his old spot is empty paper now.
    const h = await spotOnPage(page, 'H', { draw: true })
    await tapAt(page, h, info)
    await expect(offer(page)).toBeVisible()
    await tapAt(page, h, info)

    await press(button(page, 'Undo Line up in Gun trips right'), info)
    await expect(button(page, 'Redo Line up in Gun trips right')).toBeEnabled()
    // Undo does not open the formation list again (T11 review).
    await expect(page.getByRole('group', { name: 'Formations' })).toHaveCount(0)
    await expect(button(page, 'Formation')).toBeVisible()
    await settled(page)
    await tapAt(page, h, info)
    await expect(label(page)).toHaveValue('H')
  })
})
