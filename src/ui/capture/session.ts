import type { RouteName, Stroke, Vec } from '../../engine'
import { fixture, gap, names, randomSource, reachAt, type Fixture } from '../../engine/stroke/fixtures/format'

type Prompt = Pick<Fixture, 'team' | 'label' | 'origin'>
export const instructions: Record<RouteName, string> = {
  flat: 'Go wide toward the sideline, staying close to the starting line.',
  slant: 'Take a few steps upfield, then angle toward the middle.',
  out: 'Go upfield, then turn square toward the sideline.',
  in: 'Go upfield, then turn square toward the middle.',
  curl: 'Go upfield, then turn back toward the quarterback in the middle.',
  comeback: 'Go upfield, then turn back toward the near sideline.',
  corner: 'Go upfield, then angle toward the far corner on your side.',
  post: 'Go upfield, then angle toward the middle of the end zone.',
  wheel: 'Go wide toward the sideline, then curve upfield.',
  drag: 'Cross toward the middle, close to the starting line.',
  go: 'Run straight upfield for at least ten yards.',
}

function prompts() {
  const list: Prompt[] = []
  for (const side of [-1, 1]) {
    for (const label of names) {
      for (const x of [8, 10, 12, 14]) {
        list.push({ label, team: 'offense', origin: { x: side * x, y: -1 } })
      }
    }
    for (const x of [6, 8, 10, 12, 14]) {
      list.push({ label: 'none', team: 'defense', origin: { x: side * x, y: 21 } })
      list.push({ label: 'none', team: 'offense', origin: { x: side * x, y: -1 } })
    }
  }
  const random = randomSource(1919)
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[list[i], list[j]] = [list[j], list[i]]
  }
  return list
}

export const sequence = prompts()
export const captureKey = 'time-it:capture:v1'
export type Session = { retry?: number; kept: (Fixture | null)[]; draft: Fixture | null }
export const empty: Session = { kept: [], draft: null }

export function advance({ kept, draft, retry }: Session, skip: boolean): Session {
  const next = [...kept]
  const index = retry ?? kept.length
  next[index] = skip ? null : draft
  // Don't revisit a prompt skipped earlier in this pass until a new pass starts.
  const later = retry === undefined ? -1 : next.indexOf(null, index + 1)
  return { kept: next, draft: null, retry: later < 0 ? undefined : later }
}

export function resume(raw: string | null): Session {
  if (raw === null) return empty
  const { kept, draft, retry } = JSON.parse(raw)
  if (!Array.isArray(kept) || kept.length > sequence.length) throw new Error('Invalid count')
  function check(value: unknown, i: number) {
    if (value === null) return null
    const item = fixture.parse(value)
    const expected = sequence[i]
    if (!expected || item.author !== 'owner-phone' || item.label !== expected.label || item.team !== expected.team ||
        item.origin.x !== expected.origin.x || item.origin.y !== expected.origin.y) throw new Error('Wrong prompt')
    return item
  }
  if (retry !== undefined && (!Number.isInteger(retry) || kept.length !== sequence.length || kept[retry] !== null)) {
    throw new Error('Invalid skipped prompt')
  }
  return { kept: kept.map(check), draft: check(draft, retry ?? kept.length), retry }
}

// Mirror pagePose and the T13 pen geometry without a camera, scene or mutable play.
export const content = { width: 50, bottom: -12, top: 39 }
export const panelHeight = 440
export function layout(width: number, height: number, prompt: Prompt) {
  const scale = Math.min(width / content.width, height / (content.top - content.bottom))
  const middle = (content.top + content.bottom) / 2
  const screen = (x: number, y: number) => ({ x: width / 2 + x * scale, y: height / 2 + (middle - y) * scale })
  const { x, y } = prompt.origin
  const mark = screen(x, y)
  const pen = screen(x, y + (prompt.team === 'offense' ? 1 : -1) * gap(scale))
  const sample = (at: Vec, seconds: number): Stroke['points'][number] =>
    [(at.x - width / 2) / scale, middle - (at.y - height / 2) / scale, Math.max(0, seconds)]
  return { screen, pen, mark, sample, scale, reach: reachAt(scale) }
}

export type Sample = Stroke['points'][number]
export function append(points: Sample[], next: Sample, lifting = false) {
  const last = points.at(-1)
  if (lifting && last && last[0] === next[0] && last[1] === next[1]) return
  points.push(next)
}

export function exportCapture(kept: Session['kept']) {
  const blob = new Blob([JSON.stringify(kept.flatMap(item => item ? [{
    ...item, device: { secure: false, coalesced: false, ...item.device },
  }] : []))], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = 'owner-phone.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
