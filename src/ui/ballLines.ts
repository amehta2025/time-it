import type { Play } from '../engine'
import { num } from './steps'

/**
 * Who has the ball when event `index` happens, as the play is written: whoever the event before gave it to. The
 * engine may find nobody holds it then (the ball still in the air, say); that is a problem shown on the event, and the
 * line still names who was meant to have it.
 */
export function giverOf(play: Play, index: number): string | null {
  return index > 0 ? (play.ball?.events[index - 1]?.to ?? null) : null
}

/**
 * One ball event as one plain line: "Snap to QB", "At 1 s, QB hands off to RB", "At 2.1 s, QB throws to X". An event
 * whose giver is not known says only who gets the ball.
 */
export function eventLine(play: Play, index: number): string {
  const event = play.ball?.events[index]
  if (!event) return ''
  const label = (id: string | null) => play.players.find((p) => p.id === id)?.label ?? id
  if (event.type === 'snap') return `Snap to ${label(event.to)}`
  const giver = giverOf(play, index)
  const what = event.type === 'handoff'
    ? giver ? `${label(giver)} hands off to ${label(event.to)}` : `handoff to ${label(event.to)}`
    : giver ? `${label(giver)} throws to ${label(event.to)}` : `throw to ${label(event.to)}`
  return `At ${num(event.at)} s, ${what}`
}
