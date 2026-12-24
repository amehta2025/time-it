import { describe, expect, it } from 'vitest'
import { ballAt, DEFENDER_IDS, eventsOf, parsePlay, pathOf, PLAYER_IDS, stateAt, type AnyPlayerId } from '..'
import { counter } from '../../../plays/counter'
import { dagger } from '../../../plays/dagger'
import { mesh } from '../../../plays/mesh'
import { BODIES, DEFENSE, OFFENSE } from './alignment'

const play = parsePlay(dagger)
const events = eventsOf(play)
const everyone: AnyPlayerId[] = [...PLAYER_IDS, ...DEFENDER_IDS]
const times = Array.from({ length: Math.floor(events.end * 60) }, (_, i) => i / 60)
const gap = (t: number, a: AnyPlayerId, b: AnyPlayerId) => {
  const s = stateAt(play, t)
  return Math.hypot(s[a].x - s[b].x, s[a].y - s[b].y)
}

describe('everyone', () => {
  it('starts where he lines up, and waits there before the snap', () => {
    const spots = { ...OFFENSE['gun-doubles'], ...DEFENSE['cover-3'] }
    for (const t of [-1, 0]) for (const id of everyone) expect(stateAt(play, t)[id], id).toMatchObject({ ...spots[id], speed: 0 })
  })
  it('never passes his top speed or jumps between frames', () => {
    for (const id of everyone) {
      for (const t of times) {
        const [a, b] = [stateAt(play, t)[id], stateAt(play, t + 1 / 60)[id]]
        expect(Math.hypot(b.x - a.x, b.y - a.y) * 60, `${id} at ${t.toFixed(2)}`).toBeLessThan(BODIES[id].top * 1.03)
      }
    }
  })
  it('never snaps his body or head around in one frame', () => {
    for (const id of everyone) {
      for (const t of times) {
        const [a, b] = [stateAt(play, t)[id], stateAt(play, t + 1 / 60)[id]]
        for (const key of ['facing', 'looking'] as const) {
          expect(Math.abs(Math.sin((b[key] - a[key]) / 2)), `${id} ${key} at ${t.toFixed(2)}`).toBeLessThan(0.11)
        }
      }
    }
  })
  it('gives the same answer for the same play and time', () => {
    expect(stateAt(parsePlay(dagger), 1.234)).toEqual(stateAt(play, 1.234))
  })
})

describe('X on the dig', () => {
  const x = times.map((t) => ({ t, ...stateAt(play, t).X }))
  it('runs straight, then cuts inside at 15 yards', () => {
    expect(x.filter((s) => s.y < 13).every((s) => Math.abs(s.x + 20) < 0.05)).toBe(true)
    const cut = x.find((s) => s.x > -19)!
    expect(cut.y).toBeGreaterThan(14)
    expect(cut.y).toBeLessThan(15.6)
    expect(stateAt(play, events.catch).X.x).toBeGreaterThan(-15)
  })
  it('slows into the cut and speeds up out of it', () => {
    const speed = (t: number) => stateAt(play, t).X.speed
    const slowest = Math.min(...x.filter((s) => Math.abs(s.t - events.cut) < 0.3).map((s) => s.speed))
    expect(slowest).toBeLessThan(5)
    expect(speed(events.cut - 0.6)).toBeGreaterThan(slowest + 2)
    expect(speed(events.cut + 0.7)).toBeGreaterThan(slowest + 2)
  })
  it('turns his head before his body', () => {
    const first = (key: 'facing' | 'looking') => x.find((s) => Math.abs(s[key]) > 0.5)!.t
    expect(first('facing') - first('looking')).toBeGreaterThan(0.1)
  })
  it('watches the ball while it is coming', () => {
    const t = events.catch - 0.3
    const [me, ball] = [stateAt(play, t).X, ballAt(play, t)]
    expect(Math.abs(me.looking - Math.atan2(ball.x - me.x, ball.y - me.y))).toBeLessThan(0.3)
  })
})

describe('why Dagger works', () => {
  it('H drags the deep safety away from the middle', () => {
    const before = stateAt(play, 1).FS.x
    expect(stateAt(play, events.throw + 0.3).FS.x).toBeLessThan(before - 4)
  })
  it('the throw goes to X, around the time he cuts', () => {
    expect(events.target).toBe('X')
    expect(Math.abs(events.throw - events.cut)).toBeLessThan(0.4)
  })
  it('X is open when the ball leaves', () => {
    expect(Math.min(...DEFENDER_IDS.map((id) => gap(events.throw, 'X', id)))).toBeGreaterThan(3)
  })
  it('nobody reaches the quarterback first', () => {
    for (const id of DEFENDER_IDS) expect(gap(events.throw, 'QB', id), id).toBeGreaterThan(1.5)
  })
})

describe('the line', () => {
  const line = { LT: 'LE', LG: 'LDT', C: 'LDT', RG: 'RDT', RT: 'RE' } as const
  const blockers = Object.keys(line) as (keyof typeof line)[]
  it('stays between the rushers and the quarterback until the throw', () => {
    for (let t = 1.2; t < events.throw; t += 0.1) {
      for (const id of blockers) {
        const at = `${id} at ${t.toFixed(1)}`
        expect(gap(t, id, line[id]), at).toBeLessThan(1.6)
        expect(gap(t, id, 'QB'), at).toBeLessThan(gap(t, line[id], 'QB'))
        expect(stateAt(play, t)[id].push, at).toBeGreaterThan(0.5)
      }
    }
  })
  it('keeps working instead of standing still', () => {
    for (const id of blockers) {
      let moved = 0
      for (let t = 1.2; t < events.catch; t += 0.05) {
        const [a, b] = [stateAt(play, t)[id], stateAt(play, t + 0.05)[id]]
        moved += Math.hypot(b.x - a.x, b.y - a.y)
      }
      expect(moved, id).toBeGreaterThan(1.5)
    }
  })
  it('never twitches: a head changes direction only a few times', () => {
    for (const id of blockers) {
      let [last, flips] = [0, 0]
      for (const t of times) {
        const d = stateAt(play, t + 1 / 60)[id].looking - stateAt(play, t)[id].looking
        if (Math.abs(d) < 1e-4) continue
        if (d * last < 0) flips++
        last = d
      }
      expect(flips, id).toBeLessThan(15)
    }
  })
  it('never puts two linemen in the same spot', () => {
    const trench = [...blockers, 'LE', 'LDT', 'RDT', 'RE', 'QB'] as const
    for (const t of times) trench.forEach((a, i) => trench.slice(i + 1).forEach((b) => expect(gap(t, a, b), `${a} ${b} at ${t.toFixed(2)}`).toBeGreaterThan(0.65)))
  })
})

describe('the ball', () => {
  it('goes from the center to the quarterback to X, without jumping', () => {
    expect(ballAt(play, 0).heldBy).toBe('C')
    expect(ballAt(play, 1).heldBy).toBe('QB')
    expect(ballAt(play, events.catch + 0.1).heldBy).toBe('X')
    for (const t of times.filter((s) => s > 0.05)) {
      const [a, b] = [ballAt(play, t), ballAt(play, t + 1 / 60)]
      expect(Math.hypot(b.x - a.x, b.y - a.y), t.toFixed(2)).toBeLessThan(0.75)
    }
  })
  it('flies in an arc', () => {
    const middle = ballAt(play, (events.throw + events.catch) / 2)
    expect(middle.height).toBeGreaterThan(3)
  })
})

describe('other plays', () => {
  it('crosses the two receivers in Mesh close together', () => {
    const p = parsePlay(mesh)
    const near = Math.min(...times.map((t) => Math.hypot(stateAt(p, t).H.x - stateAt(p, t).Y.x, stateAt(p, t).H.y - stateAt(p, t).Y.y)))
    expect(near).toBeLessThan(1.6)
    expect(pathOf(p, 'LT')).toEqual([])
  })
  it('says so plainly when it cannot run a play yet', () => {
    expect(() => stateAt(parsePlay(counter), 1)).toThrow('Counter: the engine cannot run "hand-off" yet')
  })
})
