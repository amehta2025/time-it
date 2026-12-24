import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { DoubleSide, type PerspectiveCamera, Shape, ShapeGeometry } from 'three'
import { drawDagger } from './drawDagger'
import { DESK_COLOR, paperTexture } from './paper'
import { Pen } from './pen'

/** Page edges in field yards. Tall enough to fill a phone screen. */
const PAGE = { left: -32, right: 29, bottom: -58, top: 72 }
/** What must stay visible at every screen size: the play, the title and the notes. */
const CONTENT = { width: 49, bottom: -28, top: 41 }
const DRAW_SECONDS = 2.2

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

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
  return pen.geometry()
}

/** Straight down, far enough away to fit the content on any screen. */
function PageCamera() {
  const camera = useThree((s) => s.camera) as PerspectiveCamera
  const size = useThree((s) => s.size)
  const invalidate = useThree((s) => s.invalidate)
  useEffect(() => {
    const height = CONTENT.top - CONTENT.bottom
    const visible = Math.max(height, (CONTENT.width * size.height) / size.width)
    const middle = (CONTENT.top + CONTENT.bottom) / 2
    camera.up.set(0, 0, -1)
    camera.position.set(0, visible / 2 / Math.tan((camera.fov * Math.PI) / 360), -middle)
    camera.lookAt(0, 0, -middle)
    camera.updateProjectionMatrix()
    invalidate()
  }, [camera, size, invalidate])
  return null
}

export function Notebook() {
  const invalidate = useThree((s) => s.invalidate)
  const parts = useMemo(() => {
    const { page, play } = drawDagger()
    return { paper: sheet(), texture: paperTexture(), binding: binding(), page: page.geometry(), play: play.geometry(), length: play.length }
  }, [])
  const started = useRef<number | null>(null)

  useEffect(() => {
    const { length: _length, ...owned } = parts
    return () => Object.values(owned).forEach((part) => part.dispose())
  }, [parts])

  // The routes are inked in order when the page opens.
  useFrame(() => {
    const now = performance.now() / 1000
    started.current ??= now + 0.35
    const t = reducedMotion() ? 1 : Math.min(1, Math.max(0, (now - started.current) / DRAW_SECONDS))
    parts.play.setDrawRange(0, Math.floor((parts.length * t) / 3) * 3)
    if (t < 1) invalidate()
  })

  return (
    <>
      <color attach="background" args={[DESK_COLOR]} />
      <PageCamera />
      {/* The page underneath, slightly crooked. */}
      <mesh geometry={parts.paper} position={[0.7, -0.4, 0]} rotation={[0, -0.012, 0]}>
        <meshBasicMaterial color="#e2dac6" />
      </mesh>
      <mesh geometry={parts.paper}>
        <meshBasicMaterial map={parts.texture} />
      </mesh>
      {[parts.binding, parts.page, parts.play].map((geometry, i) => (
        <mesh key={geometry.uuid} geometry={geometry} position={[0, 0.02 + i * 0.01, 0]} frustumCulled={false}>
          <meshBasicMaterial vertexColors side={DoubleSide} />
        </mesh>
      ))}
    </>
  )
}
