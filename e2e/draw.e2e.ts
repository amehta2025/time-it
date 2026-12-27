import { expect, test, type Page } from '@playwright/test'
import { collectErrors, drag, expectPage, open, pointOnPage, press, settled, spotOnPage, tapAt } from './support.ts'

/**
 * Draw mode: placing players on the page (spec §10). Every edit goes through the editor and is one step to undo.
 * On the phone project touch is emulated by Chromium; nothing here runs on a physical phone.
 */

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
    await expect(note(page)).toHaveText('Receiver X. Drag him to move him.')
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
    await expect(note(page)).toContainText('Removing X also removed FS following X.')
    await expect(note(page)).toContainText('Removing X also removed the throw to X.')
    await press(button(page, 'Undo Remove X'), info)
    await settled(page)
    await tapAt(page, await spotOnPage(page, 'X', { draw: true }), info)
    await expect(label(page)).toHaveValue('X')
  })

  test('relabels a player when the writing is finished, and undo puts the old label back', async ({ page }, info) => {
    await startDrawing(page)
    await tapAt(page, await spotOnPage(page, 'X', { draw: true }), info)
    await label(page).fill('w')
    await label(page).press('Enter')
    await expect(button(page, 'Undo Relabel X')).toBeEnabled()
    await expect(note(page)).toHaveText('Receiver W. Drag him to move him.')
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
    await settled(page)
    await tapAt(page, h, info)
    await expect(label(page)).toHaveValue('H')
  })
})
