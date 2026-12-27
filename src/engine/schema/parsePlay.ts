import { z } from 'zod'
import { offensiveRoles, playSchema, VERSION, type Play, type Player } from './format'

export interface Problem {
  level: 'error' | 'warning'
  code: string
  player?: string
  where: (string | number)[]
  message: string
}

type Result = { ok: true; play: Play } | { ok: false; problems: Problem[] }
type Path = Problem['where']
/**
 * Migration steps, keyed by the version each one upgrades from: the step at `v` turns a version `v` play into
 * version `v + 1`. Version 1 is the first format, so there are none yet.
 */
const migrations = new Map<number, (input: unknown) => unknown>()

/**
 * For tests only: adds a synthetic step that upgrades version `from`, and returns a function that removes it.
 * Not exported from the engine's index; app code never registers migrations this way.
 */
export function registerMigrationForTest(from: number, step: (input: unknown) => unknown): () => void {
  if (migrations.has(from)) throw new Error(`A migration from version ${from} is already registered.`)
  migrations.set(from, step)
  return () => migrations.delete(from)
}

function error(code: string, where: Path, message: string, player?: Partial<Player>): Problem {
  return {
    level: 'error', code, where,
    ...(player?.id ? { player: player.id } : {}),
    message: player?.label ? player.label + ': ' + message : message,
  }
}

function identity(value: unknown) {
  return z.object({ id: z.string().catch(''), label: z.string().catch('') }).safeParse(value).data
}

function typeMessage(where: Path, missing: boolean): string {
  const field = where.at(-1)
  const parent = where.at(-2)
  if (parent === 'players') return 'Enter the player details as an object.'
  if (parent === 'actions') return 'Enter each action as an object.'
  if (parent === 'events') return 'Enter each ball event as an object.'
  if (parent === 'path') return 'Give each path point an x and y coordinate.'
  if (where.includes('stroke')) return 'Each stroke sample needs two coordinates and a nonnegative time.'
  if (where.includes('area')) return 'Give the guard area two x and two y coordinates.'
  switch (field) {
    case 'at':
      if (missing) return 'Give the throw or handoff a time in seconds.'
      return where[0] === 'ball' ? 'Use a number for the event time in seconds.' : 'Use a number for the start time in seconds.'
    case 'facing': return 'Use a number for the starting direction in radians.'
    case 'actions': return 'Choose a list of actions or leave the job undecided with null.'
    case 'x': case 'y': return 'Use finite numbers for both coordinates.'
    case 'for': return 'Give the duration as a number of seconds.'
    case 'speed': return 'Give the speed as a number of yards per second.'
    case 'depth': return 'Give the route depth as a number of yards.'
    case 'backpedal': return 'Set backpedal to true or false.'
    case 'players': return 'Provide a list of players.'
    case 'path': return 'Provide a list of path points.'
    case 'events': return 'Provide a list of ball events.'
    case 'target': return 'Give the target as a player ID or the ball for a follow action.'
    case 'to': return 'Give the player ID of the receiver.'
    case 'start': case 'offset': return 'Give both an x and a y coordinate.'
    case 'ball': return 'Give the ball a list of events.'
    case 'route': return 'Give the route a name.'
    default: return 'Enter text for the ' + field + ' field.'
  }
}

function shapeError(input: unknown, issue: z.core.$ZodIssue): Problem {
  const where = issue.path.map(k => typeof k === 'number' ? k : String(k))
  const players = (input as Partial<Play>)?.players
  let player
  if (Array.isArray(players)) {
    if (where[0] === 'players' && typeof where[1] === 'number') {
      player = identity(players[where[1]])
    } else if (where[0] === 'ball' && typeof where[2] === 'number') {
      const events = (input as Play).ball?.events
      const index = where[2]
      // The snap names its receiver. Later events name the previous recipient.
      const owner = events?.[index]?.type === 'snap' ? index : index - 1
      const id = events?.[owner]?.to
      if (typeof id === 'string') player = identity(players.find(p => p?.id === id))
    }
  }
  const field = where.at(-1)
  let message = 'Check the play format.'
  if (issue.code === 'invalid_type') {
    const value = where.reduce<unknown>((obj, key) => (obj as Record<string, unknown> | null)?.[key], input)
    message = typeMessage(where, value === undefined)
  } else if (issue.code === 'unrecognized_keys') {
    where.push(issue.keys[0])
    message = 'Remove the unknown field "' + issue.keys[0] + '".'
  } else if (field === 'players') message = 'A play needs 1 to 30 players.'
  else if (field === 'id') message = where.length === 1
    ? 'Use 1 to 64 lowercase letters, digits or hyphens for the play ID.'
    : 'Use 1 to 16 letters, digits, underscores or hyphens for the player ID.'
  else if (field === 'name' && where.length === 1) message = 'Use 1 to 60 characters for the play name.'
  else if (field === 'team') message = 'Choose offense or defense.'
  else if (field === 'role') message = 'Choose QB, RB, FB, WR, TE, OL, DL, LB, CB or S.'
  else if (field === 'name' && where.includes('route')) {
    message = 'Choose flat, slant, out, in, curl, comeback, corner, post, wheel, drag or go.'
  }
  else if (field === 'label') message = 'Use 1 to 3 characters for the label.'
  else if (field === 'why' || field === 'job') message = 'Use 1 to 90 characters for ' + field + '.'
  else if (field === 'path') message = 'A run needs 1 to 200 path points.'
  else if (field === 'points') message = 'A stroke needs 2 to 2000 samples.'
  else if (field === 'speed') message = 'Run speed must be 1 to 11 yards per second.'
  else if (field === 'for') message = 'Duration must be over 0 and at most 20 seconds.'
  else if (issue.code === 'too_small' && field === 'at') message = where[0] === 'ball'
    ? 'A throw or handoff must be after the snap.'
    : 'Start at or after 10 seconds before the snap.'
  else if ((issue.code === 'too_small' || issue.code === 'too_big') && where.at(-2) === 'area') {
    message = 'Give the guard area two x and two y coordinates.'
  } else if (where.includes('stroke')) message = 'Each stroke sample needs two coordinates and a nonnegative time.'
  else if (where.includes('area')) message = 'The guard area extends off the field.'
  else if (where.includes('path')) message = 'The run goes off the field.'
  else if (where.includes('offset')) message = 'Use numbers for both offset coordinates.'
  else if (field === 'do') message = 'Choose run, wait, follow, block or guard.'
  else if (field === 'type') message = 'Choose snap, handoff or throw.'
  if (where[0] === 'players' && typeof where[1] === 'number') {
    const fallback = 'Player ' + (where[1] + 1)
    if (!player?.label || field === 'label') player = { ...player, label: fallback }
    if (field === 'id') player = { label: player.label }
  }
  if (player && where.includes('start') && (field === 'x' || field === 'y') &&
      (issue.code === 'too_small' || issue.code === 'too_big')) {
    return error('invalid-field', where, player.label + ' starts off the field.', { id: player.id })
  }
  return error('invalid-field', where, message, player)
}

export function parsePlay(input: unknown): Result {
  const version = z.object({ version: z.number().int() }).safeParse(input)
  if (!version.success) return { ok: false, problems: [
    error('invalid-version', ['version'], 'Give the play a whole-number version.'),
  ] }
  if (version.data.version > VERSION) return { ok: false, problems: [
    error('newer-version', ['version'], 'This play was made with a newer version of Time-It.'),
  ] }
  for (let v = version.data.version; v < VERSION; v++) {
    const migrate = migrations.get(v)
    if (!migrate) return { ok: false, problems: [
      error('unsupported-version', ['version'], 'This play uses an unsupported older format.'),
    ] }
    input = migrate(input)
  }
  const result = playSchema.safeParse(input)
  if (!result.success) {
    const problems = result.error.issues.flatMap(issue => {
      if (issue.code !== 'unrecognized_keys') return shapeError(input, issue)
      return issue.keys.map(key => shapeError(input, { ...issue, keys: [key] }))
    })
    return { ok: false, problems }
  }
  const play = result.data
  const problems = validate(play)
  return problems.length ? { ok: false, problems } : { ok: true, play }
}

function validate(play: Play) {
  const problems: Problem[] = []
  const roster = new Map<string, Player>()
  const follows = new Map<string, Set<string>>()
  play.players.forEach((p, i) => {
    const id = ['players', i, 'id']
    if (p.id === 'ball') problems.push(error('reserved-id', id, 'The name "ball" is reserved for the ball.', { label: p.label }))
    if (roster.has(p.id)) problems.push(error('duplicate-id', id, 'Another player already uses this ID.', p))
    roster.set(p.id, p)
    if (offensiveRoles.has(p.role) !== (p.team === 'offense')) {
      problems.push(error('wrong-role', ['players', i, 'role'], p.role + ' is not a role on ' + p.team + '.', p))
    }
    const targets = new Set<string>()
    for (const a of p.actions ?? []) if (a.do === 'follow') targets.add(a.target)
    follows.set(p.id, targets)
  })

  // Each search visits at most 30 players, even with many repeated follow actions.
  function reaches(from: string, target: string, seen = new Set<string>()): boolean {
    if (from === target) return true
    if (seen.has(from)) return false
    seen.add(from)
    for (const next of follows.get(from) ?? []) if (reaches(next, target, seen)) return true
    return false
  }

  play.players.forEach((p, i) => {
    p.actions?.forEach((a, j, actions) => {
      const path = ['players', i, 'actions', j]
      if (a.do === 'wait' || a.do === 'run') return
      if (a.for === undefined && j < actions.length - 1) {
        problems.push(error('open-ended', path, 'Set a duration before adding another action.', p))
      }
      if (a.do === 'guard') {
        const { x, y } = a.area
        if (x[0] >= x[1] || y[0] >= y[1]) {
          problems.push(error('invalid-area', [...path, 'area'], 'Give the guard area positive width and depth.', p))
        }
        return
      }
      if (a.target === undefined || (a.do === 'follow' && a.target === 'ball')) return
      const target = roster.get(a.target)
      const where = [...path, 'target']
      if (!target) problems.push(error('missing-target', where, 'Choose a target in this play.', p))
      else if (target === p) problems.push(error('self-target', where, 'Choose another player to ' + a.do + '.', p))
      else if (a.do === 'block' && p.team === target.team) {
        problems.push(error('block-team', where, 'Choose an opponent to block.', p))
      } else if (a.do === 'follow' && reaches(target.id, p.id)) {
        problems.push(error('follow-loop', where, 'Following ' + target.label + ' creates a loop.', p))
      }
    })
  })

  // Only authored possession is known here. Flight and reach depend on simulation.
  let holder: Player | undefined
  let previous = 0
  play.ball?.events.forEach((event, i) => {
    const to = roster.get(event.to)
    const path = ['ball', 'events', i]
    const recipient = [...path, 'to']
    const actor = event.type === 'snap' ? to : holder
    if (!to) problems.push(error('missing-recipient', recipient, 'Choose a receiver in this play.', actor))
    if (event.type === 'snap') {
      if (i !== 0) problems.push(error('snap-order', path, 'The snap can only be the first event.', actor))
      if (to?.team === 'defense') problems.push(error('snap-team', recipient, 'Snap to a player on offense.', actor))
    } else {
      if (i === 0) problems.push(error('missing-snap', path, 'Start with a snap before a throw or handoff.', actor))
      if (event.at <= previous) problems.push(error('event-order', [...path, 'at'], 'Choose a time after the previous ball event.', actor))
      previous = event.at
      if (to && to === holder) problems.push(error('self-pass', recipient, 'Give the ball to another player.', actor))
      else if (event.type === 'handoff' && to && holder && to.team !== holder.team) {
        problems.push(error('handoff-team', recipient, 'Hand off only to a teammate.', actor))
      }
    }
    holder = to
  })
  return problems
}
