import { z } from 'zod'

/** The 11 offensive players every play must describe. */
export const PLAYER_IDS = ['QB', 'RB', 'X', 'H', 'Y', 'Z', 'LT', 'LG', 'C', 'RG', 'RT'] as const
export type PlayerId = (typeof PLAYER_IDS)[number]

export const FORMATIONS = ['gun-doubles'] as const
export const DEFENSES = ['cover-3'] as const

const side = z.enum(['left', 'right'])
const sentence = z
  .string()
  .trim()
  .min(1, 'cannot be empty')
  .max(90, 'must be one short sentence (90 characters at most)')

/** How far downfield, in yards, before the route breaks. */
const depth = z.number().positive('must be more than 0 yards').max(40, 'must be 40 yards or less')
const seconds = z.number().positive('must be more than 0 seconds').max(5, 'must be 5 seconds or less')

/** Routes with a break need a depth. */
const deepRoute = z.strictObject({
  do: z.literal('route'),
  route: z.enum(['dig', 'curl', 'corner', 'post', 'out']),
  depth,
})
/** Straight upfield. "seam" and "go" have no break, so no depth. */
const straightRoute = z.strictObject({ do: z.literal('route'), route: z.enum(['go', 'seam']) })
/** Across the field. The two players in Mesh cross at slightly different depths. */
const drag = z.strictObject({ do: z.literal('route'), route: z.literal('drag'), depth, side })
const flat = z.strictObject({ do: z.literal('route'), route: z.literal('flat'), side })

const routeStep = z.discriminatedUnion('route', [deepRoute, straightRoute, drag, flat])

const step = z.discriminatedUnion('do', [
  routeStep,
  /** Protect the quarterback until the play ends. */
  z.strictObject({ do: z.literal('pass-block') }),
  /** Look for a blitz for a moment, then move on to the next step. */
  z.strictObject({ do: z.literal('check-block'), for: seconds }),
  /** Block a defender on a run. `side` is the way you push him. */
  z.strictObject({ do: z.literal('run-block'), side }),
  /** Leave your spot, run behind the line, and block someone on the other side. */
  z.strictObject({ do: z.literal('pull'), side, then: z.enum(['kick-out', 'lead']) }),
  /** Block a defender downfield. */
  z.strictObject({ do: z.literal('stalk-block') }),
  /** Quarterback drops back, then looks at receivers in order. */
  z.strictObject({ do: z.literal('drop'), steps: z.union([z.literal(1), z.literal(3), z.literal(5)]) }),
  z.strictObject({ do: z.literal('read'), order: z.array(z.enum(PLAYER_IDS)).min(1, 'needs at least one receiver') }),
  z.strictObject({ do: z.literal('hand-off'), to: z.enum(PLAYER_IDS) }),
  /** A false step one way before going the other. */
  z.strictObject({ do: z.literal('fake-step'), side }),
  z.strictObject({ do: z.literal('carry'), side }),
])

const assignment = z.strictObject({
  job: sentence,
  why: sentence,
  steps: z.array(step).min(1, 'needs at least one step'),
})

const assignments = z.strictObject(
  Object.fromEntries(PLAYER_IDS.map((id) => [id, assignment])) as Record<PlayerId, typeof assignment>,
)

export const playSchema = z
  .strictObject({
    id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'must be lowercase words joined with dashes'),
    name: z.string().trim().min(1, 'cannot be empty'),
    formation: z.enum(FORMATIONS),
    defense: z.enum(DEFENSES),
    assignments,
  })
  .superRefine((play, ctx) => {
    const has = (id: PlayerId, kind: string) => play.assignments[id].steps.some((s) => s.do === kind)
    for (const id of PLAYER_IDS) {
      play.assignments[id].steps.forEach((s, i) => {
        const path = ['assignments', id, 'steps', i]
        if (s.do === 'read') {
          for (const target of s.order) {
            if (!has(target, 'route')) ctx.addIssue({ code: 'custom', path, message: `looks at ${target}, but ${target} has no route` })
          }
        }
        if (s.do === 'hand-off' && !has(s.to, 'carry')) {
          ctx.addIssue({ code: 'custom', path, message: `hands off to ${s.to}, but ${s.to} never carries the ball` })
        }
      })
    }
  })

/** What you write in a play file. */
export type PlayInput = z.input<typeof playSchema>
/** A play that has been checked. */
export type Play = z.output<typeof playSchema>
export type Assignment = Play['assignments'][PlayerId]
export type Step = Assignment['steps'][number]
