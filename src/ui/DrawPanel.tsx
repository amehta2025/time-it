import { useState } from 'react'
import { addPlayer, applyFormation, EditError, redoLabel, relabelPlayer, removePlayer, undoLabel } from '../editor'
import type { Play, Team, Vec } from '../engine'
import { FORMATIONS } from '../plays/formations'
import { PANEL_HEIGHT, useStore } from '../store'
import { BottomPanel, Button, TextField } from './kit'
import { freeLabel, nameOf } from './names'

/** What the panel says when nothing else needs saying. */
const HINT = 'Tap a player to choose him, drag to move him. Tap the paper to add one.'

/** Which choice a note belongs to: it shows only while the same player, or the same empty spot, is chosen. */
const keyOf = ({ chosen, addAt }: { chosen: string | null; addAt: Vec | null }) => `${chosen ?? ''}|${addAt ? `${addAt.x},${addAt.y}` : ''}`

/** The message from an edit the editor refused, which names the player and the problem. */
const refusal = (error: unknown) => {
  if (error instanceof EditError) return error.problems[0]?.message ?? 'That change would break the play.'
  throw error
}

/**
 * Draw mode's panel (spec §10): what to do next, the options for the chosen player or for an empty spot, and undo
 * and redo, which are always there. Every change goes through the editor and is one step to undo.
 */
export function DrawPanel() {
  const play = useStore((s) => s.play)
  const history = useStore((s) => s.history)
  const chosen = useStore((s) => s.chosen)
  const addAt = useStore((s) => s.addAt)
  const { edit, choose, undo, redo } = useStore.getState()
  const [noted, setNoted] = useState<{ text: string; key: string } | null>(null)
  // The formation list is open for one choice; choosing someone or somewhere else closes it.
  const [listFor, setListFor] = useState<string | null>(null)
  const formations = listFor === keyOf({ chosen, addAt })
  const setFormations = (open: boolean) => setListFor(open ? keyOf(useStore.getState()) : null)
  const player = play.players.find((p) => p.id === chosen)
  // A note answers the last thing done. Choosing someone or somewhere new starts afresh.
  const note = noted?.key === keyOf({ chosen, addAt }) ? noted.text : null
  const setNote = (text: string | null) => setNoted(text === null ? null : { text, key: keyOf(useStore.getState()) })

  /** Commits `next` as one step, or says why the editor refused it. */
  const change = (make: () => Play, label: string, done?: string) => {
    try {
      edit(make(), label)
      setNote(done ?? null)
    } catch (error) {
      setNote(refusal(error))
    }
  }

  const add = (team: Team, at: Vec) => {
    try {
      const label = freeLabel(history.present, team)
      const made = addPlayer(history.present, { team, label, role: team === 'offense' ? 'WR' : 'CB', start: at })
      edit(made.play, `Add ${label}`)
      choose(made.id)
    } catch (error) {
      setNote(refusal(error))
    }
  }

  const remove = (id: string) => {
    try {
      const gone = history.present.players.find((p) => p.id === id)!
      const { play: next, removed } = removePlayer(history.present, id)
      edit(next, `Remove ${gone.label}`)
      choose(null)
      setNote([`Removed ${gone.label}.`, ...removed.map((r) => r.message)].join(' '))
    } catch (error) {
      setNote(refusal(error))
    }
  }

  const lineUp = (formation: (typeof FORMATIONS)[number]) => {
    setFormations(false)
    try {
      const result = applyFormation(history.present, formation)
      edit(result.play, `Line up in ${formation.name}`)
      const parts = [`${formation.name}: ${result.moved.length} moved, ${result.added.length} added.`]
      if (result.unplaced.length) parts.push(`${result.unplaced.length} with no spot stayed where they were.`)
      setNote(parts.join(' '))
    } catch (error) {
      setNote(refusal(error))
    }
  }

  const undoing = undoLabel(history)
  const redoing = redoLabel(history)

  let options
  if (formations) {
    options = (
      <div className="draw-options draw-wrap" role="group" aria-label="Formations">
        {FORMATIONS.map((f) => (
          <Button key={f.id} look="link" onClick={() => lineUp(f)}>{f.name}</Button>
        ))}
        <Button look="link" onClick={() => setFormations(false)}>Back</Button>
      </div>
    )
  } else if (addAt) {
    options = (
      <div className="draw-options" role="group" aria-label="Add a player here">
        <Button look="link" onClick={() => add('offense', addAt)}>Offense</Button>
        <Button look="link" onClick={() => add('defense', addAt)}>Defense</Button>
        <Button look="link" onClick={() => choose(null)}>Cancel</Button>
      </div>
    )
  } else if (player) {
    options = (
      <div className="draw-options" role="group" aria-label={nameOf(play, player)}>
        <TextField
          label="Label"
          value={player.label}
          maxLength={3}
          size={3}
          onCommit={(label) => change(() => relabelPlayer(history.present, player.id, label.trim().toUpperCase()), `Relabel ${player.label}`)}
        />
        <Button look="link" onClick={() => remove(player.id)}>Remove</Button>
        <Button look="link" onClick={() => choose(null)}>Done</Button>
      </div>
    )
  } else {
    options = (
      <div className="draw-options">
        <Button look="link" onClick={() => setFormations(true)}>Formation</Button>
      </div>
    )
  }

  const said = note ?? (addAt ? 'Add a player here:' : player ? `${nameOf(play, player)}. Drag him to move him.` : HINT)
  return (
    <BottomPanel className="draw" label="Draw" height={PANEL_HEIGHT}>
      <p className="draw-note" aria-live="polite">{said}</p>
      {options}
      <div className="draw-history">
        <Button look="link" onClick={undo} disabled={!undoing} aria-label={undoing ? `Undo ${undoing}` : 'Undo'}>Undo</Button>
        <Button look="link" onClick={redo} disabled={!redoing} aria-label={redoing ? `Redo ${redoing}` : 'Redo'}>Redo</Button>
      </div>
    </BottomPanel>
  )
}
