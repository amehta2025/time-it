import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import type { Mesh } from 'three'
import { useStore } from '../store'
import { pageInk } from './ink'
import { Pen as Ink } from './pen'
import { penHandle, wetPoints } from './penHandle'

/**
 * In Draw mode: the pen handle at the end of the chosen player's line, in the accent (it is his), and the ink of a
 * run while it is being drawn, which follows the finger exactly. The stored stroke is the raw samples, not this ink.
 */
export function PenMarks() {
  const handle = useRef<Mesh>(null)
  const kit = useMemo(() => {
    // A pen nib pointing down at the page: its outline and the slit up from the tip.
    const pen = new Ink(29)
    pen.line([[0, -1], [0.6, 0.1], [0.38, 1], [-0.38, 1], [-0.6, 0.1], [0, -1]], { width: 0.2, shake: 0.02 })
    pen.line([[0, -1], [0, 0.15]], { width: 0.16, shake: 0.01 })
    pen.circle([0, 0.25], 0.12, { width: 0.14, shake: 0 })
    const ink = pageInk()
    ink.uniforms.tint.value = 1
    return { geometry: pen.geometry(), ink, wet: pageInk() }
  }, [])

  // The wet ink is rebuilt as samples arrive. Only the line itself, a few hundred points at most per second.
  // Shown moved by the pen's shift, so it starts at the end of his line, as the run will.
  const drawing = useStore((s) => s.pen)
  const wet = useMemo(() => {
    if (!drawing || drawing.points.length < 2) return null
    const { points, shift } = drawing
    const pen = new Ink(31)
    pen.line(wetPoints(points, shift), { width: 0.3, shake: 0 })
    return pen.geometry()
  }, [drawing])
  useEffect(() => () => wet?.dispose(), [wet])

  useFrame(() => {
    const { mode, chosen, play, pen } = useStore.getState()
    const player = mode === 'draw' && chosen && !pen ? play.players.find((p) => p.id === chosen) : undefined
    if (!handle.current) return
    handle.current.visible = Boolean(player)
    if (!player) return
    const at = penHandle(player)
    handle.current.position.set(at.x, 0, -at.y)
  })

  return (
    <>
      <mesh ref={handle} geometry={kit.geometry} material={kit.ink} renderOrder={-2} frustumCulled={false} visible={false} />
      {wet && <mesh geometry={wet} material={kit.wet} renderOrder={-2} frustumCulled={false} />}
    </>
  )
}
