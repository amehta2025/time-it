import { expect, test, type Page } from '@playwright/test'
import { collectErrors, open, pointOnPage, press, settled, storedPlay, tapAt, trace, yardsAt } from './support.ts'

/**
 * Drawing a run from the pen handle (spec §7, §10). The stroke is stored exactly as the touch input, in yards. The
 * route guess is only offered. A drawn run is one step to undo. On the phone project touch is emulated by Chromium;
 * nothing here runs on a physical phone.
 */

// With reduced motion a change of view lands exactly, so the page's framing is exact and screen points convert to
// yards without any camera still settling.
test.use({ reducedMotion: 'reduce' })

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const note = (page: Page) => page.locator('.draw-note')

/** Draw mode, with a new offensive player F at (6, 20) chosen. His pen handle is 2.5 yards upfield, at (6, 22.5). */
async function withF(page: Page, info: Parameters<typeof tapAt>[2]) {
  await open(page)
  await button(page, 'Draw').click()
  await settled(page)
  await tapAt(page, await pointOnPage(page, 6, 20, { draw: true }), info)
  await press(button(page, 'Offense'), info)
  await expect(page.getByRole('textbox', { name: 'Label' })).toHaveValue('F')
  await settled(page)
}

/** Screen points from the pen handle up the field, 10 yards in 0.25-yard steps, with a slight drift right. */
async function upField(page: Page) {
  return Promise.all(Array.from({ length: 41 }, (_, i) => pointOnPage(page, 6 + i * 0.01, 22.5 + i * 0.25, { draw: true })))
}

test.describe('drawing with the pen', () => {
  let noErrors: () => void
  test.beforeEach(({ page }) => {
    noErrors = collectErrors(page)
    // Each pen move redraws the ink, which software WebGL draws slowly on the desktop canvas: three times the time.
    test.slow()
  })
  test.afterEach(() => noErrors())

  test('stores the stroke exactly as the touch input, in yards, as one step to undo', async ({ page }, info) => {
    await withF(page, info)
    const touches = await upField(page)
    await trace(page, touches, info)
    await expect(button(page, "Undo Draw F's run")).toBeEnabled()

    const f = (await storedPlay(page)).players.find((p) => p.label === 'F')!
    expect(f.actions).toHaveLength(1)
    const [run] = f.actions!
    expect(run.do).toBe('run')
    // One sample per touch, in order, each where the finger was, converted to yards.
    const points = run.stroke!.points
    expect(points).toHaveLength(touches.length)
    for (const [i, touch] of touches.entries()) {
      const want = await yardsAt(page, touch, { draw: true })
      expect(points[i][0]).toBeCloseTo(want.x, 2)
      expect(points[i][1]).toBeCloseTo(want.y, 2)
    }
    // Seconds since the finger came down, from zero, never going back.
    expect(points[0][2]).toBe(0)
    for (let i = 1; i < points.length; i++) expect(points[i][2]).toBeGreaterThanOrEqual(points[i - 1][2])
    // The path is the drawn line moved onto him (begun on the pen, 2.5 yards up), ending 2.5 yards short of where the
    // finger lifted. The stroke above is unmoved.
    expect(run.path!.at(-1)!.y).toBeCloseTo(30, 0)

    // One undo takes the whole run back: he has no job again.
    await press(button(page, "Undo Draw F's run"), info)
    await expect(button(page, 'Undo Add F')).toBeEnabled()
    expect((await storedPlay(page)).players.find((p) => p.label === 'F')!.actions).toBeNull()
  })

  test('offers the route it looks like, and stores the name only when accepted', async ({ page }, info) => {
    await withF(page, info)
    await trace(page, await upField(page), info)
    // Ten yards straight up the field reads as a go: offered, not stored.
    await expect(note(page)).toHaveText("F's run looks like a go, straight down the field. Name it?")
    const unnamed = (await storedPlay(page)).players.find((p) => p.label === 'F')!.actions![0]
    expect(unnamed.route).toBeUndefined()

    await press(button(page, 'Name it'), info)
    await expect(button(page, "Undo Name F's route")).toBeEnabled()
    const named = (await storedPlay(page)).players.find((p) => p.label === 'F')!.actions![0]
    expect(named.route).toEqual({ name: 'go' })

    // Undo takes the name back and leaves the run.
    await press(button(page, "Undo Name F's route"), info)
    const back = (await storedPlay(page)).players.find((p) => p.label === 'F')!.actions![0]
    expect(back.route).toBeUndefined()
    expect(back.stroke).toBeDefined()
  })

  test('turning the guess down stores nothing', async ({ page }, info) => {
    await withF(page, info)
    await trace(page, await upField(page), info)
    await expect(button(page, 'No')).toBeVisible()
    await press(button(page, 'No'), info)
    await expect(button(page, 'Name it')).toHaveCount(0)
    await expect(button(page, "Undo Draw F's run")).toBeEnabled()
    expect((await storedPlay(page)).players.find((p) => p.label === 'F')!.actions![0].route).toBeUndefined()
  })

  test('the pen draws his next run on from the end of his line', async ({ page }, info) => {
    await withF(page, info)
    await trace(page, await upField(page), info)
    await press(button(page, 'No'), info)
    await settled(page)
    // His run ends near (6.4, 30). The pen sits 2.5 yards past it, at about (6.4, 32.5): draw a cut to the right.
    const cut = await Promise.all(Array.from({ length: 21 }, (_, i) => pointOnPage(page, 6.4 + i * 0.4, 32.5, { draw: true })))
    await trace(page, cut, info)
    await expect(page.locator('button', { hasText: 'Undo' })).toHaveAccessibleName("Undo Draw F's run")
    const f = (await storedPlay(page)).players.find((p) => p.label === 'F')!
    expect(f.actions).toHaveLength(2)
    // The cut carries straight on from the end of the first run: it starts there, not where the finger came down.
    const [first, second] = f.actions!
    const end = first.path!.at(-1)!
    expect(second.path![0].y).toBeCloseTo(end.y, 0)
  })

  test('the ink being drawn starts where the run will: at the end of his line', async ({ page }, info) => {
    await withF(page, info)
    const touches = await upField(page)
    const ink = () => page.evaluate(() => (window as unknown as { timeIt: { ink: () => { x: number; y: number } | null } }).timeIt.ink())
    // Put the finger down on the pen and move part way, then look at the ink before lifting.
    if (info.project.use.hasTouch) {
      const cdp = await page.context().newCDPSession(page)
      const finger = (type: 'touchStart' | 'touchMove' | 'touchEnd', p?: { x: number; y: number }) =>
        cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ ...p, id: 1, radiusX: 4, radiusY: 4 }] : [] })
      await finger('touchStart', touches[0])
      for (const p of touches.slice(1, 20)) await finger('touchMove', p)
      const wet = await ink()
      for (const p of touches.slice(20)) await finger('touchMove', p)
      await finger('touchEnd')
      await cdp.detach()
      await check(wet)
    } else {
      await page.mouse.move(touches[0].x, touches[0].y)
      await page.mouse.down()
      for (const p of touches.slice(1, 20)) await page.mouse.move(p.x, p.y)
      const wet = await ink()
      for (const p of touches.slice(20)) await page.mouse.move(p.x, p.y)
      await page.mouse.up()
      await check(wet)
    }

    async function check(wet: { x: number; y: number } | null) {
      // F stands at (6, 20) with no run yet, so his line ends where he stands. The ink starts there, not at the pen.
      expect(wet!.x).toBeCloseTo(6, 6)
      expect(wet!.y).toBeCloseTo(20, 6)
      await expect(button(page, "Undo Draw F's run")).toBeEnabled()
      // The committed run starts from him too. It is the drawn line moved by the same 2.5 yards: it ends 2.5 yards
      // short of where the finger lifted (32.5), and keeps no point back at the pen, where the finger came down.
      const run = (await storedPlay(page)).players.find((p) => p.label === 'F')!.actions![0]
      expect(run.path!.at(-1)!.y).toBeCloseTo(30, 1)
      expect(run.path!.every((p) => Math.hypot(p.x - 6, p.y - 22.5) > 0.5)).toBe(true)
      expect(run.stroke!.points[0][1]).toBeCloseTo(22.5, 1)
      // And no note about keeping a drawn start: the pen was within reach.
      await expect(note(page)).not.toContainText('starts where it was drawn')
    }
  })
})
