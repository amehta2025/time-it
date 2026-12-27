import { create } from 'zustand'
import {
  addPlayer, applyFormation, changeAction, commit, drawRun, EditError, historyOf, movePlayer, redo, redoLabel, relabelPlayer,
  removeAction, removePlayer, renamePlay, runOrigin, setJob, setWhy, undo, undoLabel, type History,
} from './editor'
import {
  ALWAYS_REACH, checkPlay, eventsOf, parsePlay, type Action, type Play, type Problem, type Route, type Stroke, type Team, type Vec,
} from './engine'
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

/**
 * How far from the end of his line, in yards, a stroke begun on the pen handle may start and still be drawn on from
 * there: the engine's reach for `attach: 'always'`.
 */
export const PEN_REACH = ALWAYS_REACH

/** A distance in yards as the panel says it: whole yards, or to a tenth when that matters. */
const yards = (n: number) => String(Math.round(n * 10) / 10)

/** A short wait before the snap, so there is time to look around. */
export const BEFORE_SNAP = -0.8
/** Height in pixels of the strip with the job and the timeline. The camera leaves room for it. */
export const PANEL_HEIGHT = 208
/**
 * Height in pixels of Draw mode's panel, which holds the chosen player's label, job, why and steps. The page in Draw
 * mode always fits above this much, chosen or not, so it never shifts under the finger.
 */
export const DRAW_PANEL_HEIGHT = 440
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
  /**
   * In Draw mode, a run being drawn with the pen: whose it is, and the raw samples so far, in yards and seconds since
   * the finger went down. Not in history until the finger lifts.
   */
  pen: {
    id: string
    points: Stroke['points']
    /**
     * How far the ink is shown moved, in yards, so that a stroke begun on the pen handle starts at the end of his
     * line, as his run will. Zero for a stroke the pen began farther than `PEN_REACH` away. The stored stroke is
     * never moved.
     */
    shift: Vec
    /** The pen began too far from the end of his line to start from it; the run keeps its drawn start. */
    far: boolean
    /** How far from where his run begins, in yards, the pen may start and still be drawn on from there. */
    reach: number
  } | null
  /**
   * A route name recognition offers for the run just drawn. Only a suggestion: it is stored on the run only if the
   * user accepts it, and any other change, choice, undo or redo withdraws it.
   */
  suggestion: { id: string; action: number; route: Route } | null
  /** In Draw mode, whether the list of formations is open. Applying one, any choice, undo and redo close it. */
  listing: boolean
  /** In Draw mode, the chosen player's step whose options are open, by its index, or none. Never in history. */
  step: number | null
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
  rename: (name: string) => void
  opened: number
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
  /**
   * Sets player `id`'s job, or clears it with an empty text, as one step. A text the editor refuses (longer than one
   * short sentence) changes nothing and is reported; the result says whether it was taken.
   */
  writeJob: (id: string, text: string) => boolean
  /** Sets why player `id` has his job, or clears it with an empty text, as one step, like `writeJob`. */
  writeWhy: (id: string, text: string) => boolean
  /** Opens the options of the chosen player's step `index`, or closes them. */
  openStep: (index: number | null) => void
  /**
   * Changes player `id`'s step `index` to `action`, as one step called `label`. The editor checks it; a change it
   * refuses changes nothing and is reported.
   */
  editStep: (id: string, index: number, action: Action, label: string) => void
  /** Removes player `id`'s step `index`, as one step. */
  removeStep: (id: string, index: number) => void
  /**
   * The warnings and errors the simulation finds for player `id` (`checkPlay`), by the index of the step each belongs
   * to; `-1` holds those that belong to him rather than to one step. Worked out once per committed play.
   */
  problemsOf: (id: string) => Map<number, Problem[]>
  /**
   * Puts the pen down for player `id`'s next run, at the first sample. The ink is shown moved onto where his run will
   * begin (`originOf`), as the engine will move the run, if the pen came down within `reach` yards of it. The scene
   * passes the pen handle's own reach, which grows on a small screen; without it, `PEN_REACH`.
   */
  penDown: (id: string, sample: [x: number, y: number, t: number], reach?: number) => void
  /**
   * Where a run drawn now for player `id` would begin: the editor's `runOrigin`, the place `drawRun` starts it from.
   * `null` when no run can go there, after an open-ended action. The pen handle is placed from it.
   */
  originOf: (id: string) => Vec | null
  /** Adds samples to the run being drawn, exactly as given. */
  penMove: (samples: [x: number, y: number, t: number][]) => void
  /**
   * Lifts the pen: the stroke, unchanged, becomes his next run through the editor, as one step. A tap draws nothing.
   * A run the editor refuses changes nothing and is reported. A recognised route is offered, not stored.
   */
  penUp: () => void
  /** Puts the pen away without drawing anything. */
  penCancel: () => void
  /** Opens or closes the list of formations. */
  showFormations: (open: boolean) => void
  /** Stores the offered route name on the run it was offered for, as one step. */
  acceptRoute: () => void
  /** Turns the offered route name down. Nothing is stored. */
  dismissRoute: () => void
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

/**
 * `runOrigin` for a committed play, worked out once per play and player: it simulates the play, and the pen handle
 * asks for it every frame.
 */
const origins = new WeakMap<Play, Map<string, Vec | null>>()
function originIn(play: Play, id: string): Vec | null {
  let known = origins.get(play)
  if (!known) origins.set(play, (known = new Map()))
  if (!known.has(id)) known.set(id, play.players.some((p) => p.id === id) ? runOrigin(play, id) : null)
  return known.get(id)!
}

/** `checkPlay` for a committed play, worked out once per play: it simulates, and the panel asks on every render. */
const checked = new WeakMap<Play, Map<string, Map<number, Problem[]>>>()
function problemsIn(play: Play, id: string): Map<number, Problem[]> {
  let byPlayer = checked.get(play)
  if (!byPlayer) {
    byPlayer = new Map()
    for (const p of checkPlay(play)) {
      if (p.where[0] !== 'players' || typeof p.where[1] !== 'number') continue
      const who = play.players[p.where[1]]?.id
      if (who === undefined) continue
      const step = p.where[2] === 'actions' && typeof p.where[3] === 'number' ? p.where[3] : -1
      const steps = byPlayer.get(who) ?? new Map<number, Problem[]>()
      steps.set(step, [...(steps.get(step) ?? []), p])
      byPlayer.set(who, steps)
    }
    checked.set(play, byPlayer)
  }
  // The same map every time for the same play and player, so a component that selects it does not render again.
  if (!byPlayer.has(id)) byPlayer.set(id, new Map())
  return byPlayer.get(id)!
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
      set({ report: null, suggestion: null, ...showing({ ...s, ...after }, commit(s.history, next, label)), ...after })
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
    pen: null,
    suggestion: null,
    listing: false,
    step: null,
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
    rename: (name) => {
      change(current => ({ play: renamePlay(current, name), label: 'Rename play' }))
    },
    opened: 0,
    open: (next) => set({
      opened: get().opened + 1,
      play: next, history: historyOf(next), undoing: null, redoing: null, selected: firstPick(next),
      mode: 'watch', view: 'page', t: 0, clock: 'stopped', chosen: null, addAt: null, report: null, pen: null, suggestion: null, listing: false, step: null,
    }),
    draw: () => set({ mode: 'draw', view: 'page', clock: 'stopped', t: 0, chosen: null, addAt: null, report: null, pen: null, suggestion: null, listing: false, step: null }),
    watch: () => set((s) => ({
      mode: 'watch', view: 'page', clock: 'stopped', t: 0, chosen: null, addAt: null, report: null, pen: null, suggestion: null,
      listing: false, step: null, play: s.history.present,
    })),
    choose: (id) => set((s) => ({ chosen: id, addAt: null, report: null, listing: false, step: s.chosen === id ? s.step : null, suggestion: s.suggestion?.id === id ? s.suggestion : null })),
    offerAdd: (at) => set({ addAt: at, chosen: null, report: null, suggestion: null, listing: false, step: null }),
    showFormations: (open) => set({ listing: open, chosen: null, addAt: null, report: null, step: null }),
    originOf: (id) => originIn(get().history.present, id),
    penDown: (id, sample, reach = PEN_REACH) => {
      // The ink is moved the way the engine will move the run: onto where he is when it begins.
      const from = originIn(get().history.present, id)
      const gap = from ? { x: from.x - sample[0], y: from.y - sample[1] } : { x: 0, y: 0 }
      const far = Math.hypot(gap.x, gap.y) > reach
      set({ pen: { id, points: [sample], shift: far ? { x: 0, y: 0 } : gap, far, reach }, report: null, suggestion: null })
    },
    penMove: (samples) => set((s) => (s.pen ? { pen: { ...s.pen, points: [...s.pen.points, ...samples] } } : {})),
    penCancel: () => set({ pen: null }),
    penUp: () => {
      const { pen, history } = get()
      if (!pen) return
      set({ pen: null })
      if (pen.points.length < 2) return
      const stroke: Stroke = { points: pen.points }
      const label = labelOf(history.present, pen.id)
      try {
        // Begun on the pen handle: the engine moves the whole line onto where he is, keeping its shape.
        const drawn = drawRun(history.present, pen.id, stroke, undefined, { attach: 'always', reach: pen.reach })
        // A tap with the pen draws nothing.
        if (!drawn) return
        if (!drawn.ok) {
          set({ report: refusal(new EditError(drawn.problems)) })
          return
        }
        const action = (drawn.play.players.find((p) => p.id === pen.id)?.actions?.length ?? 1) - 1
        // Begun too far from where his run begins, the run keeps its drawn start, and the panel says so: from where he
        // stands, if he has no run yet, or from the end of his line.
        // Where his run begins, in plain words: the end of his line, where he will be after what he does first, or
        // where he stands.
        const before = history.present.players.find((p) => p.id === pen.id)?.actions ?? []
        const place = before.some((a) => a.do === 'run')
          ? 'the end of his line'
          : before.length ? 'where he will be when this run begins' : 'where he stands'
        const report = !drawn.reached
          ? { summary: `${label}'s run starts where it was drawn: the pen began more than ${yards(pen.reach)} yards from ${place}.`, details: [], refused: false }
          : null
        set((s) => ({
          ...showing(s, commit(s.history, drawn.play, `Draw ${label}'s run`)), report,
          suggestion: drawn.route && !report ? { id: pen.id, action, route: drawn.route } : null,
        }))
      } catch (error) {
        set({ report: refusal(error) })
      }
    },
    acceptRoute: () => {
      const offered = get().suggestion
      if (!offered) return
      const named = change((present) => {
        const run = present.players.find((p) => p.id === offered.id)?.actions?.[offered.action]
        if (run?.do !== 'run') throw new RangeError('The run this name was offered for is gone.')
        return { play: changeAction(present, offered.id, offered.action, { ...run, route: offered.route }), label: `Name ${labelOf(present, offered.id)}'s route` }
      })
      if (named) set({ suggestion: null })
    },
    dismissRoute: () => set({ suggestion: null }),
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
    writeJob: (id, text) =>
      change((present) => ({ play: setJob(present, id, text.trim() || undefined), label: `Write ${labelOf(present, id)}'s job` })),
    writeWhy: (id, text) =>
      change((present) => ({ play: setWhy(present, id, text.trim() || undefined), label: `Write why for ${labelOf(present, id)}` })),
    openStep: (index) => set({ step: index, report: null }),
    editStep: (id, index, action, label) => {
      change((present) => ({ play: changeAction(present, id, index, action), label }))
    },
    removeStep: (id, index) => {
      change((present) => ({ play: removeAction(present, id, index), label: `Remove ${labelOf(present, id)}'s step ${index + 1}`, after: { step: null } }))
    },
    problemsOf: (id) => problemsIn(get().history.present, id),
    lineUp: (formation) => {
      change((present) => {
        const result = applyFormation(present, formation)
        const details = result.unplaced.length ? [`${result.unplaced.length} with no spot stayed where they were.`] : []
        const summary = `${formation.name}: ${result.moved.length} moved, ${result.added.length} added.`
        return { play: result.play, label: `Line up in ${formation.name}`, after: { report: { summary, details, refused: false }, listing: false } }
      })
    },
    undo: () => set((s) => ({ ...showing(s, undo(s.history)), report: null, suggestion: null, listing: false })),
    redo: () => set((s) => ({ ...showing(s, redo(s.history)), report: null, suggestion: null, listing: false })),
  }
})
