import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { Color, Shape, ShapeGeometry } from 'three'
import type { Play } from '../engine'
import { useStore } from '../store'
import { live, reducedMotion } from './live'
import { drawField, drawPlay } from './drawPage'
import { desk, mist, pageInk } from './ink'
import { paperTexture } from './paper'
import { Pen } from './pen'

/** Page edges in field yards. Tall enough to fill a phone screen. */
const PAGE = { left: -32, right: 29, bottom: -58, top: 72 }
const DRAW_SECONDS = 2.2

function sheet() {
  const s = new Shape()
  s.moveTo(PAGE.left, PAGE.bottom)
  s.lineTo(PAGE.right, PAGE.bottom)
  s.lineTo(PAGE.right, PAGE.top)
  s.lineTo(PAGE.left, PAGE.top)
  s.closePath()
  const g = new ShapeGeometry(s)
  g.rotateX(-Math.PI / 2)
  const p = g.attributes.position
  const uv = g.attributes.uv
  for (let i = 0; i < p.count; i++) {
    uv.setXY(i, (p.getX(i) - PAGE.left) / (PAGE.right - PAGE.left), (-p.getZ(i) - PAGE.bottom) / (PAGE.top - PAGE.bottom))
  }
  return g
}

/** Wire loops down the left side of the notebook. */
function binding() {
  const pen = new Pen(3)
  for (let y = PAGE.bottom + 2; y < PAGE.top; y += 3) {
    pen.circle([PAGE.left + 1.7, y], 0.42, { width: 0.5, shake: 0 })
    pen.line([[PAGE.left + 1.7, y], [PAGE.left - 1.1, y + 0.7]], { width: 0.34, shake: 0.02 })
  }
  return pen
}

/** The routes are inked when the page opens: the line first, then everyone else in the play's order. */
function inkingOrder(play: Play): string[] {
  const offense = play.players.filter((p) => p.team === 'offense')
  return [...offense.filter((p) => p.role === 'OL'), ...offense.filter((p) => p.role !== 'OL')].map((p) => p.id)
}

/** A layer of ink: its triangles, its own material (so it can be faded or tinted alone) and how much there is. */
const layer = (pen: Pen) => ({ geometry: pen.geometry(), ink: pageInk(), length: pen.length })

/** The page itself. In 3D it becomes the field the players stand on. */
export function Notebook() {
  const play = useStore((s) => s.play)
  const invalidate = useThree((s) => s.invalidate)
  const scene = useThree((s) => s.scene)
  // The paper and the yard lines are the same for every play. Only the play's own ink is redrawn when it changes,
  // which in Draw mode is every frame of a drag.
  const page = useMemo(() => {
    const field = drawField()
    return { paper: sheet(), texture: paperTexture(), binding: layer(binding()), field: layer(field.field), beyond: layer(field.beyond) }
  }, [])
  const ink = useMemo(() => {
    const drawing = drawPlay(play)
    return {
      marks: layer(drawing.marks),
      routes: Object.fromEntries(Object.entries(drawing.routes).map(([id, pen]) => [id, layer(pen)])),
      order: inkingOrder(play),
    }
  }, [play])
  const parts = { ...page, ...ink }
  const layers = useMemo(() => [page.binding, page.beyond, page.field, ...Object.values(ink.routes), ink.marks], [page, ink])
  const background = useMemo(() => new Color(), [])
  const started = useRef<number | null>(null)

  useEffect(
    () => () => {
      page.paper.dispose()
      page.texture.dispose()
      for (const part of [page.binding, page.field, page.beyond]) {
        part.geometry.dispose()
        part.ink.dispose()
      }
    },
    [page],
  )
  useEffect(
    () => () => {
      for (const part of [ink.marks, ...Object.values(ink.routes)]) {
        part.geometry.dispose()
        part.ink.dispose()
      }
    },
    [ink],
  )

  useFrame(() => {
    const { rise } = live
    const { selected } = useStore.getState()
    scene.background = background.copy(desk).lerp(mist.paper.value, Math.min(1, rise * 1.6))
    parts.marks.ink.uniforms.fade.value = Math.min(1, rise * 2.2)
    parts.beyond.ink.uniforms.fade.value = 1 - rise

    const now = performance.now() / 1000
    started.current ??= now + 0.35
    const drawn = reducedMotion() ? 1 : Math.min(1, Math.max(0, (now - started.current) / DRAW_SECONDS))
    const total = parts.order.reduce((n, id) => n + parts.routes[id].length, 0)
    let left = drawn * total
    for (const id of parts.order) {
      const { geometry, ink, length } = parts.routes[id]
      geometry.setDrawRange(0, Math.floor(Math.max(0, Math.min(length, left)) / 3) * 3)
      left -= length
      // Page ink is bold. Standing next to it, thinner lines hide less.
      ink.uniforms.slim.value = 1 - rise * 0.6
      ink.uniforms.tint.value = id === selected ? rise : 0
      ink.uniforms.fade.value = id === selected ? 0 : rise * 0.62
    }
    if (drawn < 1) invalidate()
  })

  return (
    <>
      {/* The page underneath, slightly crooked. */}
      <mesh geometry={parts.paper} position={[0.7, 0, 0]} rotation={[0, -0.012, 0]} renderOrder={-30}>
        <meshBasicMaterial color="#e2dac6" depthTest={false} depthWrite={false} />
      </mesh>
      <mesh geometry={parts.paper} renderOrder={-29}>
        <meshBasicMaterial map={parts.texture} depthTest={false} depthWrite={false} />
      </mesh>
      {layers.map(({ geometry, ink }, i) => (
        <mesh key={geometry.uuid} geometry={geometry} material={ink} renderOrder={-28 + i} frustumCulled={false} />
      ))}
    </>
  )
}
