import { expect, it } from 'vitest'
import { HANDLE_GAP, HANDLE_PIXELS, PEN_SLACK } from './engine/stroke/fixtures/format'
import { pagePose } from './scene/cameras'
import * as draw from './scene/penHandle'
import { DRAW_PANEL_HEIGHT } from './store'
import { content, layout, panelHeight, sequence } from './ui/capture/session'

it('uses the same pen spacing and touch reach as Draw', () => {
  expect(HANDLE_GAP).toBe(draw.HANDLE_GAP)
  expect(HANDLE_PIXELS).toBe(draw.HANDLE_PIXELS)
  expect(PEN_SLACK).toBe(draw.PEN_SLACK)
  expect(panelHeight).toBe(DRAW_PANEL_HEIGHT)
})

// CONTENT is private. Recover its width, top and bottom from the camera's
// actual projection, once width-limited and once height-limited.
it.each([[390, 844], [390, 600], [1280, 800]])('matches Draw projection at %i x %i', (width, height) => {
  const pose = pagePose({ width, height }, DRAW_PANEL_HEIGHT)
  const visible = 2 * Math.exp(pose.zoom) * Math.tan(pose.fov * Math.PI / 360)
  const scale = height / visible
  const free = height - panelHeight
  const capture = layout(width, free, sequence[0])
  expect(capture.scale).toBeCloseTo(scale, 9)
  expect(capture.reach).toBeCloseTo(draw.penReach(scale), 9)
  const top = -pose.focus.z + visible / 2
  if (width === 390 && height === 844) expect(width / scale).toBeCloseTo(content.width, 9)
  else {
    expect(top).toBeCloseTo(content.top, 9)
    expect(top - free / scale).toBeCloseTo(content.bottom, 9)
  }
  expect(capture.mark.y).toBeCloseTo((top - sequence[0].origin.y) * scale, 9)
})
