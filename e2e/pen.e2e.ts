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

/**
 * How far past where his run begins the pen handle sits, in yards, as the app places it: 2.5 yards, or a whole 44 px
 * touch target at this screen's scale if that is more (about 5.6 yards on a 390 px phone).
 */
async function gapOf(page: Page) {
  const [a, b] = [await pointOnPage(page, 0, 0, { draw: true }), await pointOnPage(page, 1, 0, { draw: true })]
  return Math.max(2.5, 44 / Math.hypot(b.x - a.x, b.y - a.y))
}

/** Draw mode, with a new offensive player F at (6, 20) chosen. His pen handle is `gapOf` yards upfield of him. */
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
  const pen = 20 + (await gapOf(page))
  return Promise.all(Array.from({ length: 41 }, (_, i) => pointOnPage(page, 6 + i * 0.01, pen + i * 0.25, { draw: true })))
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
    // The path is the drawn line moved onto him (begun on the pen, a gap up), ending that gap short of where the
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
    // The finger rests before it lifts, so the tap on No that follows is not taken for stopping a fling.
    await trace(page, await upField(page), info, { hold: 150 })
    await expect(button(page, 'No')).toBeVisible()
    await press(button(page, 'No'), info)
    await expect(button(page, 'Name it')).toHaveCount(0)
    await expect(button(page, "Undo Draw F's run")).toBeEnabled()
    expect((await storedPlay(page)).players.find((p) => p.label === 'F')!.actions![0].route).toBeUndefined()
  })

  test('the pen draws his next run on from the end of his line', async ({ page }, info) => {
    await withF(page, info)
    await trace(page, await upField(page), info, { hold: 150 })
    await press(button(page, 'No'), info)
    await settled(page)
    // His run ends near (6.4, 30). The pen sits a gap past it, further up: draw a cut to the right from there.
    const pen = 30 + (await gapOf(page))
    const cut = await Promise.all(Array.from({ length: 21 }, (_, i) => pointOnPage(page, 6.4 + i * 0.4, pen, { draw: true })))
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
      // The committed run starts from him too. It is the drawn line moved by the same gap: it ends that gap
      // short of where the finger lifted, and keeps no point back at the pen, where the finger came down.
      const run = (await storedPlay(page)).players.find((p) => p.label === 'F')!.actions![0]
      expect(run.path!.at(-1)!.y).toBeCloseTo(30, 1)
      const pen = 20 + (await gapOf(page))
      expect(run.path!.every((p) => Math.hypot(p.x - 6, p.y - pen) > 0.5)).toBe(true)
      expect(run.stroke!.points[0][1]).toBeCloseTo(pen, 1)
      // And no note about keeping a drawn start: the pen was within reach.
      await expect(note(page)).not.toContainText('starts where it was drawn')
    }
  })

  test('a tap on the pen draws nothing: like any tap on the paper, it lets him go', async ({ page }, info) => {
    await withF(page, info)
    await tapAt(page, await pointOnPage(page, 6, 20 + (await gapOf(page)), { draw: true }), info)
    await expect(page.getByRole('textbox', { name: 'Label' })).toHaveCount(0)
    await expect(button(page, 'Undo Add F')).toBeEnabled()
    expect((await storedPlay(page)).players.find((p) => p.label === 'F')!.actions).toBeNull()
  })

  test('a touch inside or near his mark moves him; the pen, a whole target away, draws', async ({ page }, info) => {
    await withF(page, info)
    const f = await pointOnPage(page, 6, 20, { draw: true })
    // From his centre up to 20 px above it, a drag moves him, and draws nothing. Each is undone before the next, and
    // the play is read back each time, so one slow step cannot carry over into the next.
    const start = async () => (await storedPlay(page)).players.find((p) => p.label === 'F') as unknown as { start: { x: number; y: number }; actions: unknown }
    const steps = () => page.evaluate(() => (window as unknown as { timeIt: { steps: () => number } }).timeIt.steps())
    for (const up of [0, 6, 10, 14, 20]) {
      const before = await steps()
      const from = { x: f.x, y: f.y - up }
      // Placed, not flung: the finger rests before it lifts, or Chromium drops the tap on Undo that follows.
      await trace(page, Array.from({ length: 8 }, (_, i) => ({ x: from.x + i * 4, y: from.y })), info, { hold: 150 })
      await expect.poll(async () => (await start()).start.x, { message: `a drag ${up} px above his centre` }).toBeGreaterThan(6.5)
      expect((await start()).actions).toBeNull()
      // One drag, one step.
      expect(await steps(), `steps after a drag ${up} px above his centre`).toBe(before + 1)
      await press(button(page, 'Undo Move F'), info)
      await expect.poll(steps, { message: `steps after undoing the drag ${up} px above` }).toBe(before)
      await expect.poll(async () => (await start()).start.x).toBe(6)
      await settled(page)
      await tapAt(page, f, info)
      await expect(page.getByRole('textbox', { name: 'Label' })).toHaveValue('F')
    }
    // The pen is at least 44 px away, a whole touch target, and a drag from it draws his run.
    const pen = await pointOnPage(page, 6, 20 + (await gapOf(page)), { draw: true })
    expect(Math.hypot(pen.x - f.x, pen.y - f.y)).toBeGreaterThanOrEqual(44 - 0.5)
    await trace(page, await upField(page), info)
    await expect(button(page, "Undo Draw F's run")).toBeEnabled()
  })

  test('offers no pen to a player whose last action has no end, since no run can follow it', async ({ page }, info) => {
    await open(page)
    // W follows the cornerback for the whole play: an open-ended follow, after which nothing can go.
    const play = {
      version: 1, id: 'open', name: 'Open',
      players: [
        { id: 'W', team: 'offense', label: 'W', role: 'WR', start: { x: -12, y: -1 }, actions: [{ do: 'follow', target: 'CB' }] },
        { id: 'CB', team: 'defense', label: 'CB', role: 'CB', start: { x: 12, y: 7 }, actions: [] },
      ],
    }
    await page.evaluate((p) => (window as unknown as { timeIt: { load: (p: unknown) => void } }).timeIt.load(p), play)
    await button(page, 'Draw').click()
    await settled(page)
    await tapAt(page, await pointOnPage(page, -12, -1, { draw: true }), info)
    await expect(page.getByRole('textbox', { name: 'Label' })).toHaveValue('W')
    await settled(page)
    // Where his pen would be, a drag draws nothing and is not refused: there was no pen to draw with.
    const gap = await gapOf(page)
    // Start a yard and a half beyond the gap, clear of his own 44 px target, so the drag cannot pick him up either.
    await trace(page, await Promise.all(Array.from({ length: 21 }, (_, i) => pointOnPage(page, -12, -1 + gap + 1.5 + i * 0.4, { draw: true }))), info)
    await expect(button(page, 'Undo')).toBeDisabled()
    await expect(note(page)).not.toContainText('Not changed')
    expect((await storedPlay(page)).players.find((p) => p.id === 'W')!.actions).toEqual([{ do: 'follow', target: 'CB' }])
  })
})
