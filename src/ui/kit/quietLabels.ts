/** Space kept between two mark labels, in pixels. */
export const LABEL_GAP = 6

/**
 * Which mark labels to leave out so that none overlap. Marks are taken in the order given, so an earlier mark keeps
 * its label: a label that would come within `LABEL_GAP` of one already shown is left out. Its tick stays. Spans with
 * no text never clash.
 */
export function quietLabels(spans: readonly { left: number; right: number; text: boolean }[]): boolean[] {
  const shown: { left: number; right: number }[] = []
  return spans.map((span) => {
    if (!span.text) return false
    const clash = shown.some((s) => span.left < s.right + LABEL_GAP && span.right > s.left - LABEL_GAP)
    if (!clash) shown.push(span)
    return clash
  })
}
