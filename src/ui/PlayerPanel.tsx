import { useState } from 'react'
import type { Action, Play, Player } from '../engine'
import { useStore } from '../store'
import { Button, ChoiceRow, TextField } from './kit'
import { nameOf } from './names'
import { num, problemText, stepLine, stepTimes } from './steps'

/**
 * The longest a job or why may be (spec §4): one short sentence. Nothing longer is cut: the count shows near it, and
 * the editor refuses a longer text, which stays in the field as written.
 */
const SENTENCE = 90

/**
 * Reads a number of seconds or yards from a field. Empty means "none" (`undefined`); anything that is not a number is
 * `null`, so the caller can say so instead of guessing.
 */
function reading(text: string): number | undefined | null {
  const t = text.trim()
  if (t === '') return undefined
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

/** Why a number written by hand is not taken: more than two decimals, which the panel could not show as written. */
const twoPlaces = (n: number) => (Math.abs(n * 100 - Math.round(n * 100)) < 1e-9 ? null : 'Use at most two decimals.')

/** `action` with `key` set to `value`, or without `key` when `value` is undefined. */
function withField<A extends Action>(action: A, key: string, value: unknown): A {
  const { [key]: _old, ...rest } = action as Record<string, unknown>
  return (value === undefined ? rest : { ...rest, [key]: value }) as A
}

/**
 * The options of one step (spec §10, level 2): when it starts, how long, and who; rare options (speed, backpedal,
 * offset, the guard area in numbers) behind "More". Each field commits once, when the writing is finished, as one
 * step to undo.
 */
function StepOptions({ play, player, index, action }: { play: Play; player: Player; index: number; action: Action }) {
  const { editStep, removeStep, openStep } = useStore.getState()
  const problems = useStore((s) => s.problemsOf(player.id)).get(index) ?? []
  const [more, setMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const name = `${player.label}'s step ${index + 1}`
  /**
   * Commits the number written for `key` as one step called `what`, after checking it. A field that must have a
   * number (`needed`) is not left empty.
   */
  const write = (key: string, text: string, what: string, check?: (n: number) => string | null, needed = false) => {
    const value = reading(text)
    if (value === null || (needed && value === undefined)) return setError(needed ? 'Write a number.' : 'Write a number, or leave it empty.')
    const why = value === undefined ? null : twoPlaces(value) ?? (check ? check(value) : null)
    if (why) return setError(why)
    setError(null)
    editStep(player.id, index, withField(action, key, value), `${what} for ${name}`)
  }
  const field = (key: string, label: string, value: number | undefined, what: string, check?: (n: number) => string | null, needed = false) => (
    <label className="player-field">
      <span>{label}</span>
      <TextField key={`${key} ${value}`} label={label} value={value === undefined ? '' : num(value)} inputMode="decimal" size={5}
        onCommit={(t) => write(key, t, what, check, needed)} />
    </label>
  )
  const seconds = (n: number) => (n > 0 && n <= 20 ? null : 'Use more than 0 and at most 20 seconds.')
  const others = play.players.filter((p) => p.id !== player.id)
  const times = stepTimes(play, player.id, index)
  /** Who the step is with, said in full under the row of labels, so two players with one label are told apart. */
  const target = 'target' in action && action.target && action.target !== 'ball' ? play.players.find((p) => p.id === action.target) : undefined
  const step = `step ${index + 1}`
  // Only a run, a follow and a guard have rare options.
  const rare = action.do === 'run' || action.do === 'follow' || action.do === 'guard'

  return (
    <div className="player-step" role="group" aria-label={`Step ${index + 1}: ${stepLine(play, action)}`}>
      <p className="player-step-title">{stepLine(play, action)}</p>
      {times && <p className="player-step-when">{`From ${num(times.begin)} s to ${num(times.end)} s`}</p>}
      {problems.map((p, i) => <p key={i} className="player-problem">{problemText(p, player.label)}</p>)}
      {error && <p className="player-problem">{error}</p>}
      {field('at', 'Starts at, in seconds', action.at, 'Set the start', (n) => (n >= -10 ? null : 'Start at most 10 seconds before the snap.'))}
      {action.do === 'wait' && field('for', 'How long, in seconds', action.for, 'Set how long', seconds, true)}
      {(action.do === 'follow' || action.do === 'block' || action.do === 'guard') &&
        field('for', 'How long, in seconds (empty: to the end)', action.for, 'Set how long', seconds)}
      {action.do === 'follow' && (
        <ChoiceRow
          label="Who he follows"
          choices={[...others.map((p) => ({ value: p.id, text: p.label, label: nameOf(play, p) })), { value: 'ball', text: 'Ball', label: 'The ball' }]}
          chosen={action.target}
          onChoose={(target) => editStep(player.id, index, { ...action, target }, `Set who ${player.label} follows in ${step}`)}
        />
      )}
      {action.do === 'block' && (
        <ChoiceRow
          label="Who he blocks"
          choices={[
            { value: '', text: 'Any', label: 'Whoever comes' },
            ...others.filter((p) => p.team !== player.team).map((p) => ({ value: p.id, text: p.label, label: nameOf(play, p) })),
          ]}
          chosen={action.target ?? ''}
          onChoose={(target) => editStep(player.id, index, withField(action, 'target', target || undefined), `Set who ${player.label} blocks in ${step}`)}
        />
      )}
      {target && <p className="player-target">{nameOf(play, target)}</p>}
      {rare && more && (
        <div className="player-more">
          {action.do === 'run' && field('speed', 'Top speed, yards a second', action.speed, 'Set the speed', (n) => (n >= 1 && n <= 11 ? null : 'Use 1 to 11 yards a second.'))}
          {action.do === 'run' && (
            <Button look="link" aria-pressed={Boolean(action.backpedal)} onClick={() => editStep(player.id, index, withField(action, 'backpedal', action.backpedal ? undefined : true), `Set backpedal for ${name}`)}>
              {action.backpedal ? 'Backpedalling' : 'Facing ahead'}
            </Button>
          )}
          {action.do === 'follow' && (['x', 'y'] as const).map((axis) => (
            <label key={axis} className="player-field">
              <span>{axis === 'x' ? 'Offset across, in yards' : 'Offset up the field, in yards'}</span>
              <TextField
                key={`offset ${axis} ${action.offset?.[axis]}`}
                label={axis === 'x' ? 'Offset across, in yards' : 'Offset up the field, in yards'}
                value={action.offset ? num(action.offset[axis]) : ''}
                inputMode="decimal"
                size={5}
                onCommit={(t) => {
                  const n = reading(t)
                  if (n === null) return setError('Write a number, or leave it empty.')
                  const why = n === undefined ? null : twoPlaces(n)
                  if (why) return setError(why)
                  setError(null)
                  const offset = { x: action.offset?.x ?? 0, y: action.offset?.y ?? 0, [axis]: n ?? 0 }
                  const none = offset.x === 0 && offset.y === 0
                  editStep(player.id, index, withField(action, 'offset', none ? undefined : offset), `Set the offset for ${name}`)
                }}
              />
            </label>
          ))}
          {action.do === 'guard' && (['x0', 'x1', 'y0', 'y1'] as const).map((k) => {
            const [axis, end] = [k[0] as 'x' | 'y', Number(k[1])]
            return (
              <label key={k} className="player-field">
                <span>{`Area ${axis === 'x' ? (end ? 'right' : 'left') : (end ? 'far' : 'near')} edge, yards`}</span>
                <TextField
                  key={`${k} ${action.area[axis][end]}`}
                  label={`Area ${axis} ${end ? 'to' : 'from'}`}
                  value={num(action.area[axis][end])}
                  inputMode="decimal"
                  size={5}
                  onCommit={(t) => {
                    const n = reading(t)
                    if (n === null || n === undefined) return setError('Write a number.')
                    const why = twoPlaces(n)
                    if (why) return setError(why)
                    setError(null)
                    const edge = [...action.area[axis]] as [number, number]
                    edge[end] = n
                    editStep(player.id, index, { ...action, area: { ...action.area, [axis]: edge } }, `Set the area for ${name}`)
                  }}
                />
              </label>
            )
          })}
        </div>
      )}
      <div className="player-row">
        {rare && <Button look="link" aria-expanded={more} onClick={() => setMore(!more)}>{more ? 'Less' : 'More'}</Button>}
        <Button look="link" onClick={() => removeStep(player.id, index)}>Remove step</Button>
        <Button look="link" onClick={() => openStep(null)}>All steps</Button>
      </div>
    </div>
  )
}

/**
 * The chosen player's panel (spec §10, level 1): his label, his job and why, and his steps as one line each, with any
 * warning on the step it belongs to, underlined in ink. Tapping a step opens its options.
 */
export function PlayerDetails({ play, player }: { play: Play; player: Player }) {
  const { relabel, remove, choose, writeJob, writeWhy, openStep } = useStore.getState()
  const step = useStore((s) => s.step)
  const problems = useStore((s) => s.problemsOf(player.id))
  const actions = player.actions ?? []
  const open = step !== null && step < actions.length ? step : null

  return (
    <div className="player-details" role="group" aria-label={nameOf(play, player)}>
      <div className="player-row">
        {/* Keyed to the player and his label, so nothing half-written carries over to another player or play. */}
        <TextField key={`${player.id} ${player.label}`} label="Label" value={player.label} maxLength={3} size={3}
          onCommit={(label) => relabel(player.id, label.trim().toUpperCase())} />
        {/* While a step is open, its own Remove is the one shown, so the two are never confused. */}
        {open === null && <Button look="link" onClick={() => remove(player.id)}>Remove</Button>}
        <Button look="link" onClick={() => choose(null)}>Done</Button>
      </div>
      {open !== null ? (
        <StepOptions play={play} player={player} index={open} action={actions[open]} />
      ) : (
        <>
          <label className="player-field player-sentence">
            <span>Job</span>
            <TextField key={`${player.id} job ${player.job}`} label="Job" value={player.job ?? ''} limit={SENTENCE} wrap
              placeholder="His job, in one short sentence" onCommit={(t) => writeJob(player.id, t)} />
          </label>
          <label className="player-field player-sentence">
            <span>Why</span>
            <TextField key={`${player.id} why ${player.why}`} label="Why" value={player.why ?? ''} limit={SENTENCE} wrap
              placeholder="Why it matters, in one short sentence" onCommit={(t) => writeWhy(player.id, t)} />
          </label>
          {(problems.get(-1) ?? []).map((p, i) => <p key={i} className="player-problem">{problemText(p, player.label)}</p>)}
          {actions.length === 0 ? (
            <p className="player-empty">{player.actions === null ? 'No steps yet: draw his first run from the pen.' : 'He stays where he is.'}</p>
          ) : (
            <ol className="player-steps" aria-label="Steps">
              {actions.map((action, i) => {
                const found = problems.get(i) ?? []
                return (
                  <li key={i}>
                    <Button className={found.length ? 'player-step-line player-flagged' : 'player-step-line'} onClick={() => openStep(i)}>
                      {stepLine(play, action)}
                    </Button>
                    {found.map((p, j) => <p key={j} className="player-problem">{problemText(p, player.label)}</p>)}
                  </li>
                )
              })}
            </ol>
          )}
        </>
      )}
    </div>
  )
}
