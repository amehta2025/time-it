import { useState } from 'react'
import { eventsOf, MAX_TIME, type BallEvent, type Play, type Player, type Suggestion } from '../engine'
import { holderAt, useStore } from '../store'
import { eventLine, giverOf } from './ballLines'
import { Button, ChoiceRow, MarkLine, TextField } from './kit'
import { nameOf } from './names'
import { num, reading, twoPlaces } from './steps'

const WORDS = { snap: 'Snap', handoff: 'Handoff', throw: 'Throw' } as const

/** The players who may get the ball from `giver`: any teammate for a handoff, anyone for a throw, never himself. */
function receivers(play: Play, type: BallEvent['type'], giver: string | null): Player[] {
  if (type === 'snap') return play.players.filter((p) => p.team === 'offense')
  const from = play.players.find((p) => p.id === giver)
  return play.players.filter((p) => p.id !== giver && (type === 'throw' || !from || p.team === from.team))
}

/** A row of the players who may get the ball, and who is chosen said in full under it. */
function Who({ play, type, giver, chosen, onChoose }: { play: Play; type: BallEvent['type']; giver: string | null; chosen?: string; onChoose: (id: string) => void }) {
  const label = type === 'snap' ? 'Who gets the snap' : type === 'handoff' ? 'Who gets the handoff' : 'Who he throws to'
  const target = play.players.find((p) => p.id === chosen)
  return (
    <>
      <ChoiceRow label={label} choices={receivers(play, type, giver).map((p) => ({ value: p.id, text: p.label, label: nameOf(play, p) }))} chosen={chosen} onChoose={onChoose} ink />
      {target && <p className="player-target">{nameOf(play, target)}</p>}
    </>
  )
}

/**
 * What an offer says. A better handoff time is said to the two decimals the panel shows everywhere, the value the line,
 * the field and the step to undo show once it is accepted; the engine words it to a tenth.
 */
function offerText(play: Play, offer: Suggestion, index: number): string {
  const moved = offer.next.ball?.events[index]
  if (offer.kind !== 'handoff-timing' || !moved || moved.type === 'snap') return offer.message
  const label = (id: string | null | undefined) => play.players.find((p) => p.id === id)?.label ?? id
  return `Move the handoff to ${num(moved.at)} s, when ${label(offer.player ?? giverOf(play, index))} and ${label(moved.to)} meet.`
}

/** The engine's problems with event `index`, and what it offers for it, each one line under the event, in ink. */
function Notes({ index }: { index: number }) {
  const play = useStore((s) => s.history.present)
  const problems = useStore((s) => s.ballProblems()).get(index) ?? []
  const offer = useStore((s) => s.ballOffers()).get(index)
  const acceptOffer = useStore((s) => s.acceptOffer)
  return (
    <>
      {problems.map((p, i) => <p key={i} className="player-problem">{p.message}</p>)}
      {offer && (
        <div className="ball-offer" role="group" aria-label="Suggestion">
          <p>{offerText(play, offer, index)}</p>
          <Button look="link" onClick={() => acceptOffer(index)}>Move it</Button>
        </div>
      )}
    </>
  )
}

/** The options of one ball event: who gets the ball, when (for a handoff or a throw), and removing it. */
function EventOptions({ play, index, event }: { play: Play; index: number; event: BallEvent }) {
  const { giveTo, editEvent, removeEvent, openEvent } = useStore.getState()
  const [error, setError] = useState<string | null>(null)
  const giver = giverOf(play, index)
  const events = play.ball?.events ?? []
  const who = play.players.find((p) => p.id === giver)?.label ?? 'the ball'
  const when = (text: string) => {
    if (event.type === 'snap') return
    const n = reading(text)
    if (n === null || n === undefined) return setError('Write a number.')
    const why = twoPlaces(n) ?? (n > 0 && n <= MAX_TIME ? null : `Use more than 0 and at most ${MAX_TIME} seconds.`)
    if (why) return setError(why)
    setError(null)
    editEvent(index, { ...event, at: n }, `Set when ${who} ${event.type === 'handoff' ? 'hands off' : 'throws'}`)
  }
  return (
    <div className="player-step" role="group" aria-label={`Event ${index + 1}: ${eventLine(play, index)}`}>
      <p className="player-step-title">{eventLine(play, index)}</p>
      <Notes index={index} />
      {error && <p className="player-problem">{error}</p>}
      {event.type !== 'snap' && (
        <label className="player-field">
          <span>When, in seconds after the snap</span>
          <TextField key={`at ${event.at}`} label="When, in seconds after the snap" value={num(event.at)} inputMode="decimal" size={5} onCommit={when} />
        </label>
      )}
      <Who play={play} type={event.type} giver={giver} chosen={event.to} onChoose={giveTo} />
      <div className="player-row">
        {/* Handoffs and throws come after the snap, so the snap goes last. */}
        {(event.type !== 'snap' || events.length === 1) && <Button look="link" onClick={() => removeEvent(index)}>{`Remove ${WORDS[event.type].toLowerCase()}`}</Button>}
        <Button look="link" onClick={() => openEvent(null)}>All events</Button>
      </div>
      {event.type === 'snap' && events.length > 1 && <p className="player-empty">Remove the handoffs and throws first to remove the snap.</p>}
    </div>
  )
}

/**
 * Draw mode's ball panel (spec §10): the snap, handoffs and throws on a line in time, and as one line each. Tap one
 * to open it; drag a handoff or a throw along the line to change when. Every change is one step to undo. An event
 * with a problem is marked in ink where it is, never left out; a better time the engine finds is offered, never
 * applied until tapped.
 */
export function BallPanel({ play }: { play: Play }) {
  const committed = useStore((s) => s.history.present)
  const open = useStore((s) => s.event)
  const adding = useStore((s) => s.adding)
  const problems = useStore((s) => s.ballProblems())
  const { openEvent, startAdding, timeAdding, giveTo, dragEvent, dropEvent, showBall } = useStore.getState()
  const [addError, setAddError] = useState<string | null>(null)
  const events = play.ball?.events ?? []
  const shown = open !== null && open < events.length ? open : null
  // The line's length comes from the committed play, so it holds still while a mark is dragged.
  const kept = committed.ball?.events ?? []
  const last = kept.at(-1)
  const max = Math.max(eventsOf(committed).end, last && last.type !== 'snap' ? last.at + 0.5 : 0, 1)

  const line = events.length > 0 && (
    <MarkLine
      label="The ball in time"
      max={max}
      step={0.05}
      range={(i) => {
        const before = events[i - 1]
        const after = events[i + 1]
        return [before && before.type !== 'snap' ? before.at + 0.05 : 0.05, after && after.type !== 'snap' ? after.at - 0.05 : Math.min(MAX_TIME, max)]
      }}
      marks={events.map((e, i) => ({
        at: e.type === 'snap' ? 0 : Math.min(e.at, max),
        text: WORDS[e.type],
        label: eventLine(play, i),
        movable: e.type !== 'snap',
        // The open event's word always shows. Otherwise the snap, always at the start, gives way: an event soon after it
        // says more, above all one with a problem.
        yields: shown === null ? e.type === 'snap' : shown !== i,
        flagged: (problems.get(i)?.length ?? 0) > 0,
        open: shown === i,
      }))}
      onPick={(i) => openEvent(shown === i ? null : i)}
      onDrag={dragEvent}
      onDrop={dropEvent}
    />
  )

  let body
  if (events.length === 0) {
    body = (
      <>
        <p className="player-empty">The snap starts the play: the ball goes back to a player. Tap who gets it, on the page or here.</p>
        <Who play={play} type="snap" giver={null} onChoose={giveTo} />
      </>
    )
  } else if (adding) {
    const giver = holderAt(play, adding.at)
    const when = (text: string) => {
      const n = reading(text)
      const why = n === null || n === undefined ? 'Write a number.' : twoPlaces(n) ?? (n > 0 && n <= MAX_TIME ? null : `Use more than 0 and at most ${MAX_TIME} seconds.`)
      setAddError(why)
      if (!why) timeAdding(n!)
    }
    body = (
      <div className="player-step" role="group" aria-label={adding.type === 'handoff' ? 'Add a handoff' : 'Add a throw'}>
        <p className="player-step-title">{adding.type === 'handoff' ? 'Who gets the handoff?' : 'Who does he throw to?'}</p>
        <p className="player-empty">Tap him on the page, or here. Change when first to put it before or between the others.</p>
        {addError && <p className="player-problem">{addError}</p>}
        <label className="player-field">
          <span>When, in seconds after the snap</span>
          <TextField key={`adding ${adding.at}`} label="When, in seconds after the snap" value={num(adding.at)} inputMode="decimal" size={5} onCommit={when} />
        </label>
        <Who play={play} type={adding.type} giver={giver} onChoose={giveTo} />
        <div className="player-row">
          <Button look="link" onClick={() => startAdding(null)}>Cancel</Button>
        </div>
      </div>
    )
  } else if (shown !== null) {
    body = <EventOptions play={play} index={shown} event={events[shown]} />
  } else {
    body = (
      <>
        <ol className="player-steps" aria-label="Ball events">
          {events.map((_, i) => (
            <li key={i}>
              <Button className={problems.get(i)?.length ? 'player-step-line player-flagged' : 'player-step-line'} onClick={() => openEvent(i)}>
                {eventLine(play, i)}
              </Button>
              <Notes index={i} />
            </li>
          ))}
        </ol>
        <p className="player-empty">A handoff gives the ball from hand to hand; a throw sends it through the air.</p>
        <div className="player-row">
          <Button look="link" onClick={() => startAdding('handoff')}>Add a handoff</Button>
          <Button look="link" onClick={() => startAdding('throw')}>Add a throw</Button>
        </div>
      </>
    )
  }

  return (
    <div className="player-details ball" role="group" aria-label="The ball">
      <div className="player-row">
        <p className="ball-title">The ball</p>
        <Button look="link" onClick={() => showBall(false)}>Done</Button>
      </div>
      {line}
      {body}
    </div>
  )
}
