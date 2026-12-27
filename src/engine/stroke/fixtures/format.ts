import { z } from 'zod'
import type { RouteName } from '../../schema/format'

export const names = [
  'flat', 'slant', 'out', 'in', 'curl', 'comeback', 'corner', 'post', 'wheel', 'drag', 'go',
] as const satisfies readonly RouteName[]

const point = z.tuple([z.number(), z.number(), z.number().nonnegative()])
export const fixture = z.strictObject({
  stroke: z.strictObject({
    points: z.array(point).min(2).max(2000).refine(points =>
      points.every((p, i) => i === 0 ? p[2] === 0 : p[2] >= points[i - 1][2]), 'Invalid stroke times'),
  }),
  team: z.enum(['offense', 'defense']),
  origin: z.strictObject({ x: z.number(), y: z.number() }),
  label: z.enum([...names, 'none']),
  author: z.enum(['owner-phone', 'synthetic']),
  device: z.strictObject({
    userAgent: z.string(),
    width: z.number().positive(),
    height: z.number().positive(),
    pixelsPerYard: z.number().positive().optional(),
  }).optional(),
})
export type Fixture = z.infer<typeof fixture>

/** T13 measures the pen gap in yards, with a minimum of one 44 px touch target. */
export const gap = (scale: number) => Math.max(2.5, 44 / scale)
export const reachAt = (scale: number) => gap(scale) + 12 / scale

export function randomSource(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 2 ** 32
  }
}
