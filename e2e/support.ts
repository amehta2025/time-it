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
export async function spotOnPage(page: Page, id: Id) {
  const box = await canvas(page).boundingBox()
  if (!box) throw new Error('The canvas is not on screen.')
  const shown = Math.max(PAGE.top - PAGE.bottom, (PAGE.width * box.height) / box.width)
  const perYard = box.height / shown
  const middle = (PAGE.top + PAGE.bottom) / 2
  const [x, y] = SPOTS[id]
  return { x: box.x + box.width / 2 + x * perYard, y: box.y + box.height / 2 - (y - middle) * perYard }
}

export const canvas = (page: Page) => page.locator('canvas')
/** The scene's description lives on the element around the canvas. */
export const scene = (page: Page) => page.getByRole('img')
export const slider = (page: Page) => page.getByRole('slider', { name: 'Time in the play' })
export const pick = (page: Page, id: Id) => page.getByRole('group', { name: 'Players' }).getByRole('button', { name: OFFENSE[id] })
export const jobLine = (page: Page) => page.locator('.line p')

/** Counts animation frames that have been asked for and not yet run, so tests can wait for the picture to stop. */
export async function watchFrames(page: Page) {
  await page.addInitScript(() => {
    const waiting = new Set<number>()
    const request = window.requestAnimationFrame.bind(window)
    const cancel = window.cancelAnimationFrame.bind(window)
    window.requestAnimationFrame = (callback) => {
      const id = request((time) => {
        // Remove this frame only after it runs, so a loop that asks for the next frame never looks idle.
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
    Object.assign(window, { framesWaiting: () => waiting.size, quietChecks: 0 })
  })
}

/**
 * Waits until nothing is moving: fonts are loaded and no animation frame has been requested for
 * three checks in a row. The scene only draws on demand, so this means the camera and players have settled.
 */
export async function settled(page: Page) {
  await page.evaluate(() => Object.assign(window, { quietChecks: 0 }))
  await page.waitForFunction(
    () => {
      const w = window as unknown as { framesWaiting: () => number; quietChecks: number }
      w.quietChecks = w.framesWaiting() === 0 && document.fonts.status === 'loaded' ? w.quietChecks + 1 : 0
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

/** Opens the notebook page and waits for the drawing to finish. */
export async function open(page: Page) {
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
