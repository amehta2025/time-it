import { create } from 'zustand'
import {
  addPlayer, applyFormation, commit, EditError, historyOf, movePlayer, redo, redoLabel, relabelPlayer, removePlayer, undo,
  undoLabel, type History,
} from './editor'
import { eventsOf, parsePlay, type Play, type Team, type Vec } from './engine'
import type { FormationData } from './plays/formations'
import { dagger } from './plays/v1/dagger'

export type View = 'page' | 'player' | 'sideline'
/** Watch plays the play. Draw changes it. */
export type Mode = 'watch' | 'draw'

/**
 * What the last Draw-mode change did, or why it was refused, for the panel to say: a short summary, and the details
 * (every problem, or everything removed along with a player) as a list.
 */
export interface Report {
  summary: string
  details: string[]
  /** The change was refused, and nothing changed. */
  refused: boolean
}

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
  /** The name of the step Undo would take back, or `null` when there is none. */
  undoing: string | null
  /** The name of the step Redo would make again, or `null` when there is none. */
  redoing: string | null
  mode: Mode
  /** In Draw mode, the player whose options are showing, or nobody. Never in history. */
  chosen: string | null
  /** In Draw mode, where a tap on empty paper offered to add a player, or nowhere. */
  addAt: Vec | null
  /** What the last change did. Undo, redo and any new choice clear it, so it never describes another play. */
  report: Report | null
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
  /**
   * A finger dragging player `id` to `to`: shows him there, with his routes, as a draft that is not in history. A place
   * that does not fit (off the field, or a route pushed off it) leaves the draft where it was.
   */
  drag: (id: string, to: Vec) => void
  /**
   * The finger let go at `to`: commits the move as one step if it fits the committed play, and chooses him. If it does
   * not fit, drops the draft, keeps the play and history as they were and reports every problem. Returns whether he
   * moved.
   */
  drop: (id: string, to: Vec) => boolean
  /** Drops any draft, for a gesture that was abandoned, and shows the committed play again. */
  cancel: () => void
  /** Adds a player for `team` at `at` with the next free label, as one step, and chooses him. */
  add: (team: Team, at: Vec) => void
  /** Removes player `id` as one step, and reports what went with him. */
  remove: (id: string) => void
  /** Gives player `id` a new label, as one step. */
  relabel: (id: string, label: string) => void
  /** Lines one team up in `formation`, as one step, and reports how many moved. */
  lineUp: (formation: FormationData) => void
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

/** A label nobody on his team has yet: the next free letter on offense, "D1", "D2" and so on on defense. */
export function freeLabel(play: Play, team: Team): string {
  const used = new Set(play.players.filter((p) => p.team === team).map((p) => p.label))
  if (team === 'offense') {
    for (const letter of 'XZYHFABEGJKMNPRSTUVW') if (!used.has(letter)) return letter
  }
  for (let n = 1; ; n++) if (!used.has(`D${n}`)) return `D${n}`
}

/** A refused change as a report: every problem the editor named, each naming its player. */
function refusal(error: unknown): Report {
  if (!(error instanceof EditError)) throw error
  const details = error.problems.map((p) => p.message)
  return { summary: details.length > 1 ? `Not changed: ${details.length} problems.` : 'Not changed.', details, refused: true }
}

/**
 * The parts of the state that follow from a new present play: the play itself, the names of the steps to undo and
 * redo, and selections that still name a player in it. A removed player's view falls back to the first pick; a
 * removed choice to nobody.
 */
function showing(s: Pick<State, 'selected' | 'chosen'>, history: History): Partial<State> {
  const play = history.present
  const has = (id: string | null) => id !== null && play.players.some((p) => p.id === id)
  return {
    history, play, undoing: undoLabel(history), redoing: redoLabel(history),
    selected: has(s.selected) ? s.selected : firstPick(play), chosen: has(s.chosen) ? s.chosen : null,
  }
}

const play = builtIn(dagger)
const labelOf = (play: Play, id: string) => play.players.find((p) => p.id === id)?.label ?? id

export const useStore = create<State>()((set, get) => {
  /**
   * Makes one change: `make` builds the next play from the committed one, and it is committed as one step called
   * `label`. A change the editor refuses changes nothing and is reported instead.
   */
  const change = (make: (present: Play) => { play: Play; label: string; after?: Partial<State> }) => {
    const s = get()
    try {
      const { play: next, label, after } = make(s.history.present)
      set({ report: null, ...showing({ ...s, ...after }, commit(s.history, next, label)), ...after })
      return true
    } catch (error) {
      set({ play: s.history.present, report: refusal(error) })
      return false
    }
  }

  return {
    play,
    history: historyOf(play),
    undoing: null,
    redoing: null,
    mode: 'watch',
    chosen: null,
    addAt: null,
    report: null,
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
      play: next, history: historyOf(next), undoing: null, redoing: null, selected: firstPick(next),
      mode: 'watch', view: 'page', t: 0, clock: 'stopped', chosen: null, addAt: null, report: null,
    }),
    draw: () => set({ mode: 'draw', view: 'page', clock: 'stopped', t: 0, chosen: null, addAt: null, report: null }),
    watch: () => set((s) => ({ mode: 'watch', view: 'page', clock: 'stopped', t: 0, chosen: null, addAt: null, report: null, play: s.history.present })),
    choose: (id) => set({ chosen: id, addAt: null, report: null }),
    offerAdd: (at) => set({ addAt: at, chosen: null, report: null }),
    drag: (id, to) =>
      set((s) => {
        try {
          return { play: movePlayer(s.history.present, id, to) }
        } catch (error) {
          if (error instanceof EditError) return {}
          throw error
        }
      }),
    drop: (id, to) =>
      change((present) => ({ play: movePlayer(present, id, to), label: `Move ${labelOf(present, id)}`, after: { chosen: id, addAt: null } })),
    cancel: () => set((s) => ({ play: s.history.present })),
    add: (team, at) => {
      change((present) => {
        const label = freeLabel(present, team)
        const made = addPlayer(present, { team, label, role: team === 'offense' ? 'WR' : 'CB', start: at })
        return { play: made.play, label: `Add ${label}`, after: { chosen: made.id, addAt: null } }
      })
    },
    remove: (id) => {
      change((present) => {
        const label = labelOf(present, id)
        const { play: next, removed } = removePlayer(present, id)
        const report = { summary: `Removed ${label}.`, details: removed.map((r) => r.message), refused: false }
        return { play: next, label: `Remove ${label}`, after: { chosen: null, report } }
      })
    },
    relabel: (id, label) => {
      change((present) => ({ play: relabelPlayer(present, id, label), label: `Relabel ${labelOf(present, id)}` }))
    },
    lineUp: (formation) => {
      change((present) => {
        const result = applyFormation(present, formation)
        const details = result.unplaced.length ? [`${result.unplaced.length} with no spot stayed where they were.`] : []
        const summary = `${formation.name}: ${result.moved.length} moved, ${result.added.length} added.`
        return { play: result.play, label: `Line up in ${formation.name}`, after: { report: { summary, details, refused: false } } }
      })
    },
    undo: () => set((s) => ({ ...showing(s, undo(s.history)), report: null })),
    redo: () => set((s) => ({ ...showing(s, redo(s.history)), report: null })),
  }
})
