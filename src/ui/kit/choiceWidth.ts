/** The smallest a choice may be each way, in pixels. */
export const TARGET = 44

/**
 * How wide each choice is in a row `room` pixels wide. If every choice fits at `TARGET`, they share the row. If not,
 * the row scrolls and shows exactly half a choice more than a whole number, so a choice is always cut by an edge
 * that has more beyond it: on the right at the start, on the left at the end.
 */
export function choiceWidth(room: number, count: number): number {
  if (count * TARGET <= room) return room / Math.max(1, count)
  const whole = Math.max(1, Math.floor(room / TARGET - 0.5))
  return room / (whole + 0.5)
}
