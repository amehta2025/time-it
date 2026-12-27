import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { type PerspectiveCamera, Vector3 } from 'three'
import { stateAt } from '../engine'
import { DRAW_PANEL_HEIGHT, PANEL_HEIGHT, useStore } from '../store'
import { FOCUS_FIRST, pagePose, place, playerPose, sidelinePose, type Pose } from './cameras'
import { mist } from './ink'
import { live, reducedMotion } from './live'

/** How quickly the camera settles. Higher is faster. */
const PULL = 4.6
/** How quickly the camera swings to where the player looks. Slower than his head, to stay comfortable. */
const SWING = 3.2
/** A tap has to land this close to a player, in pixels. */
const TAP = 44

/** One step of a spring that never overshoots. Works from any position and speed, so it can be interrupted. */
function settle(value: number, speed: number, dt: number, pull = PULL): [number, number] {
  const k = speed + pull * value
  const e = Math.exp(-pull * dt)
  return [(value + k * dt) * e, (speed - pull * k * dt) * e]
}

const PARTS = ['x', 'y', 'z', 'yaw', 'pitch', 'zoom', 'fov'] as const
type Parts = Record<(typeof PARTS)[number], number>
const zero = (): Parts => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, zoom: 0, fov: 0 })
const split = ({ focus, ...rest }: Pose): Parts => ({ x: focus.x, y: focus.y, z: focus.z, ...rest })
const around = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))

/**
 * Runs the clock and the camera.
 *
 * The camera is always "where it should be" plus a gap that shrinks to nothing. When the view changes,
 * the gap becomes whatever keeps the camera exactly where it was, so it never jumps, even mid-move.
 */
export function Director() {
  const camera = useThree((s) => s.camera) as PerspectiveCamera
  const size = useThree((s) => s.size)
  const invalidate = useThree((s) => s.invalidate)
  const canvas = useThree((s) => s.gl.domElement)
  const r = useRef({
    shot: '',
    lastT: 0,
    yaw: 0,
    /** Where the camera is now, its gap to the goal, and how fast that gap is changing. */
    now: zero(),
    gap: zero(),
    speed: zero(),
    riseSpeed: 0,
  })

  useEffect(() => useStore.subscribe(() => invalidate()), [invalidate])

  // Tapping picks the closest player on screen, which is easier than hitting a small circle.
  useEffect(() => {
    let down: { x: number; y: number } | null = null
    const spots = () => {
      const { play, t } = useStore.getState()
      const everyone = stateAt(play, t)
      const box = canvas.getBoundingClientRect()
      return play.players.map(({ id }) => {
        const p = new Vector3(everyone[id].x, live.rise, -everyone[id].y).project(camera)
        return { id, x: box.left + ((p.x + 1) / 2) * box.width, y: box.top + ((1 - p.y) / 2) * box.height, ahead: p.z < 1 }
      })
    }
    const nearest = (e: PointerEvent) =>
      spots()
        .filter((s) => s.ahead)
        .map((s) => ({ id: s.id, d: Math.hypot(s.x - e.clientX, s.y - e.clientY) }))
        .filter((s) => s.d < TAP)
        .sort((a, b) => a.d - b.d)[0]
    // Draw mode has its own gestures (DrawGestures). These are Watch's.
    const press = (e: PointerEvent) => (down = useStore.getState().mode === 'watch' ? { x: e.clientX, y: e.clientY } : null)
    const release = (e: PointerEvent) => {
      const hit = down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 10 && nearest(e)
      down = null
      if (hit) useStore.getState().select(hit.id)
    }
    const hover = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && useStore.getState().mode === 'watch') canvas.style.cursor = nearest(e) ? 'pointer' : ''
    }
    canvas.addEventListener('pointerdown', press)
    canvas.addEventListener('pointerup', release)
    canvas.addEventListener('pointermove', hover)
    return () => {
      canvas.removeEventListener('pointerdown', press)
      canvas.removeEventListener('pointerup', release)
      canvas.removeEventListener('pointermove', hover)
    }
  }, [camera, canvas])

  useFrame((_, delta) => {
    // The first frame after a rest reports the whole rest, so cap it.
    const dt = Math.min(delta, 1 / 20)
    const s = r.current
    useStore.getState().tick(dt)
    const { play, view, selected, t, clock, mode } = useStore.getState()

    const man = stateAt(play, t)[selected]
    const shot = `${mode} ${view} ${view === 'player' ? selected : ''} ${size.width}x${size.height}`
    const first = s.shot === ''
    const changed = shot !== s.shot
    const skipped = Math.abs(t - s.lastT) > 0.3
    if (view !== 'player') s.yaw = 0
    else if (changed || skipped) s.yaw = man.looking
    else s.yaw += around(man.looking - s.yaw) * (1 - Math.exp(-SWING * dt))
    // In Draw mode the page fits above the panel, which stays up.
    const goal: Pose = view === 'page' ? pagePose(size, mode === 'draw' ? DRAW_PANEL_HEIGHT : 0) : view === 'sideline' ? sidelinePose(size) : playerPose(man, s.yaw, size)

    const still = first || (changed && reducedMotion())
    const aim = split(goal)
    if (still) {
      s.gap = zero()
      s.speed = zero()
      if (!first) canvas.animate([{ opacity: 0 }, { opacity: 1 }], 350)
    } else if (changed || skipped) {
      for (const k of PARTS) s.gap[k] = s.now[k] - aim[k]
      s.gap.yaw = around(s.gap.yaw)
    }
    s.shot = shot
    s.lastT = t
    for (const k of PARTS) {
      // The focus moves first, so the player is in the picture before the camera arrives.
      const pull = k === 'x' || k === 'y' || k === 'z' ? PULL * FOCUS_FIRST : PULL
      ;[s.gap[k], s.speed[k]] = settle(s.gap[k], s.speed[k], dt, pull)
      s.now[k] = aim[k] + s.gap[k]
    }
    const up = view === 'page' ? 0 : 1
    if (still) live.rise = up
    else {
      const [gap, speed] = settle(live.rise - up, s.riseSpeed, dt)
      live.rise = Math.abs(gap) < 1e-3 ? up : up + gap
      s.riseSpeed = speed
    }

    const { x, y, z, ...rest } = s.now
    const { position, rotation } = place({ focus: new Vector3(x, y, z), ...rest })
    camera.position.copy(position)
    camera.quaternion.copy(rotation)
    camera.fov = rest.fov
    // Slide the picture up to make room for the panel.
    camera.setViewOffset(size.width, size.height, 0, (PANEL_HEIGHT / 2) * live.rise, size.width, size.height)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    mist.near.value = 34 + camera.position.y * 1.6
    mist.far.value = 85 + camera.position.y * 3

    const turning = view === 'player' && Math.abs(Math.sin((man.looking - s.yaw) / 2)) > 1e-3
    if (clock !== 'stopped' || turning || live.rise !== up || PARTS.some((k) => Math.abs(s.gap[k]) > 1e-3)) invalidate()
  }, -1)
  return null
}
