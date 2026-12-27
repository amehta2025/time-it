import { FORMATIONS } from '../plays/formations'
import { PANEL_HEIGHT, useStore, type Report } from '../store'
import { BottomPanel, Button, TextField } from './kit'
import { nameOf, routeWords } from './names'

/** What the panel says when nothing else needs saying. */
const HINT = 'Tap a player to choose him, drag to move him. Tap the paper to add one.'

/**
 * What the last change did: a summary, then the details in a list that scrolls inside its own space, so a long one
 * (a player many others followed, or many problems) never pushes the controls off the screen.
 */
function Said({ report, fallback }: { report: Report | null; fallback: string }) {
  if (!report) return <p className="draw-summary">{fallback}</p>
  return (
    <>
      <p className="draw-summary">{report.summary}</p>
      {report.details.length > 0 && (
        <ul className="draw-details" aria-label={report.refused ? 'Problems' : 'Also removed'} tabIndex={0}>
          {report.details.map((detail, i) => <li key={i}>{detail}</li>)}
        </ul>
      )}
    </>
  )
}

/**
 * Draw mode's panel (spec §10), in three fixed rows: what happened, then the options for what is chosen, then Undo and
 * Redo, which are always there. Every change is a store action, one step to undo.
 */
export function DrawPanel() {
  const play = useStore((s) => s.play)
  const chosen = useStore((s) => s.chosen)
  const addAt = useStore((s) => s.addAt)
  const report = useStore((s) => s.report)
  const suggestion = useStore((s) => s.suggestion)
  const undoing = useStore((s) => s.undoing)
  const redoing = useStore((s) => s.redoing)
  const { add, remove, relabel, lineUp, choose, undo, redo, acceptRoute, dismissRoute, showFormations } = useStore.getState()
  const formations = useStore((s) => s.listing)
  const player = play.players.find((p) => p.id === chosen)

  let options
  if (suggestion) {
    options = (
      <div className="draw-options" role="group" aria-label="Route name">
        <Button look="link" onClick={acceptRoute}>Name it</Button>
        <Button look="link" onClick={dismissRoute}>No</Button>
      </div>
    )
  } else if (formations) {
    options = (
      <div className="draw-options draw-strip" role="group" aria-label="Formations">
        {FORMATIONS.map((f) => (
          <Button key={f.id} look="link" onClick={() => lineUp(f)}>{f.name}</Button>
        ))}
        <Button look="link" onClick={() => showFormations(false)}>Back</Button>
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
        {/* Keyed to the player and his label, so nothing half-written carries over to another player or play. */}
        <TextField
          key={`${player.id} ${player.label}`}
          label="Label"
          value={player.label}
          maxLength={3}
          size={3}
          onCommit={(label) => relabel(player.id, label.trim().toUpperCase())}
        />
        <Button look="link" onClick={() => remove(player.id)}>Remove</Button>
        <Button look="link" onClick={() => choose(null)}>Done</Button>
      </div>
    )
  } else {
    options = (
      <div className="draw-options">
        <Button look="link" onClick={() => showFormations(true)}>Formation</Button>
      </div>
    )
  }

  const offered = suggestion && play.players.find((p) => p.id === suggestion.id)
  const fallback = offered
    ? `${offered.label}'s run looks like ${routeWords(suggestion.route)}. Name it?`
    : addAt ? 'Add a player here:' : player ? `${nameOf(play, player)}. Drag him to move him, or draw from the pen.` : HINT
  return (
    <BottomPanel className="draw" label="Draw" height={PANEL_HEIGHT}>
      <div className="draw-note" aria-live="polite">
        <Said report={report} fallback={fallback} />
      </div>
      {options}
      <div className="draw-history">
        <Button look="link" onClick={undo} disabled={!undoing} aria-label={undoing ? `Undo ${undoing}` : 'Undo'}>Undo</Button>
        <Button look="link" onClick={redo} disabled={!redoing} aria-label={redoing ? `Redo ${redoing}` : 'Redo'}>Redo</Button>
      </div>
    </BottomPanel>
  )
}
