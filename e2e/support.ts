import { expect, type Locator, type Page, type TestInfo } from '@playwright/test'

/** The 11 offensive players, by the label on their picker button. */
export const OFFENSE = {
  QB: 'Quarterback',
  RB: 'Running back',
  X: 'Receiver X',
  H: 'Receiver H',
  Y: 'Tight end Y',
  Z: 'Receiver Z',
  LT: 'Left tackle',
  LG: 'Left guard',
  C: 'Center',
  RG: 'Right guard',
  RT: 'Right tackle',
} as const
export type Id = keyof typeof OFFENSE
export const IDS = Object.keys(OFFENSE) as Id[]

/** The line each player's view shows first in Dagger: his job, for at least the first second after the snap. */
export const JOBS: Record<Id, string> = {
  QB: 'Drop back and throw to X just before he cuts inside.',
  RB: 'Watch for a rusher for one second, then run wide right.',
  X: 'Run 15 yards, then cut inside.',
  H: 'Sprint straight up the field.',
  Y: 'Cross to the left about five yards downfield.',
  Z: 'Run straight down the right side.',
  LT: 'Step back and keep the leftmost rusher outside.',
  LG: 'Step back and block the defender to your right.',
  C: 'Snap the ball and help the left guard.',
  RG: 'Step back and stop the defender in front of you.',
  RT: 'Step back and keep the rightmost rusher outside.',
}
/** The line that replaces the job once it matters, for the players the tests check. */
export const WHYS = {
  H: 'You draw the deep defender away from X.',
  X: 'H draws the deep defender away from your path.',
} as const
/** A moment when every player still shows his job rather than why it matters. */
export const EARLY = 0.3

/**
 * Where each player stands on the Dagger page, in yards from the ball. x is toward the offense's right,
 * y is downfield. This is what the page shows, written down here so the tests depend only on what is drawn.
 */
const SPOTS: Record<Id, [number, number]> = {
  X: [-20, -1.2], H: [-12, -2.2], LT: [-4.4, -1.6], LG: [-2.2, -1.4], C: [0, -1.2], RG: [2.2, -1.4],
  RT: [4.4, -1.6], Y: [6.8, -1.4], Z: [18.5, -2.2], QB: [0, -6.2], RB: [3.6, -6.4],
}
/** The flat page always fits 50 yards across and the strip from 12 yards behind the ball to 39 beyond it. */
const PAGE = { width: 50, bottom: -12, top: 39 }

/**
 * Screen point of a player on the flat page. The page camera looks straight down at the middle of that strip,
 * so yards map to pixels with one scale: the screen height over the number of yards it shows.
 */
export async function spotOnPage(page: Page, id: Id, { draw = false } = {}) {
  const [x, y] = SPOTS[id]
  return pointOnPage(page, x, y, { draw })
}

/** Height of Draw mode's panel at the bottom, in pixels. In Draw mode the page fits in the screen above it. */
const PANEL = 440

/** The spot on the flat page under a screen point, in yards from the ball: the inverse of `pointOnPage`. */
export async function yardsAt(page: Page, p: { x: number; y: number }, { draw = false } = {}) {
  const box = await canvas(page).boundingBox()
  if (!box) throw new Error('The canvas is not on screen.')
  const free = box.height - (draw ? PANEL : 0)
  const perYard = free / Math.max(PAGE.top - PAGE.bottom, (PAGE.width * free) / box.width)
  const middle = (PAGE.top + PAGE.bottom) / 2
  return { x: (p.x - box.x - box.width / 2) / perYard, y: middle - (p.y - box.y - free / 2) / perYard }
}

/** The committed play, through the test build's hook. */
export const storedPlay = (page: Page) =>
  page.evaluate(() => (window as unknown as { timeIt: { play: () => unknown } }).timeIt.play()) as Promise<{
    players: { id: string; label: string; actions: ({ do: string; path?: { x: number; y: number }[]; stroke?: { points: number[][] }; route?: { name: string } })[] | null }[]
  }>

/**
 * Draws with a finger along `points` (Chromium's touch input, as on a touch screen), or the mouse on a desktop, one
 * move per point. With `hold`, the finger rests on the last point that many milliseconds before it lifts, as when
 * placing something. Lifted at full speed, Chromium takes the touch for a fling, and drops the next tap, which only
 * stops the fling.
 */
export async function trace(page: Page, points: { x: number; y: number }[], info: TestInfo, { hold = 0 } = {}) {
  const [first, ...rest] = points
  if (touch(info)) {
    const cdp = await page.context().newCDPSession(page)
    const finger = (type: 'touchStart' | 'touchMove' | 'touchEnd', p?: { x: number; y: number }) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ ...p, id: 1, radiusX: 4, radiusY: 4 }] : [] })
    await finger('touchStart', first)
    for (const p of rest) await finger('touchMove', p)
    if (hold) await page.waitForTimeout(hold)
    await finger('touchEnd')
    await cdp.detach()
  } else {
    await page.mouse.move(first.x, first.y)
    await page.mouse.down()
    for (const p of rest) await page.mouse.move(p.x, p.y)
    await page.mouse.up()
  }
}

/** Screen point of any spot on the flat page, in yards from the ball. With `draw`, as Draw mode frames the page. */
export async function pointOnPage(page: Page, x: number, y: number, { draw = false } = {}) {
  const box = await canvas(page).boundingBox()
  if (!box) throw new Error('The canvas is not on screen.')
  const free = box.height - (draw ? PANEL : 0)
  const perYard = free / Math.max(PAGE.top - PAGE.bottom, (PAGE.width * free) / box.width)
  const middle = (PAGE.top + PAGE.bottom) / 2
  return { x: box.x + box.width / 2 + x * perYard, y: box.y + free / 2 - (y - middle) * perYard }
}

export const canvas = (page: Page) => page.locator('canvas')
/** The scene's description lives on the element around the canvas. */
export const scene = (page: Page) => page.getByRole('img')
export const slider = (page: Page) => page.getByRole('slider', { name: 'Time in the play' })
export const pick = (page: Page, id: Id) => page.getByRole('group', { name: 'Players' }).getByRole('button', { name: OFFENSE[id] })
export const jobLine = (page: Page) => page.locator('.line p')

/**
 * Counts animation frames that have been asked for and not yet run, so tests can wait for the picture to stop,
 * and WebGL draw calls, so they can tell the scene has drawn at all.
 */
export async function watchFrames(page: Page) {
  await page.addInitScript(() => {
    let draws = 0
    for (const gl of [WebGLRenderingContext, WebGL2RenderingContext]) {
      for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced'] as const) {
        const proto = gl.prototype as unknown as Record<string, ((...args: unknown[]) => unknown) | undefined>
        const draw = proto[name]
        if (!draw) continue
        proto[name] = function (this: unknown, ...args: unknown[]) {
          draws++
          return draw.apply(this, args)
        }
      }
    }
    const waiting = new Set<number>()
    let ran = 0
    const request = window.requestAnimationFrame.bind(window)
    const cancel = window.cancelAnimationFrame.bind(window)
    window.requestAnimationFrame = (callback) => {
      const id = request((time) => {
        // Remove this frame only after it runs, so a loop that asks for the next frame never looks idle.
        ran++
        try {
          callback(time)
        } finally {
          waiting.delete(id)
        }
      })
      waiting.add(id)
      return id
    }
    window.cancelAnimationFrame = (id) => {
      waiting.delete(id)
      cancel(id)
    }
    Object.assign(window, { framesWaiting: () => waiting.size, framesRun: () => ran, scenesDrawn: () => draws, quietChecks: 0 })
  })
}

/**
 * Waits until nothing is moving: the scene has drawn at least once, fonts are loaded and no animation frame has
 * been requested for three checks in a row. The scene only draws on demand, so this means the camera and players
 * have settled. Without the first draw, a slow start could look idle before the scene has even begun.
 */
export async function settled(page: Page) {
  await page.evaluate(() => Object.assign(window, { quietChecks: 0 }))
  await page.waitForFunction(
    () => {
      const w = window as unknown as { framesWaiting: () => number; scenesDrawn: () => number; quietChecks: number }
      const quiet = w.scenesDrawn() > 0 && w.framesWaiting() === 0 && document.fonts.status === 'loaded'
      w.quietChecks = quiet ? w.quietChecks + 1 : 0
      return w.quietChecks >= 3
    },
    null,
    { polling: 50, timeout: 30_000 },
  )
}

/** Fails the test on any uncaught error or console error in the page. */
export function collectErrors(page: Page) {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  return () => expect(errors, 'errors in the page').toEqual([])
}

/**
 * Opens the notebook page and waits for the drawing to finish. With `clock`, the page runs on Playwright's
 * clock, which keeps flowing until a test pauses it to step through frames exactly.
 */
export async function open(page: Page, { clock = false } = {}) {
  // The clock replaces requestAnimationFrame, so it goes in first and the frame counter wraps it.
  if (clock) await page.clock.install()
  await watchFrames(page)
  await page.goto('/')
  await expect(scene(page)).toHaveAccessibleName(/notebook/)
  await settled(page)
}

const touch = (info: TestInfo) => Boolean(info.project.use.hasTouch)

/** Taps on a phone, clicks on a desktop. */
export async function press(target: Locator, info: TestInfo) {
  if (touch(info)) await target.tap()
  else await target.click()
}

/** Taps the player's mark on the flat page. */
export async function tapPlayer(page: Page, id: Id, info: TestInfo) {
  const { x, y } = await spotOnPage(page, id)
  if (touch(info)) await page.touchscreen.tap(x, y)
  else await page.mouse.click(x, y)
}

export async function expectPage(page: Page) {
  await expect(scene(page)).toHaveAccessibleName(/notebook/)
  await expect(page.getByRole('button', { name: 'Page' })).toHaveCount(0)
  await expect(slider(page)).toHaveCount(0)
}

export async function expectPlayer(page: Page, id: Id) {
  await expect(scene(page)).toHaveAccessibleName('The play in 3D.')
  await expect(pick(page, id)).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('group', { name: 'Players' }).getByRole('button', { pressed: true })).toHaveCount(1)
}

export const time = async (page: Page) => Number(await slider(page).inputValue())

/** Stops the clock at `seconds` after the snap. The timeline must be showing. */
export async function stopAt(page: Page, seconds: number, info: TestInfo) {
  const pause = page.getByRole('button', { name: 'Pause' })
  if (await pause.isVisible()) await press(pause, info)
  await slider(page).fill(String(seconds))
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible()
  expect(await time(page)).toBe(seconds)
}

/**
 * Drags the timeline's thumb with a finger on a phone or the mouse on a desktop, from one fraction of the
 * track to another. Touch goes through Chromium's touch input, so anything covering the track would block it.
 */
export async function dragTimeline(page: Page, from: number, to: number, info: TestInfo) {
  const box = await slider(page).boundingBox()
  if (!box) throw new Error('The timeline is not on screen.')
  const y = box.y + box.height / 2
  const at = (f: number) => box.x + box.width * f
  const steps = 8
  if (touch(info)) {
    const cdp = await page.context().newCDPSession(page)
    const finger = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y, id: 1, radiusX: 4, radiusY: 4 }] })
    await finger('touchStart', at(from))
    for (let i = 1; i <= steps; i++) await finger('touchMove', at(from + ((to - from) * i) / steps))
    await finger('touchEnd')
    await cdp.detach()
  } else {
    await page.mouse.move(at(from), y)
    await page.mouse.down()
    await page.mouse.move(at(to), y, { steps })
    await page.mouse.up()
  }
}

/**
 * Drags with a finger on a phone (Chromium's touch input, as on a touch screen) or the mouse on a desktop, from one
 * screen point to another in small steps.
 */
export async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }, info: TestInfo) {
  const steps = 12
  const at = (i: number) => ({ x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps })
  if (touch(info)) {
    const cdp = await page.context().newCDPSession(page)
    const finger = (type: 'touchStart' | 'touchMove' | 'touchEnd', p?: { x: number; y: number }) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ ...p, id: 1, radiusX: 4, radiusY: 4 }] : [] })
    await finger('touchStart', from)
    for (let i = 1; i <= steps; i++) await finger('touchMove', at(i))
    await finger('touchEnd')
    await cdp.detach()
  } else {
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    for (let i = 1; i <= steps; i++) await page.mouse.move(at(i).x, at(i).y)
    await page.mouse.up()
  }
}

/** Taps a screen point: a finger on a phone, the mouse on a desktop. */
export async function tapAt(page: Page, p: { x: number; y: number }, info: TestInfo) {
  if (touch(info)) await page.touchscreen.tap(p.x, p.y)
  else await page.mouse.click(p.x, p.y)
}

/** How many animation frames have run since the page opened. */
export const framesRun = (page: Page) => page.evaluate(() => (window as unknown as { framesRun: () => number }).framesRun())
