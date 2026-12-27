import { create } from 'zustand'
import { commit, historyOf, redo, undo, type History } from './editor'
import { eventsOf, parsePlay, type Play, type Vec } from './engine'
import { dagger } from './plays/v1/dagger'

export type View = 'page' | 'player' | 'sideline'
/** Watch plays the play. Draw changes it. */
export type Mode = 'watch' | 'draw'

/** A short wait before the snap, so there is time to look around. */
export const BEFORE_SNAP = -0.8
/** Height in pixels of the strip with the job and the timeline. The camera leaves room for it. */
export const PANEL_HEIGHT = 208
const REWIND_SPEED = 5

export interface State {
  /**
   * The play on screen: the present of `history`, or a draft of it while a finger is still moving (a drag shows a
   * draft and commits once, on release).
   */
  play: Play
  /** Every committed edit, for undo and redo. Only plays: selection, camera, time and view never go in it. */
  history: History
  mode: Mode
  /** In Draw mode, the player whose options are showing, or nobody. Never in history. */
  chosen: string | null
  /** In Draw mode, where a tap on empty paper offered to add a player, or nowhere. */
  addAt: Vec | null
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
  /** Opens `play` with a fresh history, on the page in Watch mode. */
  open: (play: Play) => void
  /** Goes to Draw mode: the flat page, the clock stopped at the snap. */
  draw: () => void
  /** Back to Watch mode, on the page. */
  watch: () => void
  /** In Draw mode: chooses a player, or nobody. Closes any offer to add one. */
  choose: (id: string | null) => void
  /** In Draw mode: offers to add a player at `at`, or withdraws the offer. */
  offerAdd: (at: Vec | null) => void
  /** Shows `draft` without committing it, for a gesture in progress. */
  preview: (draft: Play) => void
  /** Drops any draft and shows the committed play again. */
  cancel: () => void
  /** Commits `next` as one step called `label`. Throws `EditError` if it would break the play. */
  edit: (next: Play, label: string) => void
  undo: () => void
  redo: () => void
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

/**
 * The parts of the state that follow from a new present play: the play itself, and selections that still name a
 * player in it. A removed player's view falls back to the first pick; a removed choice to nobody.
 */
function showing(s: State, history: History): Partial<State> {
  const play = history.present
  const has = (id: string | null) => id !== null && play.players.some((p) => p.id === id)
  return { history, play, selected: has(s.selected) ? s.selected : firstPick(play), chosen: has(s.chosen) ? s.chosen : null }
}

const play = builtIn(dagger)

export const useStore = create<State>()((set) => ({
  play,
  history: historyOf(play),
  mode: 'watch',
  chosen: null,
  addAt: null,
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
  open: (next) => set({
    play: next, history: historyOf(next), selected: firstPick(next), mode: 'watch', view: 'page', t: 0, clock: 'stopped', chosen: null, addAt: null,
  }),
  draw: () => set({ mode: 'draw', view: 'page', clock: 'stopped', t: 0, chosen: null, addAt: null }),
  watch: () => set((s) => ({ mode: 'watch', view: 'page', clock: 'stopped', t: 0, chosen: null, addAt: null, play: s.history.present })),
  choose: (id) => set({ chosen: id, addAt: null }),
  offerAdd: (at) => set({ addAt: at, chosen: null }),
  preview: (draft) => set({ play: draft }),
  cancel: () => set((s) => ({ play: s.history.present })),
  edit: (next, label) => set((s) => showing(s, commit(s.history, next, label))),
  undo: () => set((s) => showing(s, undo(s.history))),
  redo: () => set((s) => showing(s, redo(s.history))),
}))
