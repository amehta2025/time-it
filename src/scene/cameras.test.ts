import { PerspectiveCamera, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { eventsOf, parsePlay, stateAt } from '../engine'
import { dagger } from '../plays/v1/dagger'
import { PANEL_HEIGHT } from '../store'
import { FOCUS_FIRST, pagePose, place, playerPose, sidelinePose, type Pose, type Screen } from './cameras'

const parsed = parsePlay(dagger)
if (!parsed.ok) throw new Error(JSON.stringify(parsed.problems))
const play = parsed.play
const screens: Screen[] = [{ width: 390, height: 844 }, { width: 1440, height: 900 }]

function onScreen(pose: Pose, { width, height }: Screen, x: number, y: number, up = 0) {
  const c = new PerspectiveCamera(pose.fov, width / height, 0.5, 1000)
  const { position, rotation } = place(pose)
  c.position.copy(position)
  c.quaternion.copy(rotation)
  c.updateMatrixWorld()
  const p = new Vector3(x, up, -y).project(c)
  return { x: ((p.x + 1) / 2) * width, y: ((1 - p.y) / 2) * height, z: p.z }
}

it('the sideline camera shows all 22 players above the panel, the whole play', () => {
  for (const screen of screens) {
    const pose = sidelinePose(screen)
    for (let t = 0; t <= eventsOf(play).end; t += 0.25) {
      for (const [id, s] of Object.entries(stateAt(play, t))) {
        const p = onScreen(pose, screen, s.x, s.y, 1)
        // The scene moves up by half the panel.
        const y = p.y - PANEL_HEIGHT / 2
        expect(p.x > 0 && p.x < screen.width && y > 0 && y < screen.height - PANEL_HEIGHT, `${id} at ${t}s on ${screen.width}px`).toBe(true)
      }
    }
  }
})
it('the page puts downfield at the top and fits everyone', () => {
  for (const screen of screens) {
    const pose = pagePose(screen)
    expect(onScreen(pose, screen, 0, 20).y).toBeLessThan(onScreen(pose, screen, 0, 0).y)
    for (const s of Object.values(stateAt(play, 0))) {
      const p = onScreen(pose, screen, s.x, s.y)
      expect(p.x > 0 && p.x < screen.width && p.y > 0 && p.y < screen.height).toBe(true)
    }
  }
})
it('the player camera sees what he looks at', () => {
  for (const screen of screens) {
    for (const yaw of [0, 1.5, -2.5]) {
      const pose = playerPose({ x: 4, y: 7 }, yaw, screen)
      const p = onScreen(pose, screen, 4 + Math.sin(yaw) * 12, 7 + Math.cos(yaw) * 12, 1)
      expect(Math.abs(p.x - screen.width / 2)).toBeLessThan(screen.width * 0.1)
      expect(p.z).toBeLessThan(1)
    }
  }
})
it('keeps the player in the picture all the way from the page to 3D', () => {
  for (const screen of screens) {
    const from = pagePose(screen)
    for (const { id } of play.players.filter((p) => p.team === 'offense')) {
      const man = stateAt(play, 0)[id]
      const to = playerPose(man, man.looking, screen)
      for (let u = 0; u <= 1; u += 0.05) {
        const mid = (a: number, b: number) => a + (b - a) * u
        const near = 1 - (1 - u) ** FOCUS_FIRST
        const pose: Pose = {
          focus: from.focus.clone().lerp(to.focus, near),
          yaw: mid(from.yaw, to.yaw), pitch: mid(from.pitch, to.pitch), zoom: mid(from.zoom, to.zoom), fov: mid(from.fov, to.fov),
        }
        const p = onScreen(pose, screen, man.x, man.y, u)
        const y = p.y - (PANEL_HEIGHT / 2) * u
        const inside = p.x > 0 && p.x < screen.width && y > 0 && y < screen.height - PANEL_HEIGHT * u
        expect(inside, `${id} at ${u.toFixed(2)} on ${screen.width}px: ${p.x.toFixed(0)}, ${y.toFixed(0)}`).toBe(true)
      }
    }
  }
})
