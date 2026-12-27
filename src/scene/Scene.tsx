import { Canvas } from '@react-three/fiber'
import { useStore } from '../store'
import { Chosen } from './Chosen'
import { Director } from './Director'
import { DrawGestures } from './DrawGestures'
import { Notebook } from './Notebook'
import { PenMarks } from './PenMarks'
import { Players } from './Players'

export function Scene() {
  const flat = useStore((s) => s.view === 'page')
  const name = useStore((s) => s.play.name)
  return (
    <Canvas
      flat
      dpr={[1, 2]}
      frameloop="demand"
      camera={{ fov: 28, near: 0.5, far: 900 }}
      role="img"
      aria-label={flat ? `A page from a coach's notebook showing the play ${name}. Pick a player to see his job.` : 'The play in 3D.'}
    >
      <Director />
      <Notebook />
      <Players />
      <Chosen />
      <PenMarks />
      <DrawGestures />
    </Canvas>
  )
}
