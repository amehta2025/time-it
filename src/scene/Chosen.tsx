import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import type { Mesh } from 'three'
import { useStore } from '../store'
import { pageInk } from './ink'
import { Pen } from './pen'

/** In Draw mode, a loop in the accent around the chosen player's mark on the page, the one use of the accent. */
export function Chosen() {
  const ring = useRef<Mesh>(null)
  const kit = useMemo(() => {
    const pen = new Pen(19)
    pen.circle([0, 0], 1.75, { width: 0.26 })
    const ink = pageInk()
    ink.uniforms.tint.value = 1
    return { geometry: pen.geometry(), ink }
  }, [])

  useFrame(() => {
    const { mode, chosen, play } = useStore.getState()
    const player = mode === 'draw' && chosen ? play.players.find((p) => p.id === chosen) : undefined
    if (!ring.current) return
    ring.current.visible = Boolean(player)
    if (player) ring.current.position.set(player.start.x, 0, -player.start.y)
  })

  return <mesh ref={ring} geometry={kit.geometry} material={kit.ink} renderOrder={-2} frustumCulled={false} visible={false} />
}
