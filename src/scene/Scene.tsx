import { Canvas } from '@react-three/fiber'
import { Notebook } from './Notebook'

export function Scene() {
  return (
    <Canvas
      flat
      dpr={[1, 2]}
      frameloop="demand"
      camera={{ fov: 28, near: 1, far: 600 }}
      role="img"
      aria-label="A hand-drawn page from a coach's notebook showing the play Dagger against a Cover 3 defense."
    >
      <Notebook />
    </Canvas>
  )
}
