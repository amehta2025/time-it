import { expect, test, type Page } from '@playwright/test'
import {
  canvas, collectErrors, dragTimeline, EARLY, expectPage, expectPlayer, framesRun, IDS, JOBS, jobLine, open, pick, press, scene, settled, slider,
  stopAt, tapPlayer, time, WHYS,
} from './support.ts'

/** Freezes Playwright's clock a moment from now, so frames run only when a test steps it forward. */
async function freeze(page: Page) {
  // The clock keeps flowing until the pause arrives, so pause a little ahead of the page's current time.
  // The page is idle when this is called, so skipping ahead changes nothing on screen.
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 5000)
}

test.describe('Watch', () => {
  let noErrors: () => void
  test.beforeEach(({ page }) => {
    noErrors = collectErrors(page)
  })
  test.afterEach(() => noErrors())

  test('opens on the notebook page', async ({ page }) => {
    await open(page)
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
    await open(page)
    for (const id of IDS) {
      await tapPlayer(page, id, info)
      await expectPlayer(page, id)
      await stopAt(page, EARLY, info)
      // Exactly one line, and it is his: the previous player's line has finished leaving.
      await expect(jobLine(page)).toHaveCount(1)
      await expect(jobLine(page)).toHaveText(JOBS[id])
      await press(page.getByRole('button', { name: 'Page' }), info)
      await expectPage(page)
      // Wait for the page to lie flat again, so the next tap lands where the drawing is.
      await settled(page)
    }
  })

  test('why his job matters replaces the job once it matters', async ({ page }, info) => {
    await open(page)
    // H's moment is the snap, so his job holds for the first second, then why.
    await tapPlayer(page, 'H', info)
    await expectPlayer(page, 'H')
    await stopAt(page, EARLY, info)
    await expect(jobLine(page)).toHaveText(JOBS.H)
    await stopAt(page, 1, info)
    await expect(jobLine(page)).toHaveCount(1)
    await expect(jobLine(page)).toHaveText(WHYS.H)
    // X's moment is the catch, at 3.7 s: his job until then, why after.
    await press(pick(page, 'X'), info)
    await expectPlayer(page, 'X')
    await stopAt(page, 3.2, info)
    await expect(jobLine(page)).toHaveText(JOBS.X)
    await stopAt(page, 3.9, info)
    await expect(jobLine(page)).toHaveCount(1)
    await expect(jobLine(page)).toHaveText(WHYS.X)
  })

  test('timeline labels never overlap, even with a handoff right after the snap', async ({ page }) => {
    await open(page)
    // A quarterback who hands off 0.2 s after the snap: "Handoff" would sit on top of "Start", and wins.
    const early = {
      version: 1, id: 'early-handoff', name: 'Early handoff',
      players: [
        { id: 'QB', team: 'offense', label: 'QB', role: 'QB', start: { x: 0, y: -1.5 }, actions: [] },
        { id: 'RB', team: 'offense', label: 'RB', role: 'RB', start: { x: 0, y: -2.5 }, actions: [{ do: 'run', path: [{ x: 4, y: 8 }] }] },
      ],
      ball: { events: [{ type: 'snap', to: 'QB' }, { type: 'handoff', to: 'RB', at: 0.2 }] },
    }
    await page.evaluate((play) => (window as unknown as { timeIt: { load: (p: unknown) => void } }).timeIt.load(play), early)
    await settled(page)
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    await expect(slider(page)).toBeVisible()
    const marks = page.locator('.kit-mark')
    // Start, Handoff and the strong tick are all there.
    await expect(marks).toHaveCount(3)
    const shown = await marks.evaluateAll((spans) => spans
      .filter((s) => s.textContent && getComputedStyle(s).color !== 'rgba(0, 0, 0, 0)')
      .map((s) => { const r = s.getBoundingClientRect(); return { text: s.textContent, left: r.left, right: r.right } })
      .sort((a, b) => a.left - b.left))
    for (let i = 1; i < shown.length; i++) expect(shown[i].left, `${shown[i].text} after ${shown[i - 1].text}`).toBeGreaterThan(shown[i - 1].right)
    expect(shown.map((s) => s.text)).toContain('Handoff')
  })

  test('the player buttons switch between all 11 players', async ({ page }, info) => {
    test.slow()
    await open(page)
    await tapPlayer(page, 'X', info)
    await expectPlayer(page, 'X')
    await stopAt(page, EARLY, info)
    for (const id of [...IDS].reverse()) {
      await press(pick(page, id), info)
      await expectPlayer(page, id)
      await expect(jobLine(page)).toHaveCount(1)
      await expect(jobLine(page)).toHaveText(JOBS[id])
    }
  })

  test('a keyboard can pick a player from the page', async ({ page }) => {
    await open(page)
    // The row is one stop for Tab, starting at the first player. The arrow keys, Home and End move along it.
    await page.keyboard.press('Tab')
    await expect(pick(page, 'X')).toBeFocused()
    await expect(pick(page, 'X')).toBeInViewport()
    await page.keyboard.press('End')
    const last = page.getByRole('group', { name: 'Players' }).getByRole('button', { name: 'Free safety' })
    await expect(last).toBeFocused()
    await expect(last).toBeInViewport()
    await page.keyboard.press('Home')
    await page.keyboard.press('ArrowRight')
    await expect(pick(page, 'H')).toBeFocused()
    await page.keyboard.press('Enter')
    await expectPlayer(page, 'H')
  })

  test('plays, pauses and scrubs', async ({ page }, info) => {
    // Several stretches of play drawn in software: three times the usual time. No retries.
    test.slow()
    await open(page)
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

    // A finger (or the mouse) dragging the timeline to its middle stops the clock halfway through the play.
    const end = Number(await slider(page).getAttribute('max'))
    await dragTimeline(page, 0.15, 0.5, info)
    await expect(play).toBeVisible()
    expect(Math.abs((await time(page)) - end / 2), 'the thumb follows the drag').toBeLessThan(0.1)
    const dragged = await time(page)
    await settled(page)
    expect(await time(page), 'time stays where the drag left it').toBe(dragged)

    // Played to the end at full speed, the clock stops by itself. Start 0.3 s before the end, whatever the play's
    // length: software WebGL can draw only a few frames a second, and each frame moves the clock at most 0.05 s, so a
    // longer stretch can outlast the wait. The test waits on the clock reaching the end, not on a number of frames.
    await press(page.getByRole('button', { name: 'Half speed' }), info)
    await stopAt(page, Math.floor((end - 0.3) * 100) / 100, info)
    await press(play, info)
    // The timeline moves in steps of a hundredth of a second, so the last step is within 0.01 of the end.
    await expect.poll(async () => Math.abs((await time(page)) - end), { message: 'the clock reaches the end' }).toBeLessThan(0.01)
    // And there it stops by itself: Play shows again, and the time stays at the end.
    await expect(play).toBeVisible()
    await settled(page)
    expect(Math.abs((await time(page)) - end)).toBeLessThan(0.01)

    // Space plays and pauses too.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await page.keyboard.press('Space')
    await expect(pause).toBeVisible()
    await page.keyboard.press('Space')
    await expect(play).toBeVisible()
  })

  test('full speed covers twice the play time of half speed', async ({ page }, info) => {
    await open(page, { clock: true })
    await tapPlayer(page, 'Z', info)
    await expectPlayer(page, 'Z')
    await stopAt(page, 0.5, info)
    await freeze(page)

    // Run the same second of real time at each speed, one frame at a time.
    const advance = async () => {
      await stopAt(page, 0.5, info)
      await press(page.getByRole('button', { name: 'Play' }), info)
      await page.clock.runFor(1000)
      await press(page.getByRole('button', { name: 'Pause' }), info)
      return (await time(page)) - 0.5
    }
    await expect(page.getByRole('button', { name: 'Half speed' })).toBeVisible()
    const slow = await advance()
    await press(page.getByRole('button', { name: 'Half speed' }), info)
    await expect(page.getByRole('button', { name: 'Full speed' })).toBeVisible()
    const fast = await advance()

    expect(slow, 'half speed plays half a second in one second').toBeGreaterThan(0.4)
    expect(slow).toBeLessThan(0.6)
    expect(fast / slow, 'full speed is twice half speed').toBeGreaterThan(1.8)
    expect(fast / slow).toBeLessThan(2.2)
  })

  test('moves to the sideline and back to the page', async ({ page }, info) => {
    await open(page)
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
    test.slow()
    await open(page, { clock: true })
    await freeze(page)

    // A few frames after tapping X, the camera has only begun to leave the page. H stands between the middle
    // of the page and X, where the picture moves least early on, so a tap on H's mark still finds H. If the
    // camera skipped its easing and jumped behind X, H's mark would no longer be under the finger.
    await tapPlayer(page, 'X', info)
    await expectPlayer(page, 'X')
    const before = await framesRun(page)
    await page.clock.runFor(48)
    expect((await framesRun(page)) - before, 'the camera drew frames on its way').toBeGreaterThanOrEqual(2)
    await tapPlayer(page, 'H', info)
    await expectPlayer(page, 'H')
    await page.clock.resume()

    // Every press lands while the camera is still moving from the one before.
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
