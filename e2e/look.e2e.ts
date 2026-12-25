import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { collectErrors, expectPage, expectPlayer, open, press, settled, slider, tapPlayer } from './support.ts'

/**
 * Reference images of Dagger at fixed moments, at 390 × 844. They protect the look of the page, player and
 * sideline views. Rendering differs between operating systems, so the images are made and checked only in the
 * Playwright Linux container: `npm run test:browser:docker` locally, and the browser job in CI.
 */
test.skip(process.platform !== 'linux', 'Reference images are checked in the Linux container. Run npm run test:browser:docker.')

// Views change at once and the page is drawn at once, so every picture is taken with nothing in flight.
test.use({ reducedMotion: 'reduce' })

/** Opens X's view, paused two seconds after the snap. */
async function xAtTwoSeconds(page: Page, info: TestInfo) {
  await tapPlayer(page, 'X', info)
  await expectPlayer(page, 'X')
  await press(page.getByRole('button', { name: 'Pause' }), info)
  await slider(page).fill('2')
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible()
  await settled(page)
}

test('page, player and sideline views', async ({ page }, info) => {
  const noErrors = collectErrors(page)
  await open(page)
  await expect(page).toHaveScreenshot('page.png')

  await xAtTwoSeconds(page, info)
  await expect(page).toHaveScreenshot('player-x-2s.png')

  await press(page.getByRole('button', { name: 'Sideline' }), info)
  await settled(page)
  await expect(page).toHaveScreenshot('sideline-2s.png')

  // Back on the page, nothing is left over from the 3D views.
  await press(page.getByRole('button', { name: 'Page' }), info)
  await expectPage(page)
  await settled(page)
  await expect(page).toHaveScreenshot('page.png')
  noErrors()
})

test('interrupted moves land exactly on the reference views', async ({ page }, info) => {
  const noErrors = collectErrors(page)
  await open(page)
  await xAtTwoSeconds(page, info)

  // Sideline and straight back, without waiting: the camera ends where it would have been anyway.
  await press(page.getByRole('button', { name: 'Sideline' }), info)
  await press(page.getByRole('button', { name: 'Follow' }), info)
  await settled(page)
  await expect(page).toHaveScreenshot('player-x-2s.png')

  await press(page.getByRole('button', { name: 'Page' }), info)
  await expectPage(page)
  await settled(page)
  await expect(page).toHaveScreenshot('page.png')
  noErrors()
})
