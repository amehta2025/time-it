import { useState } from 'react'
import type { Play } from '../engine'
import { sharePlay, type Shared } from '../library/share'
import { Button } from './kit'

/**
 * Shares `play` as a link (spec §9): the system share sheet where there is one, otherwise the link is copied and the
 * button says so. A play too large for a link is saved as a file, with the reason in one plain sentence. Nothing is
 * shared until the button is pressed.
 */
export function Share({ play, label = 'Share', className }: { play: Play; label?: string; className?: string }) {
  const [said, setSaid] = useState<Shared | null>(null)
  const [busy, setBusy] = useState(false)
  const send = async () => {
    setBusy(true)
    try {
      setSaid(await sharePlay(play, window.location.href))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className={className ? `share ${className}` : 'share'}>
      <Button look="link" onClick={send} disabled={busy}>{label}</Button>
      <p className="share-said" role="status">{said?.message ?? ''}</p>
      {said?.how === 'shown' && (
        <input className="kit-field share-link" readOnly aria-label="Link to the play" value={said.link} onFocus={(e) => e.target.select()} />
      )}
    </div>
  )
}
