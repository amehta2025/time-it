/** Space kept between two mark labels, in pixels. */
export const LABEL_GAP = 6

interface Span { left: number; right: number; text: boolean; yields?: boolean }

/**
 * Which mark labels to leave out so that none overlap. Marks are taken in the order given, except that a mark that
 * `yields` comes after all the others; so an earlier mark keeps its label, and one that yields gives way to any.
 * A label that would come within `LABEL_GAP` of one already shown is left out. Its tick stays. Spans with no text
 * never clash.
 */
export function quietLabels(spans: readonly Span[]): boolean[] {
  const quiet = spans.map(() => false)
  const shown: Span[] = []
  const order = spans.map((_, i) => i).sort((a, b) => Number(Boolean(spans[a].yields)) - Number(Boolean(spans[b].yields)) || a - b)
  for (const i of order) {
    const span = spans[i]
    if (!span.text) continue
    quiet[i] = shown.some((s) => span.left < s.right + LABEL_GAP && span.right > s.left - LABEL_GAP)
    if (!quiet[i]) shown.push(span)
  }
  return quiet
}
