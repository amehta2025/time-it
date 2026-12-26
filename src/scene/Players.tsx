import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { BoxGeometry, type BufferGeometry, CapsuleGeometry, type Group, LatheGeometry, MathUtils, type Mesh, SphereGeometry, Vector2, Vector3 } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { ballAt, stateAt, type Player } from '../engine'
import { useStore } from '../store'
import { live } from './live'
import { ACCENT, hatched, INK, outline, pageInk } from './ink'
import { write } from './lettering'
import { PAPER_COLOR } from './paper'
import { Pen, type Point } from './pen'

const HEAD = 1.72

/** A body like a board-game piece, with wide shoulders. Everyone faces -z, which is downfield. */
function bodyShape(): BufferGeometry {
  const profile = [[0.001, 0], [0.33, 0], [0.35, 0.06], [0.27, 0.35], [0.24, 0.85], [0.3, 1.15], [0.27, 1.38], [0.12, 1.5], [0.001, 1.52]]
  const body = new LatheGeometry(profile.map(([x, y]) => new Vector2(x, y)), 20)
  const shoulders = new SphereGeometry(1, 20, 12).scale(0.6, 0.23, 0.31).translate(0, 1.29, 0)
  return mergeGeometries([body, shoulders])
}

/** Two arms reaching forward. Only players who are blocking put them up. */
function armShape(): BufferGeometry {
  const arm = (side: number) => new CapsuleGeometry(0.085, 0.42, 4, 10).rotateX(Math.PI / 2).rotateY(side * 0.22).translate(side * 0.36, 1.24, -0.42)
  return mergeGeometries([arm(-1), arm(1)])
}

/** The bars on the front of the helmet, so you can always tell where he looks. */
function visorShape(): BufferGeometry {
  return mergeGeometries([
    new BoxGeometry(0.4, 0.07, 0.14).translate(0, 0.02, -0.26),
    new BoxGeometry(0.34, 0.06, 0.14).translate(0, -0.11, -0.25),
    new BoxGeometry(0.06, 0.2, 0.1).translate(0, -0.05, -0.31),
  ])
}

/** A few quick pen strokes under each player, so he stands on the page instead of floating. */
function shadowShape(): BufferGeometry {
  const pen = new Pen(5)
  const zigzag: Point[] = []
  for (let i = 0; i <= 9; i++) {
    const y = -0.42 + i * 0.09
    const half = Math.sqrt(Math.max(0, 0.45 ** 2 - y ** 2)) * 1.5
    zigzag.push([0.3 + (i % 2 ? half : -half), y - 0.08])
  }
  pen.line(zigzag, { width: 0.05, shake: 0.02, fade: 0.35 })
  return pen.geometry()
}

function letterShape(label: string): BufferGeometry {
  const pen = new Pen(9)
  write(pen, label, [0, 0], { size: 1, align: 'center', shake: 0.01, width: 0.15 })
  return pen.geometry().rotateX(Math.PI / 2)
}

/** Players who carry a letter over their heads in 3D: the ones lettered on the page, everyone on offense but the line. */
const lettered = (p: Player) => p.team === 'offense' && p.role !== 'OL'

interface Piece { group: Group | null; body: Group | null; head: Group | null; arms: Group | null; letter: Mesh | null }

/** Every player in the play, and the ball. Every position comes from the engine. */
export function Players() {
  const play = useStore((s) => s.play)
  const selected = useStore((s) => s.selected)
  const camera = useThree((s) => s.camera)
  const pieces = useRef<Record<string, Piece>>({})
  const ball = useRef<Group>(null)
  const ring = useRef<Mesh>(null)
  const all = useRef<Group>(null)

  const kit = useMemo(() => {
    const loop = new Pen(13)
    loop.circle([0, 0], 1.05, { width: 0.13 })
    const [ringInk, letterInk] = [pageInk(), pageInk()]
    ringInk.uniforms.tint.value = 1
    letterInk.depthTest = true
    return {
      body: bodyShape(),
      head: new SphereGeometry(0.27, 20, 16).scale(1, 1.02, 1.08),
      visor: visorShape(),
      arms: armShape(),
      shadow: shadowShape(),
      ring: loop.geometry(),
      ball: new SphereGeometry(1, 16, 10).scale(0.17, 0.17, 0.3),

      light: hatched(PAPER_COLOR),
      dark: hatched('#4b4740'),
      accent: hatched(ACCENT),
      ink: hatched(INK),
      outline: outline(),
      flat: pageInk(),
      ringInk,
      letterInk,
    }
  }, [])
  const letters = useMemo(() => Object.fromEntries(play.players.filter(lettered).map((p) => [p.id, letterShape(p.label)])), [play])
  useEffect(() => () => Object.values(letters).forEach((g) => g.dispose()), [letters])

  useFrame(() => {
    const { t, play: now, selected: who } = useStore.getState()
    const { rise } = live
    if (!all.current) return
    all.current.visible = rise > 0.02
    if (!all.current.visible) return
    const everyone = stateAt(now, t)
    // From far above, real-size players would be specks, so draw them bigger.
    const size = 1 + 0.9 * Math.min(1, Math.max(0, (camera.position.y - 12) / 45))
    kit.flat.uniforms.fade.value = 1 - rise
    kit.ringInk.uniforms.fade.value = 1 - rise
    for (const { id } of now.players) {
      const piece = pieces.current[id]
      const s = everyone[id]
      if (!piece?.group || !piece.body || !piece.head) continue
      piece.group.position.set(s.x, 0, -s.y)
      piece.group.scale.setScalar(size)
      // Pieces grow up out of their marks on the page.
      const near = Math.hypot(camera.position.x - s.x, camera.position.z + s.y)
      // Anyone about to block the camera sinks back into the page.
      const tall = id === who ? rise : rise * MathUtils.smoothstep(near, 3.2, 5.6)
      piece.body.visible = tall > 0.02
      piece.body.scale.set(1.12, 1.12 * Math.max(0.01, tall), 1.12)
      piece.body.rotation.set(0, -s.facing, 0)
      // Runners and blockers lean forward. Only the pose changes, never the position.
      piece.body.rotateX(-0.2 * Math.min(1, s.speed / 8) - 0.24 * s.push)
      if (piece.arms) {
        piece.arms.visible = s.push > 0.05
        piece.arms.scale.set(1, 1, Math.max(0.05, s.push))
      }
      piece.head.rotation.y = -(s.looking - s.facing)
      if (piece.letter) {
        const far = camera.position.distanceTo(piece.group.position)
        // Right next to the camera a letter would fill the screen.
        const room = MathUtils.smoothstep(far, 6.5, 9)
        piece.letter.visible = id !== who && rise > 0.6 && room > 0.02
        piece.letter.quaternion.copy(camera.quaternion)
        piece.letter.scale.setScalar(room * Math.max(0.55, Math.min(2.2, far * 0.034)) / size)
      }
    }
    const man = everyone[who]
    ring.current?.position.set(man.x, 0, -man.y)

    if (ball.current) {
      const b = ballAt(now, t)
      const place = ball.current.position
      if (b.holder) {
        const h = everyone[b.holder]
        const turn = h.facing + 0.6
        place.set(b.x + Math.sin(turn) * 0.42, b.height * rise * 0.85, -(b.y + Math.cos(turn) * 0.42))
        ball.current.rotation.set(0.3, -h.facing, 0)
      } else {
        place.set(b.x, Math.max(0.17, b.height) * rise, -b.y)
        // In flight it points the way it travels. Lying on the field it lies flat.
        const next = ballAt(now, t + 0.02)
        if (next.holder === null && Math.hypot(next.x - b.x, next.y - b.y) > 1e-4) ball.current.lookAt(new Vector3(next.x, next.height * rise, -next.y))
        else ball.current.rotation.set(0, 0, 0)
      }
      ball.current.scale.setScalar(1.15 * rise * size)
    }
  })

  const track = (id: string) => (pieces.current[id] ??= { group: null, body: null, head: null, arms: null, letter: null })
  return (
    <group ref={all} visible={false} key={play.id}>
      <mesh ref={ring} geometry={kit.ring} material={kit.ringInk} renderOrder={-5} frustumCulled={false} />
      {play.players.map(({ id, team }) => {
        const defender = team === 'defense'
        const skin = id === selected ? kit.accent : defender ? kit.dark : kit.light
        return (
          <group key={id} ref={(g) => void (track(id).group = g)}>
            <mesh geometry={kit.shadow} material={kit.flat} renderOrder={-4} />
            <group ref={(g) => void (track(id).body = g)}>
              <mesh geometry={kit.body} material={skin} />
              <mesh geometry={kit.body} material={kit.outline} />
              <group visible={false} ref={(g) => void (track(id).arms = g)}>
                <mesh geometry={kit.arms} material={skin} />
                <mesh geometry={kit.arms} material={kit.outline} />
              </group>
              <group position={[0, HEAD, 0]} ref={(g) => void (track(id).head = g)}>
                <mesh geometry={kit.head} material={skin} />
                <mesh geometry={kit.head} material={kit.outline} />
                <mesh geometry={kit.visor} material={defender ? kit.light : kit.ink} />
              </group>
            </group>
            {letters[id] && (
              <mesh ref={(m) => void (track(id).letter = m)} geometry={letters[id]} material={kit.letterInk} position={[0, 2.55, 0]} />
            )}
          </group>
        )
      })}
      <group ref={ball}>
        <mesh geometry={kit.ball} material={kit.ink} />
        <mesh geometry={kit.ball} material={kit.outline} />
      </group>
    </group>
  )
}
