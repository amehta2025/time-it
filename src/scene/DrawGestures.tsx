import { useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import { Plane, Raycaster, Vector2, Vector3 } from 'three'
import type { Player, Vec } from '../engine'
import { useStore } from '../store'
import { handleNow, MARK_REACH, penReach, pixelsPerYard } from './penHandle'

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
 * - drag from the pen handle at the end of the chosen player's line to draw his next run. The samples are kept exactly
 *   as the finger gave them, in yards, and become the run's stroke when the finger lifts, as one step to undo;
 * - tap empty paper to choose nobody, or, with nobody chosen, to offer adding a player there.
 * Every change goes through the store, whose editor refuses a move that would leave the field.
 */
export function DrawGestures() {
  const camera = useThree((s) => s.camera)
  const canvas = useThree((s) => s.gl.domElement)

  useEffect(() => {
    const ray = new Raycaster()
    const ground = new Plane(new Vector3(0, 1, 0), 0)
    /** The point on the page under the finger, in yards, exactly: no rounding, so a stroke is the raw input. */
    const yards = (e: { clientX: number; clientY: number }): Vec | null => {
      const box = canvas.getBoundingClientRect()
      ray.setFromCamera(new Vector2(((e.clientX - box.left) / box.width) * 2 - 1, -((e.clientY - box.top) / box.height) * 2 + 1), camera)
      const hit = ray.ray.intersectPlane(ground, new Vector3())
      return hit ? { x: hit.x, y: -hit.z } : null
    }
    /** How far a spot on the page is from the finger, on screen, in pixels. */
    const away = (e: PointerEvent, { x, y }: Vec) => {
      const box = canvas.getBoundingClientRect()
      const s = new Vector3(x, 0, -y).project(camera)
      return Math.hypot(box.left + ((s.x + 1) / 2) * box.width - e.clientX, box.top + ((1 - s.y) / 2) * box.height - e.clientY)
    }
    /**
     * What the finger came down on. Inside a player's mark it is always the player. Otherwise the nearer of the chosen
     * player's pen handle and the players' marks, within `TAP` pixels.
     */
    const target = (e: PointerEvent): { pen: boolean; player: Player } | undefined => {
      const { play } = useStore.getState()
      const box = canvas.getBoundingClientRect()
      const marks = play.players.map((p) => ({ pen: false, player: p, d: away(e, p.start) }))
      const inside = marks
        .filter(({ player, d }) => d <= MARK_REACH * pixelsPerYard(camera, box.width, box.height, player.start))
        .sort((a, b) => a.d - b.d)[0]
      if (inside) return inside
      const handle = handleNow(camera, box.width, box.height)
      if (handle) marks.push({ pen: true, player: handle.player, d: away(e, handle.at) })
      return marks.filter(({ d }) => d < TAP).sort((a, b) => a.d - b.d)[0]
    }

    let gesture: { pointer: number; x: number; y: number; id: string | null; grab: Vec | null; moved: boolean } | null = null
    /** A run being drawn with the pen: the finger, and when it came down, for the stroke's times. */
    let inking: { pointer: number; since: number; x: number; y: number; moved: boolean } | null = null
    const drawing = () => useStore.getState().mode === 'draw'
    /** A stroke sample for a pointer event: yards, and seconds since the finger came down. */
    const sample = (e: PointerEvent, since: number): [number, number, number] | null => {
      const at = yards(e)
      return at ? [at.x, at.y, Math.max(0, (e.timeStamp - since) / 1000)] : null
    }

    const press = (e: PointerEvent) => {
      if (!drawing()) return
      // A second finger is not a drag or a stroke: drop whatever the first one started.
      if (gesture || inking) {
        useStore.getState().cancel()
        useStore.getState().penCancel()
        gesture = null
        inking = null
        return
      }
      const hit = target(e)
      if (hit?.pen) {
        const first = sample(e, e.timeStamp)
        if (!first) return
        inking = { pointer: e.pointerId, since: e.timeStamp, x: e.clientX, y: e.clientY, moved: false }
        const box = canvas.getBoundingClientRect()
        const origin = useStore.getState().originOf(hit.player.id)
        const reach = origin ? penReach(pixelsPerYard(camera, box.width, box.height, origin)) : undefined
        useStore.getState().penDown(hit.player.id, first, reach)
        if (e.isTrusted) canvas.setPointerCapture(e.pointerId)
        return
      }
      const player = hit?.player
      const at = yards(e)
      gesture = {
        pointer: e.pointerId, x: e.clientX, y: e.clientY, id: player?.id ?? null,
        grab: player && at ? { x: at.x - player.start.x, y: at.y - player.start.y } : null, moved: false,
      }
      // Keep the drag even if the finger slides off the canvas. A pointer the browser no longer tracks cannot be held.
      if (player && e.isTrusted) canvas.setPointerCapture(e.pointerId)
    }

    const move = (e: PointerEvent) => {
      if (inking && e.pointerId === inking.pointer) {
        if (Math.hypot(e.clientX - inking.x, e.clientY - inking.y) >= STILL) inking.moved = true
        // Every sample the browser has, not only one per event, so fast strokes keep their shape.
        const events = e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]
        const since = inking.since
        const samples = events.map((c) => sample(c, since)).filter((s): s is [number, number, number] => s !== null)
        if (samples.length) useStore.getState().penMove(samples)
        return
      }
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
      if (inking && e.pointerId === inking.pointer) {
        // Where the finger lifts is the last sample, if it moved since the one before.
        const last = sample(e, inking.since)
        const moved = inking.moved || Math.hypot(e.clientX - inking.x, e.clientY - inking.y) >= STILL
        inking = null
        const state = useStore.getState()
        // A touch on the pen that never moved drew nothing: it is a tap on the paper, which lets him go.
        if (!moved) {
          state.penCancel()
          state.choose(null)
          return
        }
        const before = state.pen?.points.at(-1)
        if (last && before && (last[0] !== before[0] || last[1] !== before[1])) state.penMove([last])
        state.penUp()
        return
      }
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
      } else if (id) state.tapPlayer(id)
      else if (!moved) {
        if (state.chosen || state.addAt) state.choose(null)
        else if (at) state.offerAdd({ x: tenth(at.x), y: tenth(at.y) })
      }
    }

    const abandon = (e: PointerEvent) => {
      if (inking && e.pointerId === inking.pointer) {
        inking = null
        useStore.getState().penCancel()
        return
      }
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
