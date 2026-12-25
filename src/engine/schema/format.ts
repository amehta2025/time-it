import { z } from 'zod'

export const FIELD_HALF_WIDTH = 26.67
export const FIELD_BACK = -30
export const FIELD_DEEP = 70
export const PRE_SNAP_LIMIT = -10
export const MAX_TIME = 20
export const SETTLE = 1
export const MIN_LENGTH = 3
export const DT = 1 / 60
export const VERSION = 1

const number = z.number()
const x = number.min(-FIELD_HALF_WIDTH).max(FIELD_HALF_WIDTH)
const y = number.min(FIELD_BACK).max(FIELD_DEEP)
const point = z.strictObject({ x, y })
const at = number.min(PRE_SNAP_LIMIT).optional()
const duration = number.positive().max(MAX_TIME)
const stroke = z.strictObject({
  points: z.array(z.tuple([number, number, number.nonnegative()])).min(2).max(2000),
})
const route = z.strictObject({
  name: z.enum(['flat', 'slant', 'out', 'in', 'curl', 'comeback', 'corner', 'post', 'wheel', 'drag', 'go']),
  depth: number.optional(),
})
const run = z.strictObject({
  do: z.literal('run'), at, path: z.array(point).min(1).max(200),
  speed: number.min(1).max(11).optional(), backpedal: z.boolean().optional(),
  stroke: stroke.optional(), route: route.optional(),
})
const wait = z.strictObject({ do: z.literal('wait'), at, for: duration })
const timed = { at, for: duration.optional() }
const follow = z.strictObject({
  do: z.literal('follow'), ...timed, target: z.string(),
  offset: z.strictObject({ x: number, y: number }).optional(),
})
const block = z.strictObject({ do: z.literal('block'), ...timed, target: z.string().optional() })
const guard = z.strictObject({
  do: z.literal('guard'), ...timed,
  area: z.strictObject({ x: z.tuple([x, x]), y: z.tuple([y, y]) }),
})
const action = z.discriminatedUnion('do', [run, wait, follow, block, guard])
const sentence = z.string().min(1).max(90).optional()
const offense = z.enum(['QB', 'RB', 'FB', 'WR', 'TE', 'OL'])
export const offensiveRoles = new Set<string>(offense.options)
const player = z.strictObject({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,16}$/),
  team: z.enum(['offense', 'defense']),
  label: z.string().min(1).max(3),
  role: z.enum([...offense.options, 'DL', 'LB', 'CB', 'S'] as const),
  start: point.extend({ facing: number.optional() }),
  actions: z.array(action).nullable(),
  job: sentence, why: sentence,
})
const to = z.string()
const ballEvent = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('snap'), to }),
  z.strictObject({ type: z.literal('handoff'), to, at: number.positive() }),
  z.strictObject({ type: z.literal('throw'), to, at: number.positive() }),
])
const ball = z.strictObject({ events: z.array(ballEvent) })
export const playSchema = z.strictObject({
  version: z.literal(VERSION),
  id: z.string().regex(/^[a-z0-9-]{1,64}$/),
  name: z.string().min(1).max(60),
  players: z.array(player).min(1).max(30),
  ball: ball.optional(),
})

export type Vec = z.infer<typeof point>
export type Stroke = z.infer<typeof stroke>
export type Route = z.infer<typeof route>
export type RouteName = Route['name']
export type Run = z.infer<typeof run>
export type Wait = z.infer<typeof wait>
export type Block = z.infer<typeof block>
export type Follow = z.infer<typeof follow>
export type Guard = z.infer<typeof guard>
export type Action = z.infer<typeof action>
export type Player = z.infer<typeof player>
export type Team = Player['team']
export type Role = Player['role']
export type BallEvent = z.infer<typeof ballEvent>
export type Ball = z.infer<typeof ball>
export type Play = z.infer<typeof playSchema>
