import { create } from 'zustand'
import { eventsOf, parsePlay, type Play, type PlayerId } from './engine/legacy'
import { dagger } from './plays/dagger'

export type View = 'page' | 'player' | 'sideline'

/** A short wait before the snap, so there is time to look around. */
export const BEFORE_SNAP = -0.8
/** Height in pixels of the strip with the job and the timeline. The camera leaves room for it. */
export const PANEL_HEIGHT = 208
const REWIND_SPEED = 5

export interface State {
  play: Play
  view: View
  selected: PlayerId
  /** Seconds since the snap. */
  t: number
  clock: 'stopped' | 'playing' | 'rewinding'
  /** 1 is real speed. */
  speed: 0.5 | 1
  select: (id: PlayerId) => void
  showPage: () => void
  toggleSideline: () => void
  togglePlay: () => void
  toggleSpeed: () => void
  seek: (t: number) => void
  /** Moves the clock forward by a slice of real time. */
  tick: (seconds: number) => void
}

export const useStore = create<State>()((set) => ({
  play: parsePlay(dagger),
  view: 'page',
  selected: 'X',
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
