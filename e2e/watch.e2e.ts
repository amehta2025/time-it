import { expect, test } from '@playwright/test'
import { canvas, collectErrors, scene, expectPage, expectPlayer, IDS, jobLine, open, pick, press, settled, slider, tapPlayer, time } from './support.ts'

test.describe('Watch', () => {
  let noErrors: () => void
  test.beforeEach(async ({ page }) => {
    noErrors = collectErrors(page)
    await open(page)
  })
  test.afterEach(() => noErrors())

  test('opens on the notebook page', async ({ page }) => {
    await expect(page).toHaveTitle('time-it')
    await expect(canvas(page)).toBeVisible()
    const webgl = await canvas(page).evaluate((c: HTMLCanvasElement) => Boolean(c.getContext('webgl2') ?? c.getContext('webgl')))
    expect(webgl, 'the scene has a WebGL context').toBe(true)
    // The page has no explanations and no controls showing. The player buttons are there for keyboards only.
    await expectPage(page)
    await expect(pick(page, 'X')).not.toBeInViewport()
  })

  test('tapping each offensive player on the page shows his job', async ({ page }, info) => {
    // Eleven trips into 3D and back, each drawn in software.
    test.slow()
    for (const id of IDS) {
      await tapPlayer(page, id, info)
      await expectPlayer(page, id)
      await expect(jobLine(page)).not.toHaveText('')
      await press(page.getByRole('button', { name: 'Page' }), info)
      await expectPage(page)
      // Wait for the page to lie flat again, so the next tap lands where the drawing is.
      await settled(page)
    }
  })

  test('the player buttons switch between all 11 players', async ({ page }, info) => {
    test.slow()
    await tapPlayer(page, 'X', info)
    await expectPlayer(page, 'X')
    for (const id of [...IDS].reverse()) {
      await press(pick(page, id), info)
      await expectPlayer(page, id)
      await expect(jobLine(page)).not.toHaveText('')
    }
  })

  test('a keyboard can pick a player from the page', async ({ page }) => {
    await page.keyboard.press('Tab')
    await expect(pick(page, 'QB')).toBeFocused()
    await expect(pick(page, 'QB')).toBeInViewport()
    await page.keyboard.press('Enter')
    await expectPlayer(page, 'QB')
  })

  test('plays, pauses and scrubs', async ({ page }, info) => {
    await tapPlayer(page, 'X', info)
    await expectPlayer(page, 'X')

    // Picking a player starts the play from just before the snap.
    const pause = page.getByRole('button', { name: 'Pause' })
    const play = page.getByRole('button', { name: 'Play' })
    await expect(pause).toBeVisible()
    await expect.poll(() => time(page)).toBeGreaterThan(0)

    await press(pause, info)
    await expect(play).toBeVisible()
    const paused = await time(page)
    await settled(page)
    expect(await time(page), 'time stands still while paused').toBe(paused)

    await press(play, info)
    await expect(pause).toBeVisible()
    await expect.poll(() => time(page)).toBeGreaterThan(paused)

    // Dragging the timeline stops the clock at that moment.
    await slider(page).fill('1.5')
    await expect(play).toBeVisible()
    expect(await time(page)).toBe(1.5)
    await settled(page)
    expect(await time(page)).toBe(1.5)

    // Played to the end, the clock stops by itself.
    const end = Number(await slider(page).getAttribute('max'))
    await slider(page).fill(String(end - 0.2))
    await press(play, info)
    await expect(play).toBeVisible()
    // The timeline moves in steps of a hundredth of a second, so the last step is within 0.01 of the end.
    expect(Math.abs((await time(page)) - end)).toBeLessThan(0.01)

    // Space plays and pauses too.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await page.keyboard.press('Space')
    await expect(pause).toBeVisible()
    await page.keyboard.press('Space')
    await expect(play).toBeVisible()
  })

  test('switches speed', async ({ page }, info) => {
    await tapPlayer(page, 'Z', info)
    await expectPlayer(page, 'Z')
    await press(page.getByRole('button', { name: 'Half speed' }), info)
    await expect(page.getByRole('button', { name: 'Full speed' })).toBeVisible()
  })

  test('moves to the sideline and back to the page', async ({ page }, info) => {
    await tapPlayer(page, 'H', info)
    await expectPlayer(page, 'H')
    // Stop the clock, so waiting for the camera does not also wait for the play to finish.
    await press(page.getByRole('button', { name: 'Pause' }), info)

    await press(page.getByRole('button', { name: 'Sideline' }), info)
    await expect(page.getByRole('button', { name: 'Follow' })).toBeVisible()
    await expect(scene(page)).toHaveAccessibleName('The play in 3D.')
    await settled(page)

    await press(page.getByRole('button', { name: 'Follow' }), info)
    await expect(page.getByRole('button', { name: 'Sideline' })).toBeVisible()
    await expectPlayer(page, 'H')

    await press(page.getByRole('button', { name: 'Page' }), info)
    await expectPage(page)
    await settled(page)

    // Escape goes back to the page as well.
    await tapPlayer(page, 'RB', info)
    await expectPlayer(page, 'RB')
    await page.keyboard.press('Escape')
    await expectPage(page)
  })

  test('interrupted moves end on the latest choice', async ({ page }, info) => {
    // Every press lands while the camera is still moving from the one before.
    await tapPlayer(page, 'X', info)
    await press(page.getByRole('button', { name: 'Sideline' }), info)
    await press(page.getByRole('button', { name: 'Follow' }), info)
    await press(pick(page, 'Z'), info)
    await expectPlayer(page, 'Z')
    await press(page.getByRole('button', { name: 'Page' }), info)
    await expectPage(page)
    await settled(page)

    // The page came back to exactly where it was: a tap on the drawing still finds the right player.
    await tapPlayer(page, 'Y', info)
    await expectPlayer(page, 'Y')
    // Back to the page before the camera has reached Y.
    await page.keyboard.press('Escape')
    await expectPage(page)
    await settled(page)
    await tapPlayer(page, 'RT', info)
    await expectPlayer(page, 'RT')
  })
})
