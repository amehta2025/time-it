import { useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import { Plane, Raycaster, Vector2, Vector3 } from 'three'
import type { Vec } from '../engine'
import { useStore } from '../store'

/** A tap has to land this close to a player, in pixels. */
const TAP = 44
/** A finger that moves less than this, in pixels, is a tap, not a drag. */
const STILL = 10
/** Positions are kept to a tenth of a yard: finer than a finger, and tidy in a saved play. */
const tenth = (v: number) => Math.round(v * 10) / 10

/**
 * Draw mode's gestures on the page (spec §10):
 * - tap a player to choose him;
 * - drag a player to move where he lines up, his routes with him. The page shows a draft while the finger moves
 *   and the move is committed once, on release, as one step to undo;
 * - tap empty paper to choose nobody, or, with nobody chosen, to offer adding a player there.
 * Every change goes through the store, whose editor refuses a move that would leave the field.
 */
export function DrawGestures() {
  const camera = useThree((s) => s.camera)
  const canvas = useThree((s) => s.gl.domElement)

  useEffect(() => {
    const ray = new Raycaster()
    const ground = new Plane(new Vector3(0, 1, 0), 0)
    /** The point on the page under the finger, in yards. */
    const yards = (e: PointerEvent): Vec | null => {
      const box = canvas.getBoundingClientRect()
      ray.setFromCamera(new Vector2(((e.clientX - box.left) / box.width) * 2 - 1, -((e.clientY - box.top) / box.height) * 2 + 1), camera)
      const hit = ray.ray.intersectPlane(ground, new Vector3())
      return hit ? { x: hit.x, y: -hit.z } : null
    }
    /** The player whose mark is closest to the finger, on screen. */
    const nearest = (e: PointerEvent) => {
      const box = canvas.getBoundingClientRect()
      return useStore.getState().play.players
        .map((p) => {
          const s = new Vector3(p.start.x, 0, -p.start.y).project(camera)
          const d = Math.hypot(box.left + ((s.x + 1) / 2) * box.width - e.clientX, box.top + ((1 - s.y) / 2) * box.height - e.clientY)
          return { p, d }
        })
        .filter(({ d }) => d < TAP)
        .sort((a, b) => a.d - b.d)[0]?.p
    }

    let gesture: { pointer: number; x: number; y: number; id: string | null; grab: Vec | null; moved: boolean } | null = null
    const drawing = () => useStore.getState().mode === 'draw'

    const press = (e: PointerEvent) => {
      if (!drawing()) return
      // A second finger is not a drag: drop whatever the first one started.
      if (gesture) {
        useStore.getState().cancel()
        gesture = null
        return
      }
      const player = nearest(e)
      const at = yards(e)
      gesture = {
        pointer: e.pointerId, x: e.clientX, y: e.clientY, id: player?.id ?? null,
        grab: player && at ? { x: at.x - player.start.x, y: at.y - player.start.y } : null, moved: false,
      }
      // Keep the drag even if the finger slides off the canvas. A pointer the browser no longer tracks cannot be held.
      if (player && e.isTrusted) canvas.setPointerCapture(e.pointerId)
    }

    const move = (e: PointerEvent) => {
      if (!gesture || e.pointerId !== gesture.pointer) return
      if (!gesture.moved && Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y) < STILL) return
      gesture.moved = true
      const at = yards(e)
      if (!gesture.id || !gesture.grab || !at) return
      // Several moves can arrive in one frame. Only the last one is drawn, once per frame.
      const id = gesture.id
      if (frame === null) frame = requestAnimationFrame(() => {
        frame = null
        if (gesture?.id === id && pending) useStore.getState().drag(id, pending)
      })
      pending = placed(at, gesture.grab)
    }
    let frame: number | null = null
    let pending: Vec | null = null
    /** Where the player goes for the finger at `at`: he keeps the offset he was grabbed by, to a tenth of a yard. */
    const placed = (at: Vec, grab: Vec): Vec => ({ x: tenth(at.x - grab.x), y: tenth(at.y - grab.y) })

    const release = (e: PointerEvent) => {
      if (!gesture || e.pointerId !== gesture.pointer) return
      const { id, moved, grab } = gesture
      gesture = null
      if (frame !== null) cancelAnimationFrame(frame)
      frame = null
      pending = null
      const state = useStore.getState()
      const at = yards(e)
      if (id && moved) {
        // Where the finger let go decides, checked against the committed play. If it does not fit, nothing moves,
        // the draft goes, and the panel says why.
        if (at && grab) state.drop(id, placed(at, grab))
        else state.cancel()
      } else if (id) state.choose(id)
      else if (!moved) {
        if (state.chosen || state.addAt) state.choose(null)
        else if (at) state.offerAdd({ x: tenth(at.x), y: tenth(at.y) })
      }
    }

    const abandon = (e: PointerEvent) => {
      if (!gesture || e.pointerId !== gesture.pointer) return
      gesture = null
      pending = null
      useStore.getState().cancel()
    }

    // In Draw mode the page takes every touch, so a drag moves a player instead of scrolling the browser.
    const touch = () => void (canvas.style.touchAction = drawing() ? 'none' : '')
    touch()
    const stop = useStore.subscribe(touch)
    canvas.addEventListener('pointerdown', press)
    canvas.addEventListener('pointermove', move)
    canvas.addEventListener('pointerup', release)
    canvas.addEventListener('pointercancel', abandon)
    return () => {
      stop()
      canvas.removeEventListener('pointerdown', press)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', release)
      canvas.removeEventListener('pointercancel', abandon)
    }
  }, [camera, canvas])

  return null
}
