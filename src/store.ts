import { create } from 'zustand'
import { eventsOf, parsePlay, type Play } from './engine'
import { dagger } from './plays/v1/dagger'

export type View = 'page' | 'player' | 'sideline'

/** A short wait before the snap, so there is time to look around. */
export const BEFORE_SNAP = -0.8
/** Height in pixels of the strip with the job and the timeline. The camera leaves room for it. */
export const PANEL_HEIGHT = 208
const REWIND_SPEED = 5

export interface State {
  play: Play
  view: View
  /** The id of the player whose view and job are shown. */
  selected: string
  /** Seconds since the snap. */
  t: number
  clock: 'stopped' | 'playing' | 'rewinding'
  /** 1 is real speed. */
  speed: 0.5 | 1
  select: (id: string) => void
  showPage: () => void
  toggleSideline: () => void
  togglePlay: () => void
  toggleSpeed: () => void
  seek: (t: number) => void
  /** Moves the clock forward by a slice of real time. */
  tick: (seconds: number) => void
}

/** A built-in play, checked. A built-in that fails the check is a bug, so it stops the app loudly. */
function builtIn(play: Play): Play {
  const parsed = parsePlay(play)
  if (!parsed.ok) throw new Error(`${play.name}: ${parsed.problems.map((p) => p.message).join(' ')}`)
  return parsed.play
}

/** Who is shown first: the receiver of the play's first throw, or else the first player on offense, or anyone. */
export function firstPick(play: Play): string {
  const thrown = eventsOf(play).ball.find((row) => row.type === 'throw' && row.valid)?.to
  return thrown ?? play.players.find((p) => p.team === 'offense')?.id ?? play.players[0].id
}

const play = builtIn(dagger)

export const useStore = create<State>()((set) => ({
  play,
  view: 'page',
  selected: firstPick(play),
  t: 0,
  clock: 'stopped',
  speed: 0.5,
  select: (id) =>
    set((s) => {
      if (s.view !== 'page') return { selected: id, view: 'player' }
      return { selected: id, view: 'player', ...(s.t > 0 ? { clock: 'rewinding' } : { clock: 'playing', t: BEFORE_SNAP }) }
    }),
  showPage: () => set((s) => ({ view: 'page', ...(s.t > 0 ? { clock: 'rewinding' } : { clock: 'stopped', t: 0 }) })),
  toggleSideline: () => set((s) => (s.view === 'page' ? {} : { view: s.view === 'sideline' ? 'player' : 'sideline' })),
  togglePlay: () =>
    set((s) => {
      if (s.view === 'page') return {}
      if (s.clock !== 'stopped') return { clock: 'stopped' }
      return { clock: s.t >= eventsOf(s.play).end ? 'rewinding' : 'playing' }
    }),
  toggleSpeed: () => set((s) => ({ speed: s.speed === 1 ? 0.5 : 1 })),
  seek: (t) => set((s) => (s.view === 'page' ? {} : { clock: 'stopped', t: Math.max(0, Math.min(eventsOf(s.play).end, t)) })),
  tick: (seconds) =>
    set((s) => {
      if (s.clock === 'stopped') return s
      if (s.clock === 'playing') {
        const { end } = eventsOf(s.play)
        const t = s.t + seconds * s.speed
        return t >= end ? { t: end, clock: 'stopped' } : { t }
      }
      const t = s.t - seconds * REWIND_SPEED
      if (t > 0) return { t }
      return s.view === 'page' ? { t: 0, clock: 'stopped' } : { t: BEFORE_SNAP, clock: 'playing' }
    }),
}))
