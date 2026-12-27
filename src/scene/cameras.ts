import { Euler, Quaternion, Vector3 } from 'three'
import type { PlayerState } from '../engine'
import { PANEL_HEIGHT } from '../store'

/**
 * A camera described by what it looks at, instead of where it is. Moving between two of these
 * keeps the players in the picture the whole way.
 */
export interface Pose {
  /** The point in the middle of the picture. */
  focus: Vector3
  /** Direction it faces in radians. 0 is downfield, positive turns toward +x. */
  yaw: number
  /** How far it tilts down. PI / 2 is straight down. */
  pitch: number
  /** Natural log of the distance to the focus, so zooming feels even. */
  zoom: number
  fov: number
}
export interface Screen { width: number; height: number }

/** What must stay visible on the flat page at every screen size. */
const CONTENT = { width: 50, bottom: -12, top: 39 }
/** The camera centres on the player sooner than it arrives. 1 would be at the same time. */
export const FOCUS_FIRST = 1.6
const rad = Math.PI / 180

/** Where the camera sits and how it is turned. */
export function place({ focus, yaw, pitch, zoom }: Pose): { position: Vector3; rotation: Quaternion } {
  const rotation = new Quaternion().setFromEuler(new Euler(-pitch, -yaw, 0, 'YXZ'))
  return { rotation, position: new Vector3(0, 0, Math.exp(zoom)).applyQuaternion(rotation).add(focus) }
}

/** The pose that sits at `position` and looks at `focus`. */
function look(position: Vector3, focus: Vector3, fov: number): Pose {
  const d = focus.clone().sub(position)
  return { focus, yaw: Math.atan2(d.x, -d.z), pitch: Math.atan2(-d.y, Math.hypot(d.x, d.z)), zoom: Math.log(d.length()), fov }
}

/**
 * Straight down, far enough away to fit the content. With `panel`, the content fits in the screen above a panel
 * that many pixels tall, as in Draw mode, where the panel stays up while you work on the page.
 */
export function pagePose({ width, height }: Screen, panel = 0): Pose {
  const fov = 28
  const free = height - panel
  const fits = Math.max(CONTENT.top - CONTENT.bottom, (CONTENT.width * free) / width)
  // Yards per pixel stay the same across the whole screen, so the picture's middle sits half a panel lower.
  const visible = (fits * height) / free
  const middle = (CONTENT.top + CONTENT.bottom) / 2 - ((panel / 2) * fits) / free
  const up = visible / 2 / Math.tan((fov / 2) * rad)
  return { focus: new Vector3(0, 0, -middle), yaw: 0, pitch: Math.PI / 2, zoom: Math.log(up), fov }
}

/** Behind and slightly above a player. `yaw` is the direction he looks. */
export function playerPose({ x, y }: Pick<PlayerState, 'x' | 'y'>, yaw: number, { width, height }: Screen): Pose {
  const tall = height > width
  const [ahead, side] = [new Vector3(Math.sin(yaw), 0, -Math.cos(yaw)), new Vector3(Math.cos(yaw), 0, Math.sin(yaw))]
  const man = new Vector3(x, 0, -y)
  // Slightly to one side, so he doesn't cover what he is looking at.
  const position = man.clone().addScaledVector(ahead, tall ? -6.6 : -7).addScaledVector(side, tall ? 1 : 1.6).setY(tall ? 3.8 : 3.6)
  const target = man.clone().addScaledVector(ahead, 9).addScaledVector(side, tall ? 0.3 : 0.5).setY(tall ? 0.9 : 0.3)
  return look(position, target, tall ? 66 : 48)
}

/** Raised, from the right sideline, wide enough for the whole field width. */
export function sidelinePose({ width, height }: Screen): Pose {
  const fov = 34
  const half = Math.tan((fov / 2) * rad)
  const free = (height - PANEL_HEIGHT) / height
  const away = Math.max(25 / (half * (width / height)), 20 / (half * free))
  const target = new Vector3(0, 0, -13)
  return look(new Vector3(0.74, 0.67, 0).setLength(away + 12).add(target), target, fov)
}
